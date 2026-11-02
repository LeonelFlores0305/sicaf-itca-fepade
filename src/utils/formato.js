// Utilidades de formato compartidas por las rutas (validación) y los servicios.
const LOCALE = 'es';

// 4 decimales (Reglas de cálculo). El "+ 0" convierte -0 en 0.
const redondear = (valor) => Math.round(valor * 10000) / 10000 + 0;

const textoLimpio = (valor) => valor.normalize('NFC').trim().replace(/\s+/g, ' ');

// COLLATE NOCASE solo cubre ASCII: las comparaciones con ñ y tildes se hacen con esto.
const normalizarNombre = (nombre) => nombre.normalize('NFC').toLocaleLowerCase(LOCALE);

const compararNombres = (a, b) => a.localeCompare(b, LOCALE);

module.exports = { LOCALE, redondear, textoLimpio, normalizarNombre, compararNombres };
