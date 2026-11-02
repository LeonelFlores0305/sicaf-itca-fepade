// Exportación a PDF (RF-12) con pdfkit, escrita directo a la respuesta (streaming): el documento
// sale por partes mientras se dibuja, sin armarlo entero en memoria.
const path = require('path');
const PDFDocument = require('pdfkit');
const { fechaHoraLocal } = require('../fechas');
const { textoDeCelda, textoDeResumen } = require('./celdas');

const LOGO = path.join(__dirname, '..', '..', '..', 'public', 'img', 'logo-itca-fepade.png');
const COLOR = { tinta: '#131416', suave: '#565856', linea: '#e3e4e0', banda: '#f5f6f3', acento: '#d97a1e' };
const MARGEN = 40;
const ALTO_FILA = 20;
const ALTO_ENCABEZADO = 22;

// Peso relativo del ancho de cada formato: el texto libre necesita más que una cifra.
const PESO = { texto: 2, fechaHora: 1.6, cantidad: 1, entero: 0.9, porcentaje: 1 };
const PESO_POR_CLAVE = { detalle: 3, motivo: 3, insumo: 1.6, receta: 2 };
const esNumero = (formato) => ['cantidad', 'entero', 'porcentaje'].includes(formato);

function anchos(columnas, anchoUtil) {
  const pesos = columnas.map((c) => PESO_POR_CLAVE[c.clave] ?? PESO[c.formato] ?? 1);
  const suma = pesos.reduce((a, b) => a + b, 0);
  return pesos.map((p) => (p / suma) * anchoUtil);
}

function dibujarEncabezadoTabla(doc, columnas, medidas, y) {
  doc.rect(MARGEN, y, doc.page.width - MARGEN * 2, ALTO_ENCABEZADO).fill(COLOR.banda);
  doc.font('Helvetica-Bold').fontSize(8).fillColor(COLOR.suave);
  let x = MARGEN;
  columnas.forEach((c, i) => {
    doc.text(c.titulo, x + 6, y + 7, { width: medidas[i] - 12, align: esNumero(c.formato) ? 'right' : 'left', lineBreak: false, ellipsis: true });
    x += medidas[i];
  });
  return y + ALTO_ENCABEZADO;
}

function dibujarSeccion(doc, seccion) {
  const anchoUtil = doc.page.width - MARGEN * 2;
  const limite = doc.page.height - MARGEN - 24;
  const medidas = anchos(seccion.columnas, anchoUtil);

  if (doc.y + 60 > limite) doc.addPage();
  doc.font('Helvetica-Bold').fontSize(12).fillColor(COLOR.tinta).text(seccion.titulo, MARGEN, doc.y);
  let y = dibujarEncabezadoTabla(doc, seccion.columnas, medidas, doc.y + 6);

  if (seccion.filas.length === 0) {
    // TC-25: un período vacío se dice, no se deja en blanco.
    doc.font('Helvetica').fontSize(10).fillColor(COLOR.suave).text(seccion.vacio, MARGEN + 6, y + 8);
    doc.y = y + 32;
    return;
  }

  seccion.filas.forEach((fila) => {
    if (y + ALTO_FILA > limite) {
      doc.addPage();
      y = dibujarEncabezadoTabla(doc, seccion.columnas, medidas, MARGEN);
    }
    doc.font('Helvetica').fontSize(9).fillColor(COLOR.tinta);
    let x = MARGEN;
    seccion.columnas.forEach((c, i) => {
      doc.text(textoDeCelda(fila[c.clave], c.formato), x + 6, y + 6, {
        width: medidas[i] - 12,
        align: esNumero(c.formato) ? 'right' : 'left',
        lineBreak: false,
        ellipsis: true,
      });
      x += medidas[i];
    });
    doc.moveTo(MARGEN, y + ALTO_FILA).lineTo(MARGEN + anchoUtil, y + ALTO_FILA).lineWidth(0.5).strokeColor(COLOR.linea).stroke();
    y += ALTO_FILA;
  });
  doc.y = y + 20;
}

function dibujarPortada(doc, reporte) {
  doc.image(LOGO, MARGEN, MARGEN, { width: 110 });
  doc.font('Helvetica').fontSize(9).fillColor(COLOR.suave)
    .text('SICAF · Cafetería ITCA FEPADE, Santa Tecla', MARGEN, MARGEN + 8, { align: 'right' })
    .text(`Generado ${fechaHoraLocal(reporte.generado_en)}${reporte.generado_por ? ` por ${reporte.generado_por}` : ''}`, { align: 'right' });

  doc.rect(MARGEN, MARGEN + 52, 32, 3).fill(COLOR.acento);
  doc.font('Helvetica-Bold').fontSize(18).fillColor(COLOR.tinta).text(reporte.titulo, MARGEN, MARGEN + 64);
  doc.font('Helvetica').fontSize(10).fillColor(COLOR.suave)
    .text([`Período: ${reporte.periodo}`, reporte.subtitulo].filter(Boolean).join('   ·   '));

  doc.moveDown(0.8);
  doc.font('Helvetica').fontSize(10).fillColor(COLOR.tinta)
    .text(reporte.resumen.map((r) => `${r.etiqueta}: ${textoDeResumen(r)}`).join('     '));
  doc.moveDown(1.2);
}

function numerarPaginas(doc) {
  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i += 1) {
    doc.switchToPage(i);
    // El pie va dentro del margen inferior: si el margen sigue activo, pdfkit lo toma como texto
    // que no cabe y agrega una página en blanco por cada pie (3 páginas reales salían como 6).
    const margenInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(8).fillColor(COLOR.suave)
      .text(`Página ${i + 1} de ${count}`, MARGEN, doc.page.height - MARGEN, { align: 'right', width: doc.page.width - MARGEN * 2, lineBreak: false });
    doc.page.margins.bottom = margenInferior;
  }
}

/** Escribe el reporte como PDF en el stream (la respuesta HTTP). Resuelve cuando termina de enviarse. */
function exportarPdf(reporte, stream) {
  // Tablas de muchas columnas (kardex, mermas) caben mejor en horizontal.
  const ancho = reporte.secciones.some((s) => s.columnas.length >= 7);
  const doc = new PDFDocument({
    size: 'LETTER',
    layout: ancho ? 'landscape' : 'portrait',
    margin: MARGEN,
    bufferPages: true,
    info: { Title: `${reporte.titulo} · ${reporte.periodo}`, Author: 'SICAF', Subject: 'Cafetería ITCA FEPADE' },
  });

  const terminado = new Promise((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);
  });
  doc.pipe(stream);

  dibujarPortada(doc, reporte);
  reporte.secciones.forEach((seccion) => dibujarSeccion(doc, seccion));
  numerarPaginas(doc);
  doc.end();
  return terminado;
}

module.exports = { exportarPdf };
