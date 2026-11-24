// El "día" de la cafetería es el de Santa Tecla, no el UTC en que PostgreSQL guarda las fechas (TIMESTAMPTZ).
// Sin esto, una producción a las 7 p. m. (01:00 UTC del día siguiente) caería en el historial
// de mañana (TC-18). El Salvador no cambia de horario, pero el cálculo sirve para cualquier zona.
const ZONA_HORARIA = process.env.ZONA_HORARIA || 'America/El_Salvador';
const MS_DIA = 24 * 60 * 60 * 1000;

const formatoDia = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_HORARIA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const formatoPartes = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONA_HORARIA,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

// 'YYYY-MM-DD' del día local en que cae el instante.
const diaLocal = (instante = new Date()) => formatoDia.format(instante);

// Minutos que la zona va detrás (o delante) de UTC en ese instante.
function desfaseMs(instanteMs) {
  const partes = Object.fromEntries(
    formatoPartes.formatToParts(new Date(instanteMs)).map(({ type, value }) => [type, Number(value)])
  );
  const comoUtc = Date.UTC(partes.year, partes.month - 1, partes.day, partes.hour, partes.minute, partes.second);
  return comoUtc - instanteMs;
}

// Límite de un rango para comparar contra columnas TIMESTAMPTZ: 'YYYY-MM-DD HH:MM:SS+00'. El +00
// explícito hace que PostgreSQL lo lea como UTC sea cual sea la zona de la sesión: en despliegue, un
// pooler (Neon, Supabase en modo transacción) puede no aplicar la zona UTC que fija la conexión.
const aTextoUtc = (ms) => `${new Date(ms).toISOString().slice(0, 19).replace('T', ' ')}+00`;

/** Intervalo [inicio, fin) en UTC que cubre el día local indicado ('YYYY-MM-DD'). */
function rangoUtcDelDia(dia) {
  const [anio, mes, numero] = dia.split('-').map(Number);
  const medianocheComoUtc = Date.UTC(anio, mes - 1, numero);
  const inicio = medianocheComoUtc - desfaseMs(medianocheComoUtc);
  return { inicio: aTextoUtc(inicio), fin: aTextoUtc(inicio + MS_DIA) };
}

// true si el texto es una fecha de calendario real (rechaza 2026-02-30).
function esDiaValido(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [anio, mes, dia] = texto.split('-').map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia;
}

/** Intervalo [inicio, fin) en UTC desde el comienzo del día "desde" hasta el final del día "hasta":
 *  inclusivo en ambos extremos (TC-21). */
function rangoUtcEntre(desde, hasta) {
  return { inicio: rangoUtcDelDia(desde).inicio, fin: rangoUtcDelDia(hasta).fin };
}

// Días de calendario entre dos fechas AAAA-MM-DD (0 si son el mismo día).
const diasEntre = (desde, hasta) => Math.round((Date.parse(hasta) - Date.parse(desde)) / (24 * 60 * 60 * 1000));

const formatoFechaHora = new Intl.DateTimeFormat('es-SV', {
  timeZone: ZONA_HORARIA,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// '2026-11-03 01:00:00' (UTC, como lo entrega la BD) → '02/11/2026, 19:00' en la hora de la cafetería.
const fechaHoraLocal = (textoUtc) => formatoFechaHora.format(new Date(`${String(textoUtc).replace(' ', 'T')}Z`));

// Primer día del mes local en curso ('AAAA-MM-01'): período por defecto del panel (RF-14).
const inicioDeMesLocal = (instante = new Date()) => `${diaLocal(instante).slice(0, 8)}01`;

// 'AAAA-MM-DD' → 'DD/MM/AAAA' para títulos de reportes.
const diaLegible = (dia) => dia.split('-').reverse().join('/');

// Suma días de calendario a 'AAAA-MM-DD' (aritmética en UTC: no la afecta ningún cambio de horario).
function sumarDias(dia, n) {
  const [anio, mes, numero] = dia.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, numero + n)).toISOString().slice(0, 10);
}

// '2026-11-03 01:00:00' (UTC de la BD) → día local en que ocurrió.
const diaLocalDeTexto = (textoUtc) => diaLocal(new Date(`${String(textoUtc).replace(' ', 'T')}Z`));

// '2026-11-03 01:00:00' (UTC de la BD) → hora local (0–23) en que ocurrió.
function horaLocalDeTexto(textoUtc) {
  const instante = new Date(`${String(textoUtc).replace(' ', 'T')}Z`);
  return Number(formatoPartes.formatToParts(instante).find((p) => p.type === 'hour').value);
}

// Hora local (0–23) del instante: el panel de "Hoy" marca la hora en curso.
const horaLocal = (instante = new Date()) => Number(formatoPartes.formatToParts(instante).find((p) => p.type === 'hour').value);

module.exports = {
  ZONA_HORARIA,
  diaLocal,
  inicioDeMesLocal,
  rangoUtcDelDia,
  rangoUtcEntre,
  diasEntre,
  esDiaValido,
  fechaHoraLocal,
  diaLegible,
  sumarDias,
  diaLocalDeTexto,
  horaLocalDeTexto,
  horaLocal,
};
