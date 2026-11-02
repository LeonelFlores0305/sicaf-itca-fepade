// Única puerta para cambiar stock_actual (RF-04, RNF-03). Cada cambio:
//   1. ocurre dentro de una transacción (BEGIN IMMEDIATE ... COMMIT / ROLLBACK),
//   2. nunca deja el stock negativo,
//   3. registra su movimiento de kardex con el saldo resultante.
// Así se cumple siempre: stock_actual = SUM(sentido * cantidad) de sus movimientos.
const conexion = require('../db/connection');
const { enTransaccion } = require('../db/transaccion');
const movimientoModel = require('../models/movimientoModel');
const productoModel = require('../models/productoModel');
const { compararNombres, redondear } = require('../utils/formato');
const { ConflictError, NotFoundError, StockInsuficienteError } = require('../utils/errores');

const SENTIDO_POR_TIPO = { ENTRADA: 1, SALIDA: -1, PRODUCCION: -1, MERMA: -1 };

// RF-05: alerta cuando el stock llega al mínimo o baja de él.
const enAlerta = ({ stock_actual, stock_minimo }) => stock_actual <= stock_minimo;
const conAlerta = (producto) => ({ ...producto, en_alerta: enAlerta(producto) });

function obtenerProducto(productoId, db) {
  const producto = productoModel.buscarActivoPorId(productoId, db);
  if (!producto) throw new NotFoundError('Insumo no encontrado');
  return producto;
}

/**
 * Aplica un movimiento dentro de una transacción ya abierta. Lo usan las entradas y salidas, y
 * lo reutilizarán producción y mermas para que su descuento sea parte de su propia transacción.
 * `sentido` solo se indica para AJUSTE; los demás tipos tienen un sentido fijo.
 */
function aplicarMovimiento(
  { productoId, tipo, cantidad, sentido = SENTIDO_POR_TIPO[tipo], usuarioId = null, referenciaTipo = null, referenciaId = null, observacion = null },
  db = conexion.db
) {
  // Error de programación, no de la persona usuaria: sin transacción no hay garantía de atomicidad.
  if (!db.inTransaction) throw new Error('aplicarMovimiento debe ejecutarse dentro de una transacción');

  const cantidadMovida = redondear(cantidad);
  if (!(cantidadMovida > 0) || ![1, -1].includes(sentido)) {
    throw new Error(`Movimiento inválido: ${tipo} ${sentido} ${cantidad}`);
  }

  const producto = obtenerProducto(productoId, db);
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
  if (productoModel.actualizarStock(producto.id, saldo, producto.stock_actual, db) !== 1) {
    throw new ConflictError('El stock cambió mientras se registraba el movimiento. Inténtalo de nuevo');
  }

  const movimientoId = movimientoModel.registrar(
    {
      producto_id: producto.id,
      tipo,
      sentido,
      cantidad: cantidadMovida,
      saldo_resultante: saldo,
      referencia_tipo: referenciaTipo,
      referencia_id: referenciaId,
      observacion,
      usuario_id: usuarioId,
    },
    db
  );

  return {
    movimiento: movimientoModel.buscarPorId(movimientoId, db),
    producto: conAlerta({ ...producto, stock_actual: saldo }),
  };
}

const registrarEntrada = ({ producto_id, cantidad, observacion }, usuarioId) =>
  enTransaccion(() =>
    aplicarMovimiento({ productoId: producto_id, tipo: 'ENTRADA', cantidad, observacion, usuarioId })
  );

const registrarSalida = ({ producto_id, cantidad, observacion }, usuarioId) =>
  enTransaccion(() =>
    aplicarMovimiento({ productoId: producto_id, tipo: 'SALIDA', cantidad, observacion, usuarioId })
  );

function listarExistencias() {
  return productoModel
    .listarActivos()
    .toSorted((a, b) => compararNombres(a.nombre, b.nombre))
    .map(conAlerta);
}

const listarAlertas = () => listarExistencias().filter((p) => p.en_alerta);

function kardex(productoId) {
  const producto = conAlerta(obtenerProducto(productoId));
  const movimientos = movimientoModel.listarPorProducto(producto.id);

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

module.exports = {
  aplicarMovimiento,
  registrarEntrada,
  registrarSalida,
  listarExistencias,
  listarAlertas,
  kardex,
  enAlerta,
};
