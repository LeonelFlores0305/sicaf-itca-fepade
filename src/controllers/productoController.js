const productoService = require('../services/productoService');

async function listar(req, res) {
  const productos = await productoService.listar();
  res.json({ productos, total: productos.length });
}

async function obtener(req, res) {
  res.json({ producto: await productoService.obtener(req.params.id) });
}

async function crear(req, res) {
  const producto = await productoService.crear(req.body, req.user.id);
  res.status(201).location(`/api/productos/${producto.id}`).json({ producto });
}

async function actualizar(req, res) {
  res.json({ producto: await productoService.actualizar(req.params.id, req.body, req.user.id) });
}

async function eliminar(req, res) {
  await productoService.eliminar(req.params.id);
  res.status(204).end();
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
