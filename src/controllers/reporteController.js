const reporteService = require('../services/reporteService');
const { enviarArchivo } = require('../utils/exportar/descarga');
const { baseDeReporte } = require('../utils/exportar/celdas');

// Sin formato (o json): el reporte en JSON. pdf / xlsx: descarga.
async function generar(req, res) {
  const { formato, ...filtro } = req.query;
  const reporte = await reporteService.generar(req.params.tipo, filtro, req.user);
  if (formato === 'json' || !formato) {
    res.json({ reporte });
    return;
  }
  await enviarArchivo(res, reporte, formato, baseDeReporte(reporte));
}

module.exports = { generar };
