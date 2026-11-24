// Compras (RF-13): proveedores y requisiciones por familia o específicas, con nº de orden correlativo.
// Una requisición NO mueve stock (es una solicitud): lo comprado entra después como ENTRADA de
// inventario con su movimiento de kardex. Por eso aquí no se llama a inventarioService.
const { esViolacionUnica } = require('../db/connection');
const { enTransaccion } = require('../db/transaccion');
const productoModel = require('../models/productoModel');
const proveedorModel = require('../models/proveedorModel');
const requisicionModel = require('../models/requisicionModel');
const { compararNombres, normalizarNombre, redondear } = require('../utils/formato');
const { ConflictError, NotFoundError } = require('../utils/errores');

const FACTOR_POR_DEFECTO = 3;
const LIMITE_LISTADO = 50;
const TIPOS = { FAMILIA: 'Por familia', ESPECIFICA: 'Específica' };

// Propuesta de Reglas de cálculo §6, pendiente de validar con la encargada: se ajusta sin tocar código.
function factorReposicion() {
  const factor = Number(process.env.FACTOR_REPOSICION ?? FACTOR_POR_DEFECTO);
  return Number.isFinite(factor) && factor > 0 ? factor : FACTOR_POR_DEFECTO;
}

/** cantidad_a_comprar = max(0, stock_minimo × factor − stock_actual), a 4 decimales. */
const cantidadAComprar = ({ stock_actual, stock_minimo }, factor = factorReposicion()) =>
  redondear(Math.max(0, stock_minimo * factor - stock_actual));

const numeroOrden = (correlativo) => `OC-${String(correlativo).padStart(4, '0')}`;

const mismaFamilia = (a, b) => a != null && b != null && normalizarNombre(a) === normalizarNombre(b);

/* ---------- Proveedores ---------- */

const MENSAJE_PROVEEDOR_DUPLICADO = 'Ya existe un proveedor con ese nombre';
const errorProveedorDuplicado = () =>
  new ConflictError(MENSAJE_PROVEEDOR_DUPLICADO, [{ campo: 'nombre', mensaje: MENSAJE_PROVEEDOR_DUPLICADO }]);

const listarProveedores = async () =>
  (await proveedorModel.listarActivos()).toSorted((a, b) => compararNombres(a.nombre, b.nombre));

async function crearProveedor({ nombre }) {
  try {
    return await enTransaccion(async () => {
      // El índice LOWER(nombre) no iguala tildes: "Lacteos" y "Lácteos" se comparan aquí.
      const buscado = normalizarNombre(nombre);
      if ((await proveedorModel.listarNombres()).some((p) => normalizarNombre(p.nombre) === buscado)) throw errorProveedorDuplicado();
      return proveedorModel.buscarActivoPorId(await proveedorModel.crear({ nombre }));
    });
  } catch (error) {
    if (esViolacionUnica(error)) throw errorProveedorDuplicado();
    throw error;
  }
}

/* ---------- Familias ---------- */

// Familias con insumos activos, y cuántos de ellos necesitan compra hoy (para elegir en la pantalla).
async function listarFamilias() {
  const factor = factorReposicion();
  const grupos = new Map();
  for (const producto of await productoModel.listarActivos()) {
    if (!producto.familia) continue;
    const clave = normalizarNombre(producto.familia);
    const grupo = grupos.get(clave) ?? { familia: producto.familia, insumos: 0, por_comprar: 0 };
    grupo.insumos += 1;
    if (cantidadAComprar(producto, factor) > 0) grupo.por_comprar += 1;
    grupos.set(clave, grupo);
  }
  return { factor_reposicion: factor, familias: [...grupos.values()].toSorted((a, b) => compararNombres(a.familia, b.familia)) };
}

/* ---------- Requisiciones ---------- */

const lineaDe = (producto, cantidad) => ({
  producto_id: producto.id,
  stock_actual: producto.stock_actual,
  stock_minimo: producto.stock_minimo,
  cantidad_sugerida: cantidad,
});

// TC-27: todos los insumos de la familia que necesitan compra. Si ninguno la necesita, no se
// emite una orden vacía: se explica por qué.
async function lineasPorFamilia(familia, factor) {
  const insumos = (await productoModel.listarActivos()).filter((p) => mismaFamilia(p.familia, familia));
  if (insumos.length === 0) throw new NotFoundError(`No hay insumos en la familia ${familia}`);

  const lineas = insumos
    .map((p) => lineaDe(p, cantidadAComprar(p, factor)))
    .filter((l) => l.cantidad_sugerida > 0);
  if (lineas.length === 0) {
    throw new ConflictError(`Ningún insumo de ${insumos[0].familia} necesita compra: todos superan ${factor} veces su stock mínimo`, [
      { campo: 'familia', mensaje: 'La familia no tiene insumos por comprar' },
    ]);
  }
  return { familia: insumos[0].familia, lineas };
}

