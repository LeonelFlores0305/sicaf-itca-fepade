const { consulta, una, todas } = require('../db/connection');

const COLUMNAS_PUBLICAS = 'id, nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo, creado_en';

function listarActivos() {
  return todas(`SELECT ${COLUMNAS_PUBLICAS} FROM productos WHERE activo ORDER BY id`);
}

/**
 * bloquear: SELECT … FOR UPDATE. Dentro de una transacción, nadie más puede cambiar ese insumo
 * hasta el COMMIT: es lo que antes daba BEGIN IMMEDIATE en SQLite (leer el saldo y escribirlo
 * sin que otro movimiento se cuele en medio).
 */
function buscarActivoPorId(id, { bloquear = false } = {}) {
  return una(`SELECT ${COLUMNAS_PUBLICAS} FROM productos WHERE id = $1 AND activo${bloquear ? ' FOR UPDATE' : ''}`, [id]);
}

// Incluye los inactivos: su nombre sigue ocupando el índice único.
function listarNombres() {
  return todas('SELECT id, nombre FROM productos');
}

// Nace con stock 0: el stock inicial entra como movimiento de kardex (inventarioService).
async function crear({ nombre, unidad, familia, stock_inicial, stock_minimo }) {
  const { id } = await una(
    `INSERT INTO productos (nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo)
     VALUES ($1, $2, $3, $4, 0, $5)
     RETURNING id`,
    [nombre, unidad, familia, stock_inicial, stock_minimo]
  );
  return id;
}

// No toca stock_actual: solo inventarioService lo cambia, siempre junto a su movimiento.
async function actualizar(id, { nombre, unidad, familia, stock_inicial, stock_minimo }) {
  const { rowCount } = await consulta(
    `UPDATE productos
     SET nombre = $1, unidad = $2, familia = $3, stock_inicial = $4, stock_minimo = $5
     WHERE id = $6 AND activo`,
    [nombre, unidad, familia, stock_inicial, stock_minimo, id]
  );
  return rowCount;
}

// Escritura condicionada al saldo leído: si otro proceso lo cambió, no actualiza nada (0 filas).
async function actualizarStock(id, stockNuevo, stockLeido) {
  const { rowCount } = await consulta(
    'UPDATE productos SET stock_actual = $1 WHERE id = $2 AND activo AND stock_actual = $3',
    [stockNuevo, id, stockLeido]
  );
  return rowCount;
}

async function desactivar(id) {
  const { rowCount } = await consulta('UPDATE productos SET activo = FALSE WHERE id = $1 AND activo', [id]);
  return rowCount;
}

module.exports = { listarActivos, buscarActivoPorId, listarNombres, crear, actualizar, actualizarStock, desactivar };
