const usuarioService = require('../services/usuarioService');

function listar(req, res) {
  res.json({ usuarios: usuarioService.listar() });
}

module.exports = { listar };
