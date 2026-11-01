const conexion = require('../db/connection');

function buscarPorUsername(username, db = conexion.db) {
  return db
    .prepare('SELECT id, username, password_hash, rol, activo FROM usuarios WHERE username = ?')
    .get(username);
}

function buscarPorId(id, db = conexion.db) {
  return db
    .prepare('SELECT id, username, password_hash, rol, activo FROM usuarios WHERE id = ?')
    .get(id);
}

function listar(db = conexion.db) {
  return db
    .prepare('SELECT id, username, rol, activo, creado_en FROM usuarios ORDER BY username')
    .all();
}

module.exports = { buscarPorUsername, buscarPorId, listar };
