const usuarioService = require('../services/usuarioService');

async function listar(req, res) {
  res.json({ usuarios: await usuarioService.listar() });
}

module.exports = { listar };
