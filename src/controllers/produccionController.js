const produccionService = require('../services/produccionService');

async function registrar(req, res) {
  const resultado = await produccionService.registrar(req.body, req.user.id);
  res.status(201).location(`/api/produccion/${resultado.produccion.id}`).json(resultado);
}

// La fecha ya viene validada por la ruta; sin ella el servicio usa hoy.
async function listar(req, res) {
  res.json(await produccionService.listarDelDia(req.query.fecha));
}

async function obtener(req, res) {
  res.json({ produccion: await produccionService.obtener(req.params.id) });
}

module.exports = { registrar, listar, obtener };
