const inventarioService = require('../services/inventarioService');

async function listar(req, res) {
  const productos = await inventarioService.listarExistencias();
  res.json({ productos, total: productos.length, en_alerta: productos.filter((p) => p.en_alerta).length });
}

async function alertas(req, res) {
  const productos = await inventarioService.listarAlertas();
  res.json({ productos, total: productos.length });
}

async function registrarEntrada(req, res) {
  const resultado = await inventarioService.registrarEntrada(req.body, req.user.id);
  res.status(201).json(resultado);
}

async function registrarSalida(req, res) {
  const resultado = await inventarioService.registrarSalida(req.body, req.user.id);
  res.status(201).json(resultado);
}

async function kardex(req, res) {
  res.json(await inventarioService.kardex(req.params.id));
}

async function historial(req, res) {
  res.json(await inventarioService.historialMovimientos(req.query));
}

module.exports = { listar, alertas, registrarEntrada, registrarSalida, kardex, historial };
