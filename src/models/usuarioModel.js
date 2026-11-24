const { una, todas } = require('../db/connection');

function buscarPorUsername(username) {
  return una('SELECT id, username, password_hash, rol, activo FROM usuarios WHERE username = $1', [username]);
}

function buscarPorId(id) {
  return una('SELECT id, username, password_hash, rol, activo FROM usuarios WHERE id = $1', [id]);
}

function listar() {
  return todas('SELECT id, username, rol, activo, creado_en FROM usuarios ORDER BY username');
}

module.exports = { buscarPorUsername, buscarPorId, listar };
