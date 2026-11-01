const recetaService = require('../services/recetaService');

function listar(req, res) {
  const recetas = recetaService.listar();
  res.json({ recetas, total: recetas.length });
}

function obtener(req, res) {
  res.json({ receta: recetaService.obtener(req.params.id) });
}

function crear(req, res) {
  const receta = recetaService.crear(req.body);
  res.status(201).location(`/api/recetas/${receta.id}`).json({ receta });
}

function actualizar(req, res) {
  res.json({ receta: recetaService.actualizar(req.params.id, req.body) });
}

function eliminar(req, res) {
  recetaService.eliminar(req.params.id);
  res.status(204).end();
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
