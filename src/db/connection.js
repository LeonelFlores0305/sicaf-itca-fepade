require('dotenv').config({ quiet: true });
const { AsyncLocalStorage } = require('async_hooks');
const { Pool, types } = require('pg');

// ---- Conversión de tipos de PostgreSQL a JavaScript ----
// BIGINT (ids, COUNT(*), SUM de enteros): pg los entrega como texto para no perder precisión.
// Aquí nunca pasan de 2^53, así que se convierten a número (COUNT(*) === 1 debe seguir funcionando).
types.setTypeParser(types.builtins.INT8, Number);
// NUMERIC: solo aparece en cálculos intermedios (ROUND(x::numeric, 4)); se usa como número.
types.setTypeParser(types.builtins.NUMERIC, Number);
// TIMESTAMPTZ → 'AAAA-MM-DD HH:MM:SS' en UTC: el mismo texto que guardaba SQLite con
// CURRENT_TIMESTAMP. Así la API, utils/fechas.js, los exportadores y public/app.js no cambian.
// Se normaliza a UTC aunque la sesión tuviera otra zona horaria.
function textoUtcDeTimestamptz(valor) {
  const iso = valor.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
  const instante = new Date(iso);
  return Number.isNaN(instante.getTime()) ? valor : instante.toISOString().slice(0, 19).replace('T', ' ');
}
types.setTypeParser(types.builtins.TIMESTAMPTZ, textoUtcDeTimestamptz);

// ---- Configuración ----
// DATABASE_URL tiene prioridad (despliegue: Supabase/Neon). Si no, PGHOST, PGPORT, PGDATABASE,
// PGUSER y PGPASSWORD. SSL: apagado en localhost salvo PGSSL=true o sslmode en la URL.
function configuracionPool(entorno = process.env) {
  const conexion = entorno.DATABASE_URL
    ? { connectionString: entorno.DATABASE_URL }
    : {
        host: entorno.PGHOST || 'localhost',
        port: Number(entorno.PGPORT) || 5432,
        database: entorno.PGDATABASE,
        user: entorno.PGUSER || 'postgres',
        password: entorno.PGPASSWORD,
      };

  const configuracion = {
    ...conexion,
    // Toda la BD trabaja en UTC; el "día" de la cafetería (ZONA_HORARIA) se calcula en utils/fechas.js.
    options: '-c timezone=UTC',
    max: Number(entorno.PG_POOL_MAX) || 10,
  };

  const sslEnUrl = /[?&]sslmode=/.test(entorno.DATABASE_URL ?? '');
  if (entorno.PGSSL === 'true') {
    configuracion.ssl = { rejectUnauthorized: entorno.PGSSL_REJECT_UNAUTHORIZED !== 'false' };
  } else if (!sslEnUrl) {
    configuracion.ssl = false;
  }
  return configuracion;
}

// ---- Pool y consultas ----
// Dentro de enTransaccion (db/transaccion.js) el cliente de la transacción se guarda aquí: los
// modelos lo usan sin recibirlo como parámetro, igual que antes usaban la única conexión de SQLite.
const contextoTransaccion = new AsyncLocalStorage();

let pool;

// Se crea al primer uso: importar este módulo no abre conexiones (las pruebas eligen la BD antes).
function obtenerPool() {
  if (!pool) {
    pool = new Pool(configuracionPool());
    // Un cliente inactivo que pierde la conexión no debe tumbar el proceso.
    pool.on('error', (error) => console.error('Error en una conexión inactiva de PostgreSQL:', error.message));
  }
  return pool;
}

const ejecutor = () => contextoTransaccion.getStore()?.cliente ?? obtenerPool();

/** Ejecuta SQL con parámetros $1, $2… Devuelve el resultado completo de pg (rows, rowCount). */
const consulta = (sql, parametros = []) => ejecutor().query(sql, parametros);

/** Primera fila o undefined. */
const una = async (sql, parametros) => (await consulta(sql, parametros)).rows[0];

/** Todas las filas. */
const todas = async (sql, parametros) => (await consulta(sql, parametros)).rows;

const enTransaccionActiva = () => Boolean(contextoTransaccion.getStore());

// SQLSTATE 23505 unique_violation (antes SQLITE_CONSTRAINT_UNIQUE): un nombre repetido que se coló
// entre la validación del servicio y el INSERT. Los servicios lo traducen a ConflictError (409).
const esViolacionUnica = (error) => error?.code === '23505';

async function cerrar() {
  if (!pool) return;
  const actual = pool;
  pool = undefined;
  await actual.end();
}

module.exports = {
  configuracionPool,
  textoUtcDeTimestamptz,
  obtenerPool,
  contextoTransaccion,
  consulta,
  una,
  todas,
  enTransaccionActiva,
  esViolacionUnica,
  cerrar,
};
