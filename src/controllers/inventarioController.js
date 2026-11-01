const inventarioService = require('../services/inventarioService');

function listar(req, res) {
  const productos = inventarioService.listarExistencias();
  res.json({ productos, total: productos.length, en_alerta: productos.filter((p) => p.en_alerta).length });
}

function alertas(req, res) {
  const productos = inventarioService.listarAlertas();
  res.json({ productos, total: productos.length });
}

function registrarEntrada(req, res) {
  const resultado = inventarioService.registrarEntrada(req.body, req.user.id);
  res.status(201).json(resultado);
}

function registrarSalida(req, res) {
  const resultado = inventarioService.registrarSalida(req.body, req.user.id);
  res.status(201).json(resultado);
}

function kardex(req, res) {
  res.json(inventarioService.kardex(req.params.id));
}

module.exports = { listar, alertas, registrarEntrada, registrarSalida, kardex };
