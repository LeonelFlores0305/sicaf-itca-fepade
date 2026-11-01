const usuarioModel = require('../models/usuarioModel');

function listar() {
  return usuarioModel.listar();
}

module.exports = { listar };
