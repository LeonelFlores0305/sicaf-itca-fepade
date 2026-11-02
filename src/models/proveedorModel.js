const conexion = require('../db/connection');

const COLUMNAS = 'id, nombre, creado_en';

function listarActivos(db = conexion.db) {
  return db.prepare(`SELECT ${COLUMNAS} FROM proveedores WHERE activo = 1 ORDER BY nombre`).all();
}

function buscarActivoPorId(id, db = conexion.db) {
  return db.prepare(`SELECT ${COLUMNAS} FROM proveedores WHERE id = ? AND activo = 1`).get(id);
}

// Incluye los inactivos: su nombre sigue ocupando la restricción UNIQUE.
function listarNombres(db = conexion.db) {
  return db.prepare('SELECT id, nombre FROM proveedores').all();
}

function crear({ nombre }, db = conexion.db) {
  const { lastInsertRowid } = db.prepare('INSERT INTO proveedores (nombre) VALUES (?)').run(nombre);
  return Number(lastInsertRowid);
}

module.exports = { listarActivos, buscarActivoPorId, listarNombres, crear };
