const conexion = require('../db/connection');

const COLUMNAS = `r.id, r.correlativo, r.numero_orden, r.tipo, r.familia, r.factor_reposicion, r.fecha,
  r.proveedor_id, pv.nombre AS proveedor, r.usuario_id, u.username AS usuario`;
const ORIGEN = `requisiciones r JOIN proveedores pv ON pv.id = r.proveedor_id LEFT JOIN usuarios u ON u.id = r.usuario_id`;

// Debe llamarse dentro de la transacción que inserta: BEGIN IMMEDIATE impide que otra conexión
// tome el mismo número entre esta lectura y el INSERT (y UNIQUE lo garantiza de todos modos).
function siguienteCorrelativo(db = conexion.db) {
  return db.prepare('SELECT COALESCE(MAX(correlativo), 0) + 1 AS siguiente FROM requisiciones').get().siguiente;
}

function crear({ correlativo, numero_orden, proveedor_id, tipo, familia, factor_reposicion, usuario_id }, db = conexion.db) {
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO requisiciones (correlativo, numero_orden, proveedor_id, tipo, familia, factor_reposicion, usuario_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(correlativo, numero_orden, proveedor_id, tipo, familia, factor_reposicion, usuario_id);
  return Number(lastInsertRowid);
}

function agregarDetalle(requisicionId, { producto_id, stock_actual, stock_minimo, cantidad_sugerida }, db = conexion.db) {
  db.prepare(
    `INSERT INTO requisicion_detalle (requisicion_id, producto_id, stock_actual, stock_minimo, cantidad_sugerida)
     VALUES (?, ?, ?, ?, ?)`
  ).run(requisicionId, producto_id, stock_actual, stock_minimo, cantidad_sugerida);
}

function buscarPorId(id, db = conexion.db) {
  return db.prepare(`SELECT ${COLUMNAS} FROM ${ORIGEN} WHERE r.id = ?`).get(id);
}

function listarDetalle(requisicionId, db = conexion.db) {
  return db
    .prepare(
      `SELECT d.producto_id, p.nombre AS insumo, p.unidad, p.familia, d.stock_actual, d.stock_minimo, d.cantidad_sugerida
       FROM requisicion_detalle d JOIN productos p ON p.id = d.producto_id
       WHERE d.requisicion_id = ?
       ORDER BY p.nombre`
    )
    .all(requisicionId);
}

// Más recientes primero, con cuántos insumos lleva cada una.
function listarRecientes(limite, db = conexion.db) {
  return db
    .prepare(
      `SELECT ${COLUMNAS}, (SELECT COUNT(*) FROM requisicion_detalle d WHERE d.requisicion_id = r.id) AS insumos
       FROM ${ORIGEN} ORDER BY r.correlativo DESC LIMIT ?`
    )
    .all(limite);
}

module.exports = { siguienteCorrelativo, crear, agregarDetalle, buscarPorId, listarDetalle, listarRecientes };
