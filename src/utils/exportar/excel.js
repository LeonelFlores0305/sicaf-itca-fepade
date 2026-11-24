// Exportación a Excel (RF-12) con exceljs, con el mismo estilo del PDF: logo de ITCA FEPADE, barra
// de acento, título grande, resumen en tarjeta, encabezado en banda gris y filas separadas por una
// línea suave. Las cifras van como números (sumables en Excel), no como texto.
// Se usa el libro en memoria (no el escritor por streaming) porque el streaming de exceljs no admite
// imágenes; los reportes son de un período acotado y caben sin problema.
const path = require('path');
const ExcelJS = require('exceljs');
const { fechaHoraLocal } = require('../fechas');
const { textoDeResumen } = require('./celdas');

const LOGO = path.join(__dirname, '..', '..', '..', 'public', 'img', 'logo-itca-fepade.png');
// Proporción real del PNG (541 × 187): el logo no se deforma.
const LOGO_ANCHO = 156;
const LOGO_ALTO = Math.round((LOGO_ANCHO * 187) / 541);

// Mismos colores que el PDF (pdf.js), en ARGB.
const COLOR = { tinta: 'FF131416', suave: 'FF565856', linea: 'FFE3E4E0', banda: 'FFF5F6F3', acento: 'FFD97A1E', blanco: 'FFFFFFFF' };
const FUENTE = 'Arial'; // El equivalente a Helvetica (la del PDF) presente en cualquier Excel.

const FORMATO_NUMERO = { cantidad: '#,##0.####', entero: '#,##0', porcentaje: '+0.##" %";-0.##" %";0" %"' };
const ANCHO = { texto: 20, fechaHora: 19, cantidad: 14, entero: 12, porcentaje: 14 };
const ANCHO_POR_CLAVE = { detalle: 38, motivo: 38, insumo: 20, receta: 26 };
const esNumero = (formato) => Boolean(FORMATO_NUMERO[formato]);

const relleno = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const fuente = (opciones = {}) => ({ name: FUENTE, size: 10, color: { argb: COLOR.tinta }, ...opciones });
const lineaInferior = { bottom: { style: 'thin', color: { argb: COLOR.linea } } };

// Excel limita el nombre de la hoja a 31 caracteres y prohíbe : \ / ? * [ ].
const nombreHoja = (titulo) => titulo.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31);

// Las fechas se escriben ya en la hora local de la cafetería: Excel no guarda zona horaria.
function valorDeCelda(valor, formato) {
  if (valor === null || valor === undefined) return null;
  if (formato === 'fechaHora') return fechaHoraLocal(valor);
  return valor;
}

// Pinta de un color las celdas 1..n de una fila (sin escribir valores: la fila sigue "vacía").
function pintarFila(fila, columnas, argb) {
  for (let i = 1; i <= columnas; i += 1) fila.getCell(i).fill = relleno(argb);
}

// Membrete: logo, barra naranja, título, período y quién lo generó. Las filas del logo y de la
// barra no llevan valores, así que la primera fila con contenido es siempre el título.
function escribirMembrete(hoja, reporte, logoId) {
  hoja.getRow(1).height = LOGO_ALTO * 0.75 + 10; // px → puntos, con aire debajo del logo.
  hoja.addImage(logoId, { tl: { col: 0.1, row: 0.15 }, ext: { width: LOGO_ANCHO, height: LOGO_ALTO }, editAs: 'oneCell' });

  const espacio = hoja.getRow(2);
  espacio.height = 8;
  const barra = hoja.getRow(3);
  barra.height = 4;
  barra.getCell(1).fill = relleno(COLOR.acento);

  const titulo = hoja.addRow([reporte.titulo]);
  titulo.height = 30;
  titulo.getCell(1).font = fuente({ bold: true, size: 18 });
  titulo.getCell(1).alignment = { vertical: 'middle' };

  // Una requisición no tiene período: su línea muestra solo el subtítulo (proveedor).
  const contexto = [reporte.periodo && `Período: ${reporte.periodo}`, reporte.subtitulo].filter(Boolean).join('   ·   ');
  if (contexto) hoja.addRow([contexto]).getCell(1).font = fuente({ size: 11, color: { argb: COLOR.suave } });

  const generado = `Generado ${fechaHoraLocal(reporte.generado_en)}${reporte.generado_por ? ` por ${reporte.generado_por}` : ''}`;
  hoja.addRow([`${generado}   ·   SICAF · Cafetería ITCA FEPADE, Santa Tecla`]).getCell(1).font = fuente({ size: 9, color: { argb: COLOR.suave } });
}

