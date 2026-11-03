const fs = require('fs');
const { abrirConexion, resolverRutaBd } = require('../src/db/connection');
const { ejecutarMigraciones } = require('../src/db/migrate');
const { ejecutarSeed } = require('../src/db/seed');

function borrarBaseDatos(rutaBd) {
  // WAL mantiene dos archivos auxiliares junto a la BD.
  for (const archivo of [rutaBd, `${rutaBd}-wal`, `${rutaBd}-shm`]) {
    try {
      fs.rmSync(archivo, { force: true });
    } catch (error) {
      if (error.code === 'EBUSY' || error.code === 'EPERM') {
        throw new Error(`No se pudo borrar ${archivo}: ciérralo en otros programas (p. ej. DB Browser for SQLite)`);
      }
      throw error;
    }
  }
}

function reiniciarBaseDatos() {
  const rutaBd = resolverRutaBd();
  if (rutaBd !== ':memory:') borrarBaseDatos(rutaBd);

  const db = abrirConexion(rutaBd);
  try {
    const migraciones = ejecutarMigraciones(db);
    const { usuarios, productos, recetas, proveedores } = ejecutarSeed(db);
    console.log(`BD reiniciada: ${rutaBd}`);
    console.log(`Migraciones aplicadas: ${migraciones.join(', ')}`);
    console.log(`Seed aplicado: ${usuarios} usuarios, ${productos} productos, ${recetas} recetas y ${proveedores} proveedores`);
  } finally {
    db.close();
  }
}

try {
  reiniciarBaseDatos();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
