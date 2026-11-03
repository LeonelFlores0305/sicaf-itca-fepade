const productoService = require('../services/productoService');

function listar(req, res) {
  const productos = productoService.listar();
  res.json({ productos, total: productos.length });
}

function obtener(req, res) {
  res.json({ producto: productoService.obtener(req.params.id) });
}

function crear(req, res) {
  const producto = productoService.crear(req.body, req.user.id);
  res.status(201).location(`/api/productos/${producto.id}`).json({ producto });
}

function actualizar(req, res) {
  res.json({ producto: productoService.actualizar(req.params.id, req.body, req.user.id) });
}

function eliminar(req, res) {
  productoService.eliminar(req.params.id);
  res.status(204).end();
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
