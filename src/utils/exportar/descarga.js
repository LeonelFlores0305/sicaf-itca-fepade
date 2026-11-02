// Envío de un documento (reporte o requisición) como archivo descargable. Lo comparten los
// controladores de reportes (PDF/Excel) y de compras (CSV/Excel) para que los encabezados de
// descarga (Content-Type, Content-Disposition) sean siempre los mismos (RF-12).
const { exportarCsv } = require('./csv');
const { exportarExcel } = require('./excel');
const { exportarPdf } = require('./pdf');

const SALIDAS = {
  pdf: { tipo: 'application/pdf', extension: 'pdf', exportar: exportarPdf },
  xlsx: { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx', exportar: exportarExcel },
  csv: { tipo: 'text/csv; charset=utf-8', extension: 'csv', exportar: exportarCsv },
};

// El documento se arma (y valida) antes de llamar aquí: si falla, la respuesta sigue siendo un
// JSON de error. Ya en el stream, un fallo corta la conexión y el cliente ve la descarga incompleta.
async function enviarArchivo(res, documento, formato, nombreBase) {
  const salida = SALIDAS[formato];
  res.set({
    'Content-Type': salida.tipo,
    'Content-Disposition': `attachment; filename="${nombreBase}.${salida.extension}"`,
    'Cache-Control': 'no-store',
  });
  try {
    await salida.exportar(documento, res);
  } catch (error) {
    console.error(error);
    res.destroy(error);
  }
}

module.exports = { enviarArchivo, FORMATOS_DESCARGA: Object.keys(SALIDAS) };
