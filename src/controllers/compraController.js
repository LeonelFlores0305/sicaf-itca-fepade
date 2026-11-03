const compraService = require('../services/compraService');
const { enviarArchivo } = require('../utils/exportar/descarga');
const { nombreSeguro } = require('../utils/exportar/celdas');

function listarProveedores(req, res) {
  const proveedores = compraService.listarProveedores();
  res.json({ proveedores, total: proveedores.length });
}

function crearProveedor(req, res) {
  res.status(201).json({ proveedor: compraService.crearProveedor(req.body) });
}

function listarFamilias(req, res) {
  res.json(compraService.listarFamilias());
}

function listarRequisiciones(req, res) {
  res.json(compraService.listarRequisiciones());
}

function crearRequisicion(req, res) {
  const requisicion = compraService.crearRequisicion(req.body, req.user.id);
  res.status(201).location(`/api/compras/requisiciones/${requisicion.id}`).json({ requisicion });
}

function obtenerRequisicion(req, res) {
  res.json({ requisicion: compraService.obtenerRequisicion(req.params.id) });
}

// TC-29: CSV o Excel con proveedor y nº de orden. El documento se arma antes de enviar
// encabezados: una requisición inexistente sigue respondiendo 404 en JSON.
async function exportarRequisicion(req, res) {
  const documento = compraService.paraExportar(req.params.id, req.user);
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
