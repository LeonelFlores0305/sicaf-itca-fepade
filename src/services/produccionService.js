// Producción con descuento automático (RF-07) y consumo real contra teórico (RF-08).
// Todo o nada: la producción, su detalle y cada descuento de inventario viajan en UNA transacción.
// Los insumos de la receta se bloquean (FOR UPDATE) antes de validar el stock: nadie más puede
// moverlos hasta el COMMIT. Si un solo insumo no alcanza, se lanza el error antes de escribir y,
// por si algo fallara después, el ROLLBACK deshace todo: nunca queda un descuento parcial (TC-17).
const { enTransaccion } = require('../db/transaccion');
const produccionModel = require('../models/produccionModel');
const productoModel = require('../models/productoModel');
const recetaModel = require('../models/recetaModel');
const inventarioService = require('./inventarioService');
const { calcularConsumo, faltantes } = require('../utils/calculoProduccion');
const { diaLocal, rangoUtcDelDia } = require('../utils/fechas');
const { ConflictError, NotFoundError, StockInsuficienteError, ValidationError } = require('../utils/errores');

async function obtenerReceta(recetaId) {
  const receta = await recetaModel.buscarActivaPorId(recetaId);
  if (!receta) throw new NotFoundError('Receta no encontrada');
  return { ...receta, ingredientes: await recetaModel.listarIngredientes(recetaId) };
}

// Solo se puede declarar consumo real de insumos que la receta lleva.
function consumoRealComoMapa(consumoReal, ingredientes) {
  const enReceta = new Set(ingredientes.map((i) => i.producto_id));
  const errores = consumoReal
    .map(({ producto_id }, indice) =>
      enReceta.has(producto_id)
        ? null
        : { campo: `consumo_real.${indice}.producto_id`, mensaje: 'El insumo no forma parte de la receta' }
    )
    .filter(Boolean);
  if (errores.length) throw new ValidationError(errores);
  return new Map(consumoReal.map(({ producto_id, cantidad_real }) => [producto_id, cantidad_real]));
}

// Lee y bloquea el stock dentro de la transacción. Siempre en orden de id: dos producciones que
// comparten insumos los bloquean en el mismo orden y no pueden quedar esperándose (deadlock).
// Un insumo eliminado no puede consumirse.
async function stockDeIngredientes(ingredientes) {
  const stock = new Map();
  for (const { producto_id, insumo } of ingredientes.toSorted((a, b) => a.producto_id - b.producto_id)) {
    const producto = await productoModel.buscarActivoPorId(producto_id, { bloquear: true });
    if (!producto) {
      throw new ConflictError(`El insumo ${insumo} fue eliminado: edita la receta antes de producir`);
    }
    stock.set(producto_id, producto.stock_actual);
  }
  return stock;
}

async function obtener(id) {
  const produccion = await produccionModel.buscarPorId(id);
  if (!produccion) throw new NotFoundError('Producción no encontrada');
  return { ...produccion, detalle: await produccionModel.listarDetalle(id) };
}

function registrar({ receta_id, porciones, consumo_real = [] }, usuarioId) {
  return enTransaccion(async () => {
    const receta = await obtenerReceta(receta_id);
    const consumo = calcularConsumo(receta.ingredientes, porciones, consumoRealComoMapa(consumo_real, receta.ingredientes));

    // Se valida TODO antes de escribir: el error lista cada insumo que no alcanza.
    const sinStock = faltantes(consumo, await stockDeIngredientes(receta.ingredientes));
    if (sinStock.length) throw new StockInsuficienteError(sinStock);

    const id = await produccionModel.crear({ receta_id: receta.id, porciones, usuario_id: usuarioId });
    const saldos = [];
    for (const linea of consumo) {
      await produccionModel.agregarDetalle(id, linea);
      // Un consumo real de 0 queda en el detalle, pero no mueve stock: no hay movimiento que registrar.
      if (linea.cantidad_real === 0) continue;
      const { producto } = await inventarioService.aplicarMovimiento({
        productoId: linea.producto_id,
        tipo: 'PRODUCCION',
        cantidad: linea.cantidad_real,
        usuarioId,
        referenciaTipo: 'PRODUCCION',
        referenciaId: id,
        observacion: `${receta.nombre} · ${porciones} ${porciones === 1 ? 'porción' : 'porciones'}`,
      });
      saldos.push({
        producto_id: producto.id,
        insumo: producto.nombre,
        unidad: producto.unidad,
        stock_actual: producto.stock_actual,
        stock_minimo: producto.stock_minimo,
        en_alerta: producto.en_alerta,
      });
    }

    return { produccion: await obtener(id), saldos };
  });
}

// Historial de un día local (TC-18). Sin fecha: hoy en la zona de la cafetería.
async function listarDelDia(dia = diaLocal()) {
  const { inicio, fin } = rangoUtcDelDia(dia);
  const producciones = await produccionModel.listarEntre(inicio, fin);
  return {
    fecha: dia,
    producciones,
    total: producciones.length,
    total_porciones: producciones.reduce((suma, p) => suma + p.porciones, 0),
  };
}

module.exports = { registrar, obtener, listarDelDia };
