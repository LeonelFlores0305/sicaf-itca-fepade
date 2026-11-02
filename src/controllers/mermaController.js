const mermaService = require('../services/mermaService');

function registrar(req, res) {
  res.status(201).json(mermaService.registrar(req.body, req.user.id));
}

function historial(req, res) {
  res.json(mermaService.historial(req.query));
}

module.exports = { registrar, historial };
