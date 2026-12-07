// Única puerta para cambiar stock_actual (RF-04, RNF-03). Cada cambio:
//   1. ocurre dentro de una transacción (BEGIN ... COMMIT / ROLLBACK) con la fila del insumo
//      bloqueada (SELECT … FOR UPDATE) desde la lectura del saldo hasta el COMMIT,
//   2. nunca deja el stock negativo,
//   3. registra su movimiento de kardex con el saldo resultante.
// Así se cumple siempre: stock_actual = SUM(sentido * cantidad) de sus movimientos.
const { enTransaccionActiva } = require('../db/connection');
const { enTransaccion } = require('../db/transaccion');
const movimientoModel = require('../models/movimientoModel');
const productoModel = require('../models/productoModel');
const { compararNombres, redondear } = require('../utils/formato');
const { ConflictError, NotFoundError, StockInsuficienteError } = require('../utils/errores');
const { rangoUtcEntre } = require('../utils/fechas');

const SENTIDO_POR_TIPO = { ENTRADA: 1, SALIDA: -1, PRODUCCION: -1, MERMA: -1 };

// RF-05: alerta cuando el stock llega al mínimo o baja de él.
const enAlerta = ({ stock_actual, stock_minimo }) => stock_actual <= stock_minimo;
const conAlerta = (producto) => ({ ...producto, en_alerta: enAlerta(producto) });

async function obtenerProducto(productoId, opciones) {
  const producto = await productoModel.buscarActivoPorId(productoId, opciones);
  if (!producto) throw new NotFoundError('Insumo no encontrado');
  return producto;
}

/**
 * Aplica un movimiento dentro de una transacción ya abierta. Lo usan las entradas y salidas, la
 * producción y las mermas, para que su descuento sea parte de su propia transacción.
 * `sentido` solo se indica para AJUSTE; los demás tipos tienen un sentido fijo.
 */
async function aplicarMovimiento({
  productoId,
  tipo,
  cantidad,
  sentido = SENTIDO_POR_TIPO[tipo],
  usuarioId = null,
  referenciaTipo = null,
  referenciaId = null,
  observacion = null,
}) {
  // Error de programación, no de la persona usuaria: sin transacción no hay garantía de atomicidad.
  if (!enTransaccionActiva()) throw new Error('aplicarMovimiento debe ejecutarse dentro de una transacción');

  const cantidadMovida = redondear(cantidad);
  if (!(cantidadMovida > 0) || ![1, -1].includes(sentido)) {
    throw new Error(`Movimiento inválido: ${tipo} ${sentido} ${cantidad}`);
  }

  // FOR UPDATE: otro movimiento del mismo insumo espera a que esta transacción termine.
  const producto = await obtenerProducto(productoId, { bloquear: true });
  const saldo = redondear(producto.stock_actual + sentido * cantidadMovida);

  if (saldo < 0) {
    throw new StockInsuficienteError([
      {
        producto_id: producto.id,
        insumo: producto.nombre,
        unidad: producto.unidad,
        requerido: cantidadMovida,
        disponible: producto.stock_actual,
      },
    ]);
  }

  // Defensa adicional: la escritura solo procede si el saldo sigue siendo el leído.
  if ((await productoModel.actualizarStock(producto.id, saldo, producto.stock_actual)) !== 1) {
    throw new ConflictError('El stock cambió mientras se registraba el movimiento. Inténtalo de nuevo');
  }

  const movimientoId = await movimientoModel.registrar({
    producto_id: producto.id,
    tipo,
    sentido,
    cantidad: cantidadMovida,
    saldo_resultante: saldo,
    referencia_tipo: referenciaTipo,
    referencia_id: referenciaId,
    observacion,
    usuario_id: usuarioId,
  });

  return {
    movimiento: await movimientoModel.buscarPorId(movimientoId),
    producto: conAlerta({ ...producto, stock_actual: saldo }),
  };
}

const registrarEntrada = ({ producto_id, cantidad, observacion }, usuarioId) =>
  enTransaccion(() => aplicarMovimiento({ productoId: producto_id, tipo: 'ENTRADA', cantidad, observacion, usuarioId }));

const registrarSalida = ({ producto_id, cantidad, observacion }, usuarioId) =>
  enTransaccion(() => aplicarMovimiento({ productoId: producto_id, tipo: 'SALIDA', cantidad, observacion, usuarioId }));

async function listarExistencias() {
  return (await productoModel.listarActivos()).toSorted((a, b) => compararNombres(a.nombre, b.nombre)).map(conAlerta);
}

const listarAlertas = async () => (await listarExistencias()).filter((p) => p.en_alerta);

async function kardex(productoId) {
  const producto = conAlerta(await obtenerProducto(productoId));
  const movimientos = await movimientoModel.listarPorProducto(producto.id);

  const totales = movimientos.reduce(
    (acc, m) => {
      if (m.sentido === 1) acc.entradas = redondear(acc.entradas + m.cantidad);
      else acc.salidas = redondear(acc.salidas + m.cantidad);
      return acc;
    },
    { entradas: 0, salidas: 0 }
  );

  return { producto, movimientos, totales: { ...totales, saldo: producto.stock_actual } };
}

// Tope de filas del historial general: el resto se alcanza acotando fechas o filtros.
const LIMITE_HISTORIAL = 300;

// Historial general (todos los insumos): entradas, salidas, producción, mermas y ajustes del período,
// con filtros opcionales por tipo, insumo, usuario y texto. Lo más reciente primero.
async function historialMovimientos({ desde, hasta, tipo, producto_id: productoId, usuario, buscar }) {
  const { inicio, fin } = rangoUtcEntre(desde, hasta);
  const filtro = { inicio, fin, tipo, productoId, usuario, buscar };
  const [movimientos, total, usuarios] = await Promise.all([
    movimientoModel.buscarHistorial(filtro, LIMITE_HISTORIAL),
    movimientoModel.contarHistorial(filtro),
    movimientoModel.usuariosEntre(inicio, fin),
  ]);
  return { desde, hasta, movimientos, total, limite: LIMITE_HISTORIAL, usuarios };
}

module.exports = {
  aplicarMovimiento,
  historialMovimientos,
  LIMITE_HISTORIAL,
  registrarEntrada,
  registrarSalida,
  listarExistencias,
  listarAlertas,
  kardex,
  enAlerta,
};
