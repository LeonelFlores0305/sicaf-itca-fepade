const conexion = require('../db/connection');

const COLUMNAS_PUBLICAS = `m.id, m.producto_id, m.tipo, m.sentido, m.cantidad, m.saldo_resultante,
  m.referencia_tipo, m.referencia_id, m.observacion, m.fecha, m.usuario_id, u.username AS usuario`;

function registrar(
  { producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo = null, referencia_id = null, observacion = null, usuario_id = null },
  db = conexion.db
) {
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO movimientos_inventario
         (producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, referencia_id, observacion, usuario_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, referencia_id, observacion, usuario_id);
  return Number(lastInsertRowid);
}

function buscarPorId(id, db = conexion.db) {
  return db
    .prepare(`SELECT ${COLUMNAS_PUBLICAS} FROM movimientos_inventario m LEFT JOIN usuarios u ON u.id = m.usuario_id WHERE m.id = ?`)
    .get(id);
}

// Orden cronológico: el id crece con cada inserción.
function listarPorProducto(productoId, db = conexion.db) {
  return db
    .prepare(
      `SELECT ${COLUMNAS_PUBLICAS} FROM movimientos_inventario m
       LEFT JOIN usuarios u ON u.id = m.usuario_id
       WHERE m.producto_id = ? ORDER BY m.id`
    )
    .all(productoId);
}

// ---- Consultas por período (RF-11). Fechas en texto UTC como las guarda CURRENT_TIMESTAMP. ----

// Saldo de un insumo justo antes del instante indicado (0 si no tenía movimientos).
function saldoAntesDe(productoId, instante, db = conexion.db) {
  const fila = db
    .prepare(
      `SELECT saldo_resultante FROM movimientos_inventario
       WHERE producto_id = ? AND fecha < ? ORDER BY fecha DESC, id DESC LIMIT 1`
    )
    .get(productoId, instante);
  return fila?.saldo_resultante ?? 0;
}

function listarPorProductoEntre(productoId, inicio, fin, db = conexion.db) {
  return db
    .prepare(
      `SELECT ${COLUMNAS_PUBLICAS} FROM movimientos_inventario m
       LEFT JOIN usuarios u ON u.id = m.usuario_id
       WHERE m.producto_id = ? AND m.fecha >= ? AND m.fecha < ?
       ORDER BY m.fecha, m.id`
    )
    .all(productoId, inicio, fin);
}

// Por cada insumo activo: saldo al inicio, entradas y salidas del período, y saldo al final.
function resumenPorProductoEntre(inicio, fin, db = conexion.db) {
  const saldoAntes = (columna) => `COALESCE((
      SELECT s.saldo_resultante FROM movimientos_inventario s
      WHERE s.producto_id = p.id AND s.fecha < ${columna}
      ORDER BY s.fecha DESC, s.id DESC LIMIT 1), 0)`;
  return db
    .prepare(
      `SELECT p.id AS producto_id, p.nombre AS insumo, p.unidad, p.stock_minimo,
              ${saldoAntes('@inicio')} AS saldo_inicial,
              COALESCE((SELECT ROUND(SUM(e.cantidad), 4) FROM movimientos_inventario e
                        WHERE e.producto_id = p.id AND e.sentido = 1 AND e.fecha >= @inicio AND e.fecha < @fin), 0) AS entradas,
              COALESCE((SELECT ROUND(SUM(x.cantidad), 4) FROM movimientos_inventario x
                        WHERE x.producto_id = p.id AND x.sentido = -1 AND x.fecha >= @inicio AND x.fecha < @fin), 0) AS salidas,
              ${saldoAntes('@fin')} AS saldo_final
       FROM productos p
       WHERE p.activo = 1
         -- Solo insumos que ya tenían kardex al cierre del período: uno creado después no existía
         -- entonces, y listarlo con saldo 0 lo marcaba "Bajo mínimo" en un rango vacío (TC-25).
         AND EXISTS (SELECT 1 FROM movimientos_inventario k WHERE k.producto_id = p.id AND k.fecha < @fin)`
    )
    .all({ inicio, fin });
}

// Todos los movimientos de insumos activos en [inicio, fin): la materia prima de las tendencias del panel.
function listarEntre(inicio, fin, db = conexion.db) {
  return db
    .prepare(
      `SELECT m.producto_id, m.tipo, m.sentido, m.cantidad, m.referencia_tipo, m.fecha
       FROM movimientos_inventario m JOIN productos p ON p.id = m.producto_id
       WHERE p.activo = 1 AND m.fecha >= ? AND m.fecha < ?
       ORDER BY m.fecha, m.id`
    )
    .all(inicio, fin);
}

module.exports = { registrar, buscarPorId, listarPorProducto, saldoAntesDe, listarPorProductoEntre, resumenPorProductoEntre, listarEntre };
