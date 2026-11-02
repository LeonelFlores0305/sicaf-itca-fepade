// Exportación a CSV (RF-13, TC-29) sin dependencias: misma forma de documento que PDF y Excel.
// - BOM UTF-8: sin él, Excel abre "Lácteos" como "LÃ¡cteos".
// - Las cifras van crudas con punto decimal (sumables y legibles por otro sistema).
// - Fin de línea CRLF (RFC 4180) y comillas dobles escapadas.
const { fechaHoraLocal } = require('../fechas');

const BOM = '﻿';
const SEPARADOR = ',';

function celda(valor, formato) {
  if (valor === null || valor === undefined) return '';
  const texto = formato === 'fechaHora' ? fechaHoraLocal(valor) : String(valor);
  // Una celda que empieza con = + - @ se ejecutaría como fórmula al abrirla en Excel.
  const seguro = typeof valor === 'string' && /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
  return /[",\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

const fila = (valores) => `${valores.join(SEPARADOR)}\r\n`;

/** Escribe cada sección como una tabla (encabezado + filas). Resuelve al terminar el envío. */
function exportarCsv(documento, stream) {
  return new Promise((resolve, reject) => {
    stream.on('error', reject);
    stream.write(BOM);
    documento.secciones.forEach((seccion, i) => {
      if (i > 0) stream.write('\r\n');
      stream.write(fila(seccion.columnas.map((c) => celda(c.titulo, 'texto'))));
      seccion.filas.forEach((datos) => stream.write(fila(seccion.columnas.map((c) => celda(datos[c.clave], c.formato)))));
    });
    stream.end(resolve);
  });
}

module.exports = { exportarCsv, celda };
