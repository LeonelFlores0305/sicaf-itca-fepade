const mermaService = require('../services/mermaService');

async function registrar(req, res) {
  res.status(201).json(await mermaService.registrar(req.body, req.user.id));
}

async function historial(req, res) {
  res.json(await mermaService.historial(req.query));
}

module.exports = { registrar, historial };
