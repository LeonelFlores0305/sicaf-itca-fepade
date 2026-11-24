const { consulta, una, todas, enTransaccionActiva } = require('../db/connection');

const COLUMNAS = `r.id, r.correlativo, r.numero_orden, r.tipo, r.familia, r.factor_reposicion, r.fecha,
  r.proveedor_id, pv.nombre AS proveedor, r.usuario_id, u.username AS usuario`;
const ORIGEN = `requisiciones r JOIN proveedores pv ON pv.id = r.proveedor_id LEFT JOIN usuarios u ON u.id = r.usuario_id`;
const LLAVE_CORRELATIVO = 'sicaf.requisiciones.correlativo';

/**
 * Debe llamarse dentro de la transacción que inserta. El advisory lock se mantiene hasta el COMMIT:
 * otra requisición simultánea espera aquí y luego lee el número ya confirmado, así no hay huecos
 * ni choques (y UNIQUE lo garantiza de todos modos).
 */
async function siguienteCorrelativo() {
  if (!enTransaccionActiva()) throw new Error('siguienteCorrelativo debe ejecutarse dentro de una transacción');
  await consulta('SELECT pg_advisory_xact_lock(hashtext($1))', [LLAVE_CORRELATIVO]);
  const { siguiente } = await una('SELECT COALESCE(MAX(correlativo), 0) + 1 AS siguiente FROM requisiciones');
  return siguiente;
}

async function crear({ correlativo, numero_orden, proveedor_id, tipo, familia, factor_reposicion, usuario_id }) {
  const { id } = await una(
    `INSERT INTO requisiciones (correlativo, numero_orden, proveedor_id, tipo, familia, factor_reposicion, usuario_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [correlativo, numero_orden, proveedor_id, tipo, familia, factor_reposicion, usuario_id]
  );
  return id;
}

async function agregarDetalle(requisicionId, { producto_id, stock_actual, stock_minimo, cantidad_sugerida }) {
  await consulta(
    `INSERT INTO requisicion_detalle (requisicion_id, producto_id, stock_actual, stock_minimo, cantidad_sugerida)
     VALUES ($1, $2, $3, $4, $5)`,
    [requisicionId, producto_id, stock_actual, stock_minimo, cantidad_sugerida]
  );
}

function buscarPorId(id) {
  return una(`SELECT ${COLUMNAS} FROM ${ORIGEN} WHERE r.id = $1`, [id]);
}

function listarDetalle(requisicionId) {
  return todas(
    `SELECT d.producto_id, p.nombre AS insumo, p.unidad, p.familia, d.stock_actual, d.stock_minimo, d.cantidad_sugerida
     FROM requisicion_detalle d JOIN productos p ON p.id = d.producto_id
     WHERE d.requisicion_id = $1
     ORDER BY p.nombre`,
    [requisicionId]
  );
}

// Más recientes primero, con cuántos insumos lleva cada una.
function listarRecientes(limite) {
  return todas(
    `SELECT ${COLUMNAS}, (SELECT COUNT(*) FROM requisicion_detalle d WHERE d.requisicion_id = r.id) AS insumos
     FROM ${ORIGEN} ORDER BY r.correlativo DESC LIMIT $1`,
    [limite]
  );
}

module.exports = { siguienteCorrelativo, crear, agregarDetalle, buscarPorId, listarDetalle, listarRecientes };
