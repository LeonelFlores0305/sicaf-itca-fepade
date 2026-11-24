const compraService = require('../services/compraService');
const { enviarArchivo } = require('../utils/exportar/descarga');
const { nombreSeguro } = require('../utils/exportar/celdas');

async function listarProveedores(req, res) {
  const proveedores = await compraService.listarProveedores();
  res.json({ proveedores, total: proveedores.length });
}

async function crearProveedor(req, res) {
  res.status(201).json({ proveedor: await compraService.crearProveedor(req.body) });
}

async function listarFamilias(req, res) {
  res.json(await compraService.listarFamilias());
}

async function listarRequisiciones(req, res) {
  res.json(await compraService.listarRequisiciones());
}

async function crearRequisicion(req, res) {
  const requisicion = await compraService.crearRequisicion(req.body, req.user.id);
  res.status(201).location(`/api/compras/requisiciones/${requisicion.id}`).json({ requisicion });
}

async function obtenerRequisicion(req, res) {
  res.json({ requisicion: await compraService.obtenerRequisicion(req.params.id) });
}

// TC-29: CSV o Excel con proveedor y nº de orden. El documento se arma antes de enviar
// encabezados: una requisición inexistente sigue respondiendo 404 en JSON.
async function exportarRequisicion(req, res) {
  const documento = await compraService.paraExportar(req.params.id, req.user);
  await enviarArchivo(res, documento, req.query.formato, nombreSeguro(['sicaf', documento.numero_orden]));
}

module.exports = {
  listarProveedores,
  crearProveedor,
  listarFamilias,
  listarRequisiciones,
  crearRequisicion,
  obtenerRequisicion,
  exportarRequisicion,
};
