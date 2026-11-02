const produccionService = require('../services/produccionService');

function registrar(req, res) {
  const resultado = produccionService.registrar(req.body, req.user.id);
  res.status(201).location(`/api/produccion/${resultado.produccion.id}`).json(resultado);
}

// La fecha ya viene validada por la ruta; sin ella el servicio usa hoy.
function listar(req, res) {
  res.json(produccionService.listarDelDia(req.query.fecha));
}

function obtener(req, res) {
  res.json({ produccion: produccionService.obtener(req.params.id) });
}

module.exports = { registrar, listar, obtener };
