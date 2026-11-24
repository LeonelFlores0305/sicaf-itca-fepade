const { una, todas } = require('../db/connection');
const { redondeoSql } = require('./sql');

const COLUMNAS = `m.id, m.producto_id, p.nombre AS insumo, p.unidad, m.tipo, m.cantidad, m.motivo,
  m.fecha, m.usuario_id, u.username AS usuario`;
const ORIGEN = `mermas m JOIN productos p ON p.id = m.producto_id LEFT JOIN usuarios u ON u.id = m.usuario_id`;

async function crear({ producto_id, tipo, cantidad, motivo, usuario_id }) {
  const { id } = await una(
    'INSERT INTO mermas (producto_id, tipo, cantidad, motivo, usuario_id) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [producto_id, tipo, cantidad, motivo, usuario_id]
  );
  return id;
}

function buscarPorId(id) {
  return una(`SELECT ${COLUMNAS} FROM ${ORIGEN} WHERE m.id = $1`, [id]);
}

// [inicio, fin) en texto UTC. Orden cronológico.
function listarEntre(inicio, fin) {
  return todas(`SELECT ${COLUMNAS} FROM ${ORIGEN} WHERE m.fecha >= $1 AND m.fecha < $2 ORDER BY m.fecha, m.id`, [inicio, fin]);
}

// Totales del período por insumo y tipo: la suma se hace en SQL para que coincida con la BD (TC-26).
function totalesEntre(inicio, fin) {
  return todas(
    `SELECT m.producto_id, p.nombre AS insumo, p.unidad,
            ${redondeoSql("SUM(CASE WHEN m.tipo = 'TECNICA' THEN m.cantidad ELSE 0 END)")} AS tecnica,
            ${redondeoSql("SUM(CASE WHEN m.tipo = 'FACTOR_HUMANO' THEN m.cantidad ELSE 0 END)")} AS factor_humano,
            ${redondeoSql('SUM(m.cantidad)')} AS total,
            COUNT(*) AS registros
     FROM mermas m JOIN productos p ON p.id = m.producto_id
     WHERE m.fecha >= $1 AND m.fecha < $2
     GROUP BY m.producto_id, p.nombre, p.unidad
     ORDER BY p.nombre`,
    [inicio, fin]
  );
}

module.exports = { crear, buscarPorId, listarEntre, totalesEntre };
