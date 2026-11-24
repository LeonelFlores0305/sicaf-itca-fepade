const fs = require('fs');
const path = require('path');
const { consulta, cerrar } = require('./connection');
const { enTransaccion } = require('./transaccion');

const DIR_MIGRACIONES = path.join(__dirname, 'migrations');
const PATRON_MIGRACION = /^\d{3}_.+\.sql$/;
// Dos procesos migrando a la vez (p. ej. dos instancias arrancando) se esperan uno al otro.
const LLAVE_BLOQUEO = 'sicaf.schema_migrations';

/**
 * Aplica en orden las migraciones pendientes. PostgreSQL admite DDL transaccional: si un archivo
 * falla, no queda a medias ni registrado.
 */
async function ejecutarMigraciones(dirMigraciones = DIR_MIGRACIONES) {
  return enTransaccion(async () => {
    await consulta('SELECT pg_advisory_xact_lock(hashtext($1))', [LLAVE_BLOQUEO]);
    await consulta(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        nombre TEXT PRIMARY KEY,
        aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const { rows } = await consulta('SELECT nombre FROM schema_migrations');
    const aplicadas = new Set(rows.map((fila) => fila.nombre));
    const pendientes = fs
      .readdirSync(dirMigraciones)
      .filter((archivo) => PATRON_MIGRACION.test(archivo) && !aplicadas.has(archivo))
      .sort();

    for (const archivo of pendientes) {
      // Sin parámetros, pg usa el protocolo simple: un archivo puede traer varias sentencias.
      await consulta(fs.readFileSync(path.join(dirMigraciones, archivo), 'utf8'));
      await consulta('INSERT INTO schema_migrations (nombre) VALUES ($1)', [archivo]);
    }
    return pendientes;
  });
}

module.exports = { ejecutarMigraciones };

if (require.main === module) {
  ejecutarMigraciones()
    .then((aplicadas) =>
      console.log(aplicadas.length ? `Migraciones aplicadas: ${aplicadas.join(', ')}` : 'Sin migraciones pendientes')
    )
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(cerrar);
}
