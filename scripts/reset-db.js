// Reinicia la BD de PostgreSQL configurada en .env: borra las tablas de SICAF, aplica las
// migraciones y carga el seed. Pierde TODOS los datos: es una herramienta de desarrollo y pruebas.
const { configuracionPool, consulta, cerrar } = require('../src/db/connection');
const { ejecutarMigraciones } = require('../src/db/migrate');
const { ejecutarSeed } = require('../src/db/seed');

// Hijas antes que padres (con CASCADE el orden no es obligatorio, pero así se lee la dependencia).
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
  'schema_migrations',
];

async function borrarTablas() {
  await consulta(`DROP TABLE IF EXISTS ${TABLAS.join(', ')} CASCADE`);
}

function nombreBd() {
  const { database, connectionString } = configuracionPool();
  return database ?? new URL(connectionString).pathname.slice(1);
}

function servidor() {
  const { host, connectionString } = configuracionPool();
  return host ?? new URL(connectionString).hostname;
}

const esLocal = (nombre) => ['localhost', '127.0.0.1', '::1'].includes(nombre);

async function reiniciarBaseDatos({ confirmado = process.argv.includes('--confirmar') } = {}) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('reset-db no se ejecuta con NODE_ENV=production: borraría los datos reales');
  }
  // Una base remota (Supabase) solo se borra a propósito, y siempre con respaldo previo.
  if (!esLocal(servidor())) {
    if (!confirmado) {
      throw new Error(
        `La BD está en ${servidor()} (remota): el reset borraría TODOS sus datos.\n` +
          'Si es lo que quieres, ejecuta: npm run db:reset -- --confirmar  (antes hace un respaldo).',
      );
    }
    require('./respaldo-db').respaldar();
  }
  await borrarTablas();
  const migraciones = await ejecutarMigraciones();
  const { usuarios, productos, recetas, proveedores } = await ejecutarSeed();
  console.log(`BD reiniciada: ${nombreBd()}`);
  console.log(`Migraciones aplicadas: ${migraciones.join(', ')}`);
  console.log(`Seed aplicado: ${usuarios} usuarios, ${productos} productos, ${recetas} recetas y ${proveedores} proveedores`);
}

module.exports = { reiniciarBaseDatos, TABLAS };

if (require.main === module) {
  reiniciarBaseDatos()
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(cerrar);
}
