require('dotenv').config({ quiet: true });

// Las pruebas usan su propia BD de PostgreSQL (PGDATABASE_TEST, por defecto sicaf_test) y la
// vacían en cada reinicio. Nunca la de desarrollo: el nombre debe terminar en _test.
const BD_PRUEBA = process.env.PGDATABASE_TEST || 'sicaf_test';

function asegurarNombreDePrueba(nombre) {
  if (!/_test$/.test(nombre ?? '')) {
    throw new Error(`Las pruebas solo corren contra una BD cuyo nombre termine en _test (se recibió "${nombre}")`);
  }
}

// Debe llamarse antes de la primera consulta: el pool se crea con estas variables al primer uso.
function configurarEntornoPrueba() {
  asegurarNombreDePrueba(BD_PRUEBA);
  // Vacías y no borradas: connection.js vuelve a llamar a dotenv.config(), que rellena las variables
  // que no existen. Con delete, DATABASE_URL del .env (Supabase) volvería y las pruebas irían a producción.
  process.env.DATABASE_URL = '';
  process.env.PGSSL = '';
  process.env.PGSSL_REJECT_UNAUTHORIZED = '';
  process.env.PGSSL_CA = '';
  process.env.PGDATABASE = BD_PRUEBA;
  process.env.JWT_SECRET = 'secreto-de-pruebas-con-mas-de-32-caracteres';
  process.env.JWT_EXPIRES_IN = '30m';
  process.env.BCRYPT_ROUNDS = '4';
  return BD_PRUEBA;
}

// Hijas antes que padres; RESTART IDENTITY vuelve a empezar los ids en 1 como una BD nueva.
const TABLAS = [
  'requisicion_detalle',
  'requisiciones',
  'proveedores',
  'mermas',
  'produccion_detalle',
  'producciones',
  'receta_ingredientes',
  'recetas',
  'movimientos_inventario',
  'productos',
  'usuarios',
];

async function vaciarTablas() {
  const { consulta, una } = require('../../src/db/connection');
  asegurarNombreDePrueba((await una('SELECT current_database() AS nombre')).nombre);
  await consulta(`TRUNCATE ${TABLAS.join(', ')} RESTART IDENTITY CASCADE`);
}

async function reiniciarDatos() {
  const { ejecutarMigraciones } = require('../../src/db/migrate');
  const { ejecutarSeed } = require('../../src/db/seed');
  await ejecutarMigraciones();
  await vaciarTablas();
  await ejecutarSeed();
}

async function limpiarEntornoPrueba() {
  await require('../../src/db/connection').cerrar();
}

async function iniciarSesionComo(app, username) {
  const request = require('supertest');
  const { USUARIOS_SEED } = require('../../src/db/seed');
  const { password } = USUARIOS_SEED.find((u) => u.username === username);
  const agente = request.agent(app);
  await agente.post('/api/auth/login').send({ username, password }).expect(200);
  return agente;
}

// Para ayudas de petición que primero consultan la BD (async): ya no devuelven el objeto de supertest
// encadenable, sino la respuesta. Comprueba el estado y la devuelve, como haría .expect(estado).
function conEstado(respuesta, estado) {
  expect(respuesta.status).toBe(estado);
  return respuesta;
}

// SQLSTATE de PostgreSQL para probar las restricciones de la BD sin depender del idioma del mensaje.
const VIOLACION_UNICA = '23505';
const VIOLACION_CHECK = '23514';

module.exports = {
  BD_PRUEBA,
  VIOLACION_UNICA,
  VIOLACION_CHECK,
  asegurarNombreDePrueba,
  configurarEntornoPrueba,
  vaciarTablas,
  reiniciarDatos,
  limpiarEntornoPrueba,
  iniciarSesionComo,
  conEstado,
};
