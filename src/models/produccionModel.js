const conexion = require('../db/connection');

const COLUMNAS = `p.id, p.receta_id, r.nombre AS receta, p.porciones, p.fecha, p.usuario_id, u.username AS usuario`;
const ORIGEN = `producciones p JOIN recetas r ON r.id = p.receta_id LEFT JOIN usuarios u ON u.id = p.usuario_id`;

function crear({ receta_id, porciones, usuario_id }, db = conexion.db) {
  const { lastInsertRowid } = db
    .prepare('INSERT INTO producciones (receta_id, porciones, usuario_id) VALUES (?, ?, ?)')
    .run(receta_id, porciones, usuario_id);
  return Number(lastInsertRowid);
}

function agregarDetalle(
  produccionId,
  { producto_id, cantidad_teorica, cantidad_real, diferencia, desviacion_pct },
  db = conexion.db
) {
  db.prepare(
    `INSERT INTO produccion_detalle
       (produccion_id, producto_id, cantidad_teorica, cantidad_real, diferencia, desviacion_pct)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(produccionId, producto_id, cantidad_teorica, cantidad_real, diferencia, desviacion_pct);
}

function buscarPorId(id, db = conexion.db) {
  return db.prepare(`SELECT ${COLUMNAS} FROM ${ORIGEN} WHERE p.id = ?`).get(id);
}

function listarDetalle(produccionId, db = conexion.db) {
  return db
    .prepare(
      `SELECT d.producto_id, pr.nombre AS insumo, pr.unidad,
              d.cantidad_teorica, d.cantidad_real, d.diferencia, d.desviacion_pct
       FROM produccion_detalle d
       JOIN productos pr ON pr.id = d.producto_id
       WHERE d.produccion_id = ?
       ORDER BY d.id`
    )
    .all(produccionId);
}

// [inicio, fin) en texto UTC con el mismo formato que CURRENT_TIMESTAMP: se comparan como texto.
function listarEntre(inicio, fin, db = conexion.db) {
  return db
    .prepare(
      `SELECT ${COLUMNAS},
              (SELECT COUNT(*) FROM produccion_detalle d WHERE d.produccion_id = p.id AND d.diferencia <> 0) AS ingredientes_con_diferencia
       FROM ${ORIGEN}
       WHERE p.fecha >= ? AND p.fecha < ?
       ORDER BY p.id DESC`
    )
    .all(inicio, fin);
}

// Consumo agregado por insumo en el período: teórico, real y diferencia (RF-08, RF-11).
function consumoPorInsumoEntre(inicio, fin, db = conexion.db) {
  return db
    .prepare(
      `SELECT d.producto_id, pr.nombre AS insumo, pr.unidad,
              ROUND(SUM(d.cantidad_teorica), 4) AS cantidad_teorica,
              ROUND(SUM(d.cantidad_real), 4) AS cantidad_real,
              ROUND(SUM(d.diferencia), 4) AS diferencia
       FROM produccion_detalle d
       JOIN producciones p ON p.id = d.produccion_id
       JOIN productos pr ON pr.id = d.producto_id
       WHERE p.fecha >= ? AND p.fecha < ?
       GROUP BY d.producto_id`
    )
    .all(inicio, fin);
}

module.exports = { crear, agregarDetalle, buscarPorId, listarDetalle, listarEntre, consumoPorInsumoEntre };
