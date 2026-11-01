const fs = require('fs');
const path = require('path');

const DIR_MIGRACIONES = path.join(__dirname, 'migrations');
const PATRON_MIGRACION = /^\d{3}_.+\.sql$/;

function ejecutarMigraciones(db, dirMigraciones = DIR_MIGRACIONES) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      nombre TEXT PRIMARY KEY,
      aplicada_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const aplicadas = new Set(
    db.prepare('SELECT nombre FROM schema_migrations').all().map((fila) => fila.nombre)
  );
  const registrar = db.prepare('INSERT INTO schema_migrations (nombre) VALUES (?)');

  const pendientes = fs
    .readdirSync(dirMigraciones)
    .filter((archivo) => PATRON_MIGRACION.test(archivo) && !aplicadas.has(archivo))
    .sort();

  for (const archivo of pendientes) {
    const sql = fs.readFileSync(path.join(dirMigraciones, archivo), 'utf8');
    db.transaction(() => {
      db.exec(sql);
      registrar.run(archivo);
    })();
  }

  return pendientes;
}

module.exports = { ejecutarMigraciones };

if (require.main === module) {
  const { db } = require('./connection');
  try {
    const aplicadas = ejecutarMigraciones(db);
    console.log(
      aplicadas.length
        ? `Migraciones aplicadas: ${aplicadas.join(', ')}`
        : 'Sin migraciones pendientes'
    );
  } finally {
    db.close();
  }
}
