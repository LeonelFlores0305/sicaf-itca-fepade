// Cómo se escribe cada valor de un reporte en texto (PDF) según el formato de su columna.
const { fechaHoraLocal } = require('../fechas');

const numero = new Intl.NumberFormat('es-SV', { maximumFractionDigits: 4 });
const porcentaje = new Intl.NumberFormat('es-SV', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

function textoDeCelda(valor, formato) {
  if (valor === null || valor === undefined || valor === '') return '—';
  switch (formato) {
    case 'cantidad':
    case 'entero':
      return numero.format(valor);
    case 'porcentaje':
      return `${porcentaje.format(valor)} %`;
    case 'fechaHora':
      return fechaHoraLocal(valor);
    default:
      return String(valor);
  }
}

const textoDeResumen = ({ valor, formato, unidad }) =>
  `${textoDeCelda(valor, formato ?? 'entero')}${unidad ? ` ${unidad}` : ''}`;

// Nombre de archivo seguro para Content-Disposition: sin tildes, espacios ni símbolos.
const nombreSeguro = (partes) =>
  partes
    .filter(Boolean)
    .join('-')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-');

// Base (sin extensión) del archivo de un reporte: sicaf-kardex-pollo-2026-10-01-2026-10-31.
const baseDeReporte = (reporte) =>
  nombreSeguro(['sicaf', reporte.tipo, reporte.producto?.nombre, reporte.desde, reporte.desde === reporte.hasta ? null : reporte.hasta]);

const nombreArchivo = (reporte, extension) => `${baseDeReporte(reporte)}.${extension}`;

module.exports = { textoDeCelda, textoDeResumen, nombreSeguro, baseDeReporte, nombreArchivo };
