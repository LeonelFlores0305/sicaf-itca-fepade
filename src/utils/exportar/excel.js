// Exportación a Excel (RF-12) con el escritor por streaming de exceljs: cada fila se confirma y
// se envía al cliente al escribirla. Las cifras van como números (sumables en Excel), no como texto.
const ExcelJS = require('exceljs');
const { fechaHoraLocal } = require('../fechas');
const { textoDeResumen } = require('./celdas');

const FORMATO_NUMERO = { cantidad: '#,##0.####', entero: '#,##0', porcentaje: '+0.##" %";-0.##" %";0" %"' };
const ANCHO = { texto: 18, fechaHora: 18, cantidad: 13, entero: 11, porcentaje: 13 };
const ANCHO_POR_CLAVE = { detalle: 36, motivo: 36, insumo: 18, receta: 24 };
const RELLENO_ENCABEZADO = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F6F3' } };

// Excel limita el nombre de la hoja a 31 caracteres y prohíbe : \ / ? * [ ].
const nombreHoja = (titulo) => titulo.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31);

// Las fechas se escriben ya en la hora local de la cafetería: Excel no guarda zona horaria.
function valorDeCelda(valor, formato) {
  if (valor === null || valor === undefined) return null;
  if (formato === 'fechaHora') return fechaHoraLocal(valor);
  return valor;
}

function escribirSeccion(libro, reporte, seccion, esPrimera) {
  const hoja = libro.addWorksheet(nombreHoja(seccion.titulo));
  hoja.columns = seccion.columnas.map((c) => ({ key: c.clave, width: ANCHO_POR_CLAVE[c.clave] ?? ANCHO[c.formato] ?? 14 }));

  hoja.addRow([reporte.titulo]).font = { bold: true, size: 14 };
  // Una requisición no tiene período: su línea muestra solo el subtítulo (proveedor).
  const contexto = [reporte.periodo && `Período: ${reporte.periodo}`, reporte.subtitulo].filter(Boolean).join(' · ');
  if (contexto) hoja.addRow([contexto]);
  hoja.addRow([`Generado ${fechaHoraLocal(reporte.generado_en)}${reporte.generado_por ? ` por ${reporte.generado_por}` : ''}`]);
  if (esPrimera) reporte.resumen.forEach((r) => hoja.addRow([r.etiqueta, textoDeResumen(r)]));
  hoja.addRow([]);

  const encabezado = hoja.addRow(seccion.columnas.map((c) => c.titulo));
  encabezado.font = { bold: true };
  encabezado.eachCell((celda) => {
    celda.fill = RELLENO_ENCABEZADO;
  });
  hoja.views = [{ state: 'frozen', ySplit: encabezado.number }];

  if (seccion.filas.length === 0) {
    hoja.addRow([seccion.vacio]).commit(); // TC-25
  }
  seccion.filas.forEach((fila) => {
    const filaHoja = hoja.addRow(seccion.columnas.map((c) => valorDeCelda(fila[c.clave], c.formato)));
    seccion.columnas.forEach((c, i) => {
      if (FORMATO_NUMERO[c.formato]) filaHoja.getCell(i + 1).numFmt = FORMATO_NUMERO[c.formato];
    });
    filaHoja.commit();
  });
  hoja.commit();
}

/** Escribe el reporte como .xlsx en el stream (la respuesta HTTP). Una hoja por sección. */
async function exportarExcel(reporte, stream) {
  const libro = new ExcelJS.stream.xlsx.WorkbookWriter({ stream, useStyles: true, useSharedStrings: false });
  libro.creator = 'SICAF';
  libro.title = [reporte.titulo, reporte.periodo].filter(Boolean).join(' · ');
  reporte.secciones.forEach((seccion, i) => escribirSeccion(libro, reporte, seccion, i === 0));
  await libro.commit();
}

module.exports = { exportarExcel };
