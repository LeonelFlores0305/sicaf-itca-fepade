const conexion = require('../db/connection');

const COLUMNAS = `m.id, m.producto_id, p.nombre AS insumo, p.unidad, m.tipo, m.cantidad, m.motivo,
  m.fecha, m.usuario_id, u.username AS usuario`;
const ORIGEN = `mermas m JOIN productos p ON p.id = m.producto_id LEFT JOIN usuarios u ON u.id = m.usuario_id`;

function crear({ producto_id, tipo, cantidad, motivo, usuario_id }, db = conexion.db) {
  const { lastInsertRowid } = db
    .prepare('INSERT INTO mermas (producto_id, tipo, cantidad, motivo, usuario_id) VALUES (?, ?, ?, ?, ?)')
    .run(producto_id, tipo, cantidad, motivo, usuario_id);
  return Number(lastInsertRowid);
}

function buscarPorId(id, db = conexion.db) {
  return db.prepare(`SELECT ${COLUMNAS} FROM ${ORIGEN} WHERE m.id = ?`).get(id);
}

// [inicio, fin) en texto UTC, mismo formato que CURRENT_TIMESTAMP. Orden cronológico.
function listarEntre(inicio, fin, db = conexion.db) {
  return db.prepare(`SELECT ${COLUMNAS} FROM ${ORIGEN} WHERE m.fecha >= ? AND m.fecha < ? ORDER BY m.fecha, m.id`).all(inicio, fin);
}

// Totales del período por insumo y tipo: la suma se hace en SQL para que coincida con la BD (TC-26).
function totalesEntre(inicio, fin, db = conexion.db) {
  return db
    .prepare(
      `SELECT m.producto_id, p.nombre AS insumo, p.unidad,
              ROUND(SUM(CASE WHEN m.tipo = 'TECNICA' THEN m.cantidad ELSE 0 END), 4) AS tecnica,
              ROUND(SUM(CASE WHEN m.tipo = 'FACTOR_HUMANO' THEN m.cantidad ELSE 0 END), 4) AS factor_humano,
              ROUND(SUM(m.cantidad), 4) AS total,
              COUNT(*) AS registros
       FROM mermas m JOIN productos p ON p.id = m.producto_id
       WHERE m.fecha >= ? AND m.fecha < ?
       GROUP BY m.producto_id
       ORDER BY p.nombre`
    )
    .all(inicio, fin);
}

module.exports = { crear, buscarPorId, listarEntre, totalesEntre };
