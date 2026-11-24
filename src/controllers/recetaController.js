const recetaService = require('../services/recetaService');

async function listar(req, res) {
  const recetas = await recetaService.listar();
  res.json({ recetas, total: recetas.length });
}

async function obtener(req, res) {
  res.json({ receta: await recetaService.obtener(req.params.id) });
}

async function crear(req, res) {
  const receta = await recetaService.crear(req.body);
  res.status(201).location(`/api/recetas/${receta.id}`).json({ receta });
}

async function actualizar(req, res) {
  res.json({ receta: await recetaService.actualizar(req.params.id, req.body) });
}

async function eliminar(req, res) {
  await recetaService.eliminar(req.params.id);
  res.status(204).end();
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
