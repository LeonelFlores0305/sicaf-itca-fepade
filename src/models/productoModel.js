const conexion = require('../db/connection');

const COLUMNAS_PUBLICAS = 'id, nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo, creado_en';

function listarActivos(db = conexion.db) {
  return db.prepare(`SELECT ${COLUMNAS_PUBLICAS} FROM productos WHERE activo = 1`).all();
}

function buscarActivoPorId(id, db = conexion.db) {
  return db.prepare(`SELECT ${COLUMNAS_PUBLICAS} FROM productos WHERE id = ? AND activo = 1`).get(id);
}

// Incluye los inactivos: su nombre sigue ocupando la restricción UNIQUE.
function listarNombres(db = conexion.db) {
  return db.prepare('SELECT id, nombre FROM productos').all();
}

// Nace con stock 0: el stock inicial entra como movimiento de kardex (inventarioService).
function crear({ nombre, unidad, familia, stock_inicial, stock_minimo }, db = conexion.db) {
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO productos (nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo)
       VALUES (?, ?, ?, ?, 0, ?)`
    )
    .run(nombre, unidad, familia, stock_inicial, stock_minimo);
  return Number(lastInsertRowid);
}

// No toca stock_actual: solo inventarioService lo cambia, siempre junto a su movimiento.
function actualizar(id, { nombre, unidad, familia, stock_inicial, stock_minimo }, db = conexion.db) {
  return db
    .prepare(
      `UPDATE productos
       SET nombre = ?, unidad = ?, familia = ?, stock_inicial = ?, stock_minimo = ?
       WHERE id = ? AND activo = 1`
    )
    .run(nombre, unidad, familia, stock_inicial, stock_minimo, id).changes;
}

// Escritura condicionada al saldo leído: si otro proceso lo cambió, no actualiza nada (changes = 0).
function actualizarStock(id, stockNuevo, stockLeido, db = conexion.db) {
  return db
    .prepare('UPDATE productos SET stock_actual = ? WHERE id = ? AND activo = 1 AND stock_actual = ?')
    .run(stockNuevo, id, stockLeido).changes;
}

function desactivar(id, db = conexion.db) {
  return db.prepare('UPDATE productos SET activo = 0 WHERE id = ? AND activo = 1').run(id).changes;
}

module.exports = { listarActivos, buscarActivoPorId, listarNombres, crear, actualizar, actualizarStock, desactivar };
