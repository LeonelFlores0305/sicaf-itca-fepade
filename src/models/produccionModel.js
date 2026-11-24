const { consulta, una, todas } = require('../db/connection');
const { redondeoSql } = require('./sql');

const COLUMNAS = `p.id, p.receta_id, r.nombre AS receta, p.porciones, p.fecha, p.usuario_id, u.username AS usuario`;
const ORIGEN = `producciones p JOIN recetas r ON r.id = p.receta_id LEFT JOIN usuarios u ON u.id = p.usuario_id`;

async function crear({ receta_id, porciones, usuario_id }) {
  const { id } = await una(
    'INSERT INTO producciones (receta_id, porciones, usuario_id) VALUES ($1, $2, $3) RETURNING id',
    [receta_id, porciones, usuario_id]
  );
  return id;
}

async function agregarDetalle(produccionId, { producto_id, cantidad_teorica, cantidad_real, diferencia, desviacion_pct }) {
  await consulta(
    `INSERT INTO produccion_detalle
       (produccion_id, producto_id, cantidad_teorica, cantidad_real, diferencia, desviacion_pct)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [produccionId, producto_id, cantidad_teorica, cantidad_real, diferencia, desviacion_pct]
  );
}

function buscarPorId(id) {
  return una(`SELECT ${COLUMNAS} FROM ${ORIGEN} WHERE p.id = $1`, [id]);
}

function listarDetalle(produccionId) {
  return todas(
    `SELECT d.producto_id, pr.nombre AS insumo, pr.unidad,
            d.cantidad_teorica, d.cantidad_real, d.diferencia, d.desviacion_pct
     FROM produccion_detalle d
     JOIN productos pr ON pr.id = d.producto_id
     WHERE d.produccion_id = $1
     ORDER BY d.id`,
    [produccionId]
  );
}

// [inicio, fin) en texto UTC (la sesión de PostgreSQL trabaja en UTC).
function listarEntre(inicio, fin) {
  return todas(
    `SELECT ${COLUMNAS},
            (SELECT COUNT(*) FROM produccion_detalle d WHERE d.produccion_id = p.id AND d.diferencia <> 0) AS ingredientes_con_diferencia
     FROM ${ORIGEN}
     WHERE p.fecha >= $1 AND p.fecha < $2
     ORDER BY p.id DESC`,
    [inicio, fin]
  );
}

// Consumo agregado por insumo en el período: teórico, real y diferencia (RF-08, RF-11).
function consumoPorInsumoEntre(inicio, fin) {
  return todas(
    `SELECT d.producto_id, pr.nombre AS insumo, pr.unidad,
            ${redondeoSql('SUM(d.cantidad_teorica)')} AS cantidad_teorica,
            ${redondeoSql('SUM(d.cantidad_real)')} AS cantidad_real,
            ${redondeoSql('SUM(d.diferencia)')} AS diferencia
     FROM produccion_detalle d
     JOIN producciones p ON p.id = d.produccion_id
     JOIN productos pr ON pr.id = d.producto_id
     WHERE p.fecha >= $1 AND p.fecha < $2
     GROUP BY d.producto_id, pr.nombre, pr.unidad`,
    [inicio, fin]
  );
}

module.exports = { crear, agregarDetalle, buscarPorId, listarDetalle, listarEntre, consumoPorInsumoEntre };
