const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const SCRIPT = path.resolve(__dirname, '../../scripts/reset-db.js');

describe('scripts/reset-db.js', () => {
  let dirTemporal;
  let rutaBd;

  const reiniciar = () =>
    execFileSync(process.execPath, [SCRIPT], {
      env: { ...process.env, DB_PATH: rutaBd, BCRYPT_ROUNDS: '4' },
      encoding: 'utf8',
    });

  const conBd = (operacion) => {
    const db = new Database(rutaBd);
    try {
      return operacion(db);
    } finally {
      db.close();
    }
  };

  beforeEach(() => {
    dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'sicaf-reset-'));
    rutaBd = path.join(dirTemporal, 'reset.db');
  });

  afterEach(() => fs.rmSync(dirTemporal, { recursive: true, force: true }));

  test('crea la BD, aplica las migraciones y carga el seed', () => {
    expect(reiniciar()).toContain('BD reiniciada');

    const totales = conBd((db) => ({
      migraciones: db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get().n,
      usuarios: db.prepare('SELECT COUNT(*) AS n FROM usuarios').get().n,
      productos: db.prepare('SELECT COUNT(*) AS n FROM productos').get().n,
    }));

    expect(totales.migraciones).toBeGreaterThanOrEqual(2);
    expect(totales.usuarios).toBe(4);
    expect(totales.productos).toBe(5);
  });

  test('descarta los cambios y vuelve a los datos iniciales', () => {
    reiniciar();
    conBd((db) => {
      db.prepare('UPDATE productos SET stock_actual = 1 WHERE nombre = ?').run('Pollo');
      db.prepare("INSERT INTO productos (nombre, unidad) VALUES ('Temporal', 'Libra')").run();
    });

    reiniciar();

    conBd((db) => {
      expect(db.prepare('SELECT stock_actual FROM productos WHERE nombre = ?').get('Pollo').stock_actual).toBe(50);
      expect(db.prepare('SELECT COUNT(*) AS n FROM productos').get().n).toBe(5);
    });
  });
});