// TC-28: un solo insumo. La cantidad se puede indicar; si no, se usa la fórmula.
async function lineasEspecificas(productoId, cantidad, factor) {
  const producto = await productoModel.buscarActivoPorId(productoId);
  if (!producto) throw new NotFoundError('Insumo no encontrado');

  const aComprar = cantidad ?? cantidadAComprar(producto, factor);
  if (!(aComprar > 0)) {
    throw new ConflictError(`${producto.nombre} tiene stock suficiente: indica la cantidad a comprar`, [
      { campo: 'cantidad', mensaje: 'Indica la cantidad a comprar' },
    ]);
  }
  return { familia: null, lineas: [lineaDe(producto, aComprar)] };
}

async function obtenerRequisicion(id) {
  const requisicion = await requisicionModel.buscarPorId(id);
  if (!requisicion) throw new NotFoundError('Requisición no encontrada');
  return { ...requisicion, detalle: await requisicionModel.listarDetalle(id) };
}

function crearRequisicion({ tipo, familia, producto_id, cantidad, proveedor_id }, usuarioId) {
  // El correlativo se lee y se usa bajo un advisory lock: otra requisición no se cuela en medio.
  return enTransaccion(async () => {
    if (!(await proveedorModel.buscarActivoPorId(proveedor_id))) throw new NotFoundError('Proveedor no encontrado');
    const factor = factorReposicion();
    const pedido = tipo === 'FAMILIA' ? await lineasPorFamilia(familia, factor) : await lineasEspecificas(producto_id, cantidad, factor);

    const correlativo = await requisicionModel.siguienteCorrelativo();
    const id = await requisicionModel.crear({
      correlativo,
      numero_orden: numeroOrden(correlativo),
      proveedor_id,
      tipo,
      familia: pedido.familia,
      factor_reposicion: factor,
      usuario_id: usuarioId,
    });
    for (const linea of pedido.lineas) await requisicionModel.agregarDetalle(id, linea);
    return obtenerRequisicion(id);
  });
}

async function listarRequisiciones() {
  const requisiciones = await requisicionModel.listarRecientes(LIMITE_LISTADO);
  return { requisiciones, total: requisiciones.length };
}

/**
 * La requisición con la forma que entienden los exportadores (la de los reportes): así el Excel
 * reutiliza utils/exportar/excel.js. Cada fila lleva nº de orden y proveedor (TC-29), para que el
 * CSV se entienda fila por fila aunque se pegue en otra hoja.
 */
async function paraExportar(id, usuario) {
  const r = await obtenerRequisicion(id);
  const total = r.detalle.length;
  return {
    tipo: 'requisicion',
    titulo: `Orden de compra ${r.numero_orden}`,
    subtitulo: `Proveedor: ${r.proveedor}`,
    periodo: null,
    generado_en: r.fecha,
    generado_por: r.usuario ?? usuario?.username ?? null,
    numero_orden: r.numero_orden,
    resumen: [
      { etiqueta: 'Nº de orden', valor: r.numero_orden, formato: 'texto' },
      { etiqueta: 'Proveedor', valor: r.proveedor, formato: 'texto' },
      { etiqueta: 'Tipo', valor: r.familia ? `${TIPOS[r.tipo]}: ${r.familia}` : TIPOS[r.tipo], formato: 'texto' },
      { etiqueta: 'Insumos', valor: total, formato: 'entero' },
    ],
    secciones: [
      {
        id: 'detalle',
        titulo: 'Detalle',
        columnas: [
          { clave: 'numero_orden', titulo: 'Nº de orden', formato: 'texto' },
          { clave: 'proveedor', titulo: 'Proveedor', formato: 'texto' },
          { clave: 'insumo', titulo: 'Insumo', formato: 'texto' },
          { clave: 'familia', titulo: 'Familia', formato: 'texto' },
          { clave: 'unidad', titulo: 'Unidad', formato: 'texto' },
          { clave: 'stock_actual', titulo: 'Stock actual', formato: 'cantidad' },
          { clave: 'stock_minimo', titulo: 'Stock mínimo', formato: 'cantidad' },
          { clave: 'cantidad_sugerida', titulo: 'Cantidad a comprar', formato: 'cantidad' },
        ],
        filas: r.detalle.map((d) => ({ ...d, numero_orden: r.numero_orden, proveedor: r.proveedor })),
        vacio: 'Sin insumos',
      },
    ],
  };
}

module.exports = {
  TIPOS,
  factorReposicion,
  cantidadAComprar,
  numeroOrden,
  listarProveedores,
  crearProveedor,
  listarFamilias,
  crearRequisicion,
  obtenerRequisicion,
  listarRequisiciones,
  paraExportar,
};