// Resumen (solo en la primera hoja): tarjeta de etiqueta / valor sobre la banda gris.
function escribirResumen(hoja, resumen) {
  if (resumen.length === 0) return;
  hoja.addRow([]).height = 8;
  resumen.forEach((r) => {
    const fila = hoja.addRow([r.etiqueta, textoDeResumen(r)]);
    fila.height = 20;
    const [etiqueta, valor] = [fila.getCell(1), fila.getCell(2)];
    etiqueta.font = fuente({ color: { argb: COLOR.suave } });
    valor.font = fuente({ bold: true, size: 11 });
    valor.alignment = { horizontal: 'right', vertical: 'middle' };
    etiqueta.alignment = { vertical: 'middle', indent: 1 };
    [etiqueta, valor].forEach((celda) => {
      celda.fill = relleno(COLOR.banda);
      celda.border = { bottom: { style: 'thin', color: { argb: COLOR.blanco } } };
    });
  });
}

function escribirEncabezado(hoja, columnas) {
  const fila = hoja.addRow(columnas.map((c) => c.titulo));
  fila.height = 24;
  columnas.forEach((c, i) => {
    const celda = fila.getCell(i + 1);
    celda.font = fuente({ bold: true, size: 9, color: { argb: COLOR.suave } });
    celda.fill = relleno(COLOR.banda);
    celda.border = { bottom: { style: 'medium', color: { argb: COLOR.acento } } };
    celda.alignment = { vertical: 'middle', horizontal: esNumero(c.formato) ? 'right' : 'left', indent: 1, wrapText: true };
  });
  return fila;
}

function escribirSeccion(libro, reporte, seccion, esPrimera, logoId) {
  const columnas = seccion.columnas;
  const hoja = libro.addWorksheet(nombreHoja(seccion.titulo), {
    properties: { tabColor: { argb: COLOR.acento }, defaultRowHeight: 18 },
    pageSetup: {
      paperSize: 1, // Carta, como el PDF.
      orientation: columnas.length >= 7 ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.7, header: 0.3, footer: 0.3 },
    },
    headerFooter: {
      oddFooter: '&L&"Arial"&8SICAF · Cafetería ITCA FEPADE&R&"Arial"&8Página &P de &N',
    },
  });
  hoja.columns = columnas.map((c) => ({ key: c.clave, width: ANCHO_POR_CLAVE[c.clave] ?? ANCHO[c.formato] ?? 16 }));

  escribirMembrete(hoja, reporte, logoId);
  if (esPrimera) escribirResumen(hoja, reporte.resumen);

  hoja.addRow([]).height = 14;
  const tituloSeccion = hoja.addRow([seccion.titulo]);
  tituloSeccion.height = 22;
  tituloSeccion.getCell(1).font = fuente({ bold: true, size: 12 });
  tituloSeccion.getCell(1).alignment = { vertical: 'bottom' };

  const encabezado = escribirEncabezado(hoja, columnas);
  hoja.views = [{ state: 'frozen', ySplit: encabezado.number, showGridLines: false, zoomScale: 100 }];
  hoja.pageSetup.printTitlesRow = `${encabezado.number}:${encabezado.number}`;

  if (seccion.filas.length === 0) {
    // TC-25: un período vacío se dice, no se deja en blanco.
    const vacia = hoja.addRow([seccion.vacio]);
    vacia.height = 26;
    vacia.getCell(1).font = fuente({ italic: true, color: { argb: COLOR.suave } });
    vacia.getCell(1).alignment = { vertical: 'middle', indent: 1 };
    return;
  }

  seccion.filas.forEach((fila) => {
    const filaHoja = hoja.addRow(columnas.map((c) => valorDeCelda(fila[c.clave], c.formato)));
    filaHoja.height = 20;
    columnas.forEach((c, i) => {
      const celda = filaHoja.getCell(i + 1);
      celda.font = fuente();
      celda.border = lineaInferior;
      celda.alignment = { vertical: 'middle', horizontal: esNumero(c.formato) ? 'right' : 'left', indent: 1 };
      // '#,##0.####' deja el separador decimal colgando en los enteros ("1,"): esos van sin decimales.
      if (esNumero(c.formato)) {
        celda.numFmt = c.formato === 'cantidad' && Number.isInteger(celda.value) ? FORMATO_NUMERO.entero : FORMATO_NUMERO[c.formato];
      }
    });
  });

  // Filtros en el encabezado: el reporte se puede ordenar y filtrar sin perder el formato.
  hoja.autoFilter = {
    from: { row: encabezado.number, column: 1 },
    to: { row: encabezado.number + seccion.filas.length, column: columnas.length },
  };
}

/** Escribe el reporte como .xlsx en el stream (la respuesta HTTP). Una hoja por sección. */
async function exportarExcel(reporte, stream) {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'SICAF';
  libro.company = 'ITCA FEPADE';
  libro.title = [reporte.titulo, reporte.periodo].filter(Boolean).join(' · ');
  libro.created = new Date();
  const logoId = libro.addImage({ filename: LOGO, extension: 'png' });
  reporte.secciones.forEach((seccion, i) => escribirSeccion(libro, reporte, seccion, i === 0, logoId));
  await libro.xlsx.write(stream);
}

module.exports = { exportarExcel };
