const { una, todas } = require('../db/connection');
const { redondeoSql } = require('./sql');

const COLUMNAS_PUBLICAS = `m.id, m.producto_id, m.tipo, m.sentido, m.cantidad, m.saldo_resultante,
  m.referencia_tipo, m.referencia_id, m.observacion, m.fecha, m.usuario_id, u.username AS usuario`;

async function registrar({
  producto_id,
  tipo,
  sentido,
  cantidad,
  saldo_resultante,
  referencia_tipo = null,
  referencia_id = null,
  observacion = null,
  usuario_id = null,
}) {
  const { id } = await una(
    `INSERT INTO movimientos_inventario
       (producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, referencia_id, observacion, usuario_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, referencia_id, observacion, usuario_id]
  );
  return id;
}

function buscarPorId(id) {
  return una(
    `SELECT ${COLUMNAS_PUBLICAS} FROM movimientos_inventario m LEFT JOIN usuarios u ON u.id = m.usuario_id WHERE m.id = $1`,
    [id]
  );
}

// Orden cronológico: el id crece con cada inserción.
function listarPorProducto(productoId) {
  return todas(
    `SELECT ${COLUMNAS_PUBLICAS} FROM movimientos_inventario m
     LEFT JOIN usuarios u ON u.id = m.usuario_id
     WHERE m.producto_id = $1 ORDER BY m.id`,
    [productoId]
  );
}

// ---- Consultas por período (RF-11). Límites en texto UTC 'AAAA-MM-DD HH:MM:SS' (sesión en UTC). ----

// Saldo de un insumo justo antes del instante indicado (0 si no tenía movimientos).
async function saldoAntesDe(productoId, instante) {
  const fila = await una(
    `SELECT saldo_resultante FROM movimientos_inventario
     WHERE producto_id = $1 AND fecha < $2 ORDER BY fecha DESC, id DESC LIMIT 1`,
    [productoId, instante]
  );
  return fila?.saldo_resultante ?? 0;
}

function listarPorProductoEntre(productoId, inicio, fin) {
  return todas(
    `SELECT ${COLUMNAS_PUBLICAS} FROM movimientos_inventario m
     LEFT JOIN usuarios u ON u.id = m.usuario_id
     WHERE m.producto_id = $1 AND m.fecha >= $2 AND m.fecha < $3
     ORDER BY m.fecha, m.id`,
    [productoId, inicio, fin]
  );
}

// Por cada insumo activo: saldo al inicio, entradas y salidas del período, y saldo al final.
// $1 = inicio, $2 = fin.
function resumenPorProductoEntre(inicio, fin) {
  const saldoAntes = (parametro) => `COALESCE((
      SELECT s.saldo_resultante FROM movimientos_inventario s
      WHERE s.producto_id = p.id AND s.fecha < ${parametro}
      ORDER BY s.fecha DESC, s.id DESC LIMIT 1), 0)`;
  return todas(
    `SELECT p.id AS producto_id, p.nombre AS insumo, p.unidad, p.stock_minimo,
            ${saldoAntes('$1')} AS saldo_inicial,
            COALESCE((SELECT ${redondeoSql('SUM(e.cantidad)')} FROM movimientos_inventario e
                      WHERE e.producto_id = p.id AND e.sentido = 1 AND e.fecha >= $1 AND e.fecha < $2), 0) AS entradas,
            COALESCE((SELECT ${redondeoSql('SUM(x.cantidad)')} FROM movimientos_inventario x
                      WHERE x.producto_id = p.id AND x.sentido = -1 AND x.fecha >= $1 AND x.fecha < $2), 0) AS salidas,
            ${saldoAntes('$2')} AS saldo_final
     FROM productos p
     WHERE p.activo
       -- Solo insumos que ya tenían kardex al cierre del período: uno creado después no existía
       -- entonces, y listarlo con saldo 0 lo marcaba "Bajo mínimo" en un rango vacío (TC-25).
       AND EXISTS (SELECT 1 FROM movimientos_inventario k WHERE k.producto_id = p.id AND k.fecha < $2)`,
    [inicio, fin]
  );
}

// Todos los movimientos de insumos activos en [inicio, fin): la materia prima de las tendencias del panel.
function listarEntre(inicio, fin) {
  return todas(
    `SELECT m.producto_id, m.tipo, m.sentido, m.cantidad, m.referencia_tipo, m.fecha
     FROM movimientos_inventario m JOIN productos p ON p.id = m.producto_id
     WHERE p.activo AND m.fecha >= $1 AND m.fecha < $2
     ORDER BY m.fecha, m.id`,
    [inicio, fin]
  );
}

// ---- Historial general: todos los insumos, con filtros ----

// % y _ son comodines de LIKE: se escapan para que «50%» o «a_b» se busquen tal cual.
const escaparLike = (texto) => texto.replace(/[\\%_]/g, (c) => `\\${c}`);

// WHERE común del historial y su conteo. $1 = inicio y $2 = fin (texto UTC); el resto, solo si llega.
function filtroHistorial({ inicio, fin, tipo, productoId, usuario, buscar }) {
  const parametros = [inicio, fin];
  const condiciones = ['m.fecha >= $1', 'm.fecha < $2'];
  const siguiente = (valor) => {
    parametros.push(valor);
    return `$${parametros.length}`;
  };
  if (tipo) condiciones.push(`m.tipo = ${siguiente(tipo)}`);
  if (productoId) condiciones.push(`m.producto_id = ${siguiente(productoId)}`);
  if (usuario) condiciones.push(`u.username = ${siguiente(usuario)}`);
  if (buscar) {
    const patron = siguiente(`%${escaparLike(buscar)}%`);
    condiciones.push(
      `(p.nombre ILIKE ${patron} OR m.observacion ILIKE ${patron} OR u.username ILIKE ${patron} OR p.familia ILIKE ${patron})`
    );
  }
  return { where: condiciones.join(' AND '), parametros };
}

const ORIGEN_HISTORIAL = `movimientos_inventario m
  JOIN productos p ON p.id = m.producto_id
  LEFT JOIN usuarios u ON u.id = m.usuario_id`;

// Lo más reciente primero: es lo que se acaba de registrar (una merma, una producción…).
function buscarHistorial(filtro, limite) {
  const { where, parametros } = filtroHistorial(filtro);
  return todas(
    `SELECT ${COLUMNAS_PUBLICAS}, p.nombre AS insumo, p.unidad
     FROM ${ORIGEN_HISTORIAL} WHERE ${where}
     ORDER BY m.fecha DESC, m.id DESC LIMIT ${Number(limite)}`,
    parametros
  );
}

async function contarHistorial(filtro) {
  const { where, parametros } = filtroHistorial(filtro);
  return (await una(`SELECT COUNT(*) AS total FROM ${ORIGEN_HISTORIAL} WHERE ${where}`, parametros)).total;
}

// Quién registró movimientos en el período: alimenta el filtro por usuario.
async function usuariosEntre(inicio, fin) {
  const filas = await todas(
    `SELECT DISTINCT u.username FROM movimientos_inventario m JOIN usuarios u ON u.id = m.usuario_id
     WHERE m.fecha >= $1 AND m.fecha < $2 ORDER BY u.username`,
    [inicio, fin]
  );
  return filas.map((f) => f.username);
}

module.exports = {
  registrar,
  buscarPorId,
  listarPorProducto,
  saldoAntesDe,
  listarPorProductoEntre,
  resumenPorProductoEntre,
  listarEntre,
  buscarHistorial,
  contarHistorial,
  usuariosEntre,
};
