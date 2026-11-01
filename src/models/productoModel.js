const conexion = require('../db/connection');

const COLUMNAS_PUBLICAS = 'id, nombre, unidad, familia, stock_actual, stock_minimo, creado_en';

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

function crear({ nombre, unidad, familia, stock_inicial, stock_minimo }, db = conexion.db) {
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO productos (nombre, unidad, familia, stock_actual, stock_minimo)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(nombre, unidad, familia, stock_inicial, stock_minimo);
  return Number(lastInsertRowid);
}

function actualizar(id, { nombre, unidad, familia, stock_minimo }, db = conexion.db) {
  return db
    .prepare(
      `UPDATE productos SET nombre = ?, unidad = ?, familia = ?, stock_minimo = ?
       WHERE id = ? AND activo = 1`
    )
    .run(nombre, unidad, familia, stock_minimo, id).changes;
}

function desactivar(id, db = conexion.db) {
  return db.prepare('UPDATE productos SET activo = 0 WHERE id = ? AND activo = 1').run(id).changes;
}

module.exports = { listarActivos, buscarActivoPorId, listarNombres, crear, actualizar, desactivar };
