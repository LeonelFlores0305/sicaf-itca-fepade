const { execFileSync } = require('child_process');
const path = require('path');
const { BD_PRUEBA, configurarEntornoPrueba, limpiarEntornoPrueba } = require('../helpers/bdPrueba');

configurarEntornoPrueba();

const conexion = require('../../src/db/connection');

const SCRIPT = path.resolve(__dirname, '../../scripts/reset-db.js');

describe('scripts/reset-db.js', () => {
  // El script corre en su propio proceso, siempre contra la BD de prueba.
  const reiniciar = (entorno = {}) =>
    execFileSync(process.execPath, [SCRIPT], {
      env: { ...process.env, PGDATABASE: BD_PRUEBA, DATABASE_URL: '', BCRYPT_ROUNDS: '4', ...entorno },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });

  afterAll(() => limpiarEntornoPrueba());

  test('crea las tablas, aplica las migraciones y carga el seed', async () => {
    expect(reiniciar()).toContain(`BD reiniciada: ${BD_PRUEBA}`);

    const totales = await conexion.una(`SELECT
      (SELECT COUNT(*) FROM schema_migrations) AS migraciones,
      (SELECT COUNT(*) FROM usuarios) AS usuarios,
      (SELECT COUNT(*) FROM productos) AS productos`);

    expect(totales).toEqual({ migraciones: 1, usuarios: 4, productos: 5 });
  });

  test('descarta los cambios y vuelve a los datos iniciales', async () => {
    reiniciar();
    await conexion.consulta('UPDATE productos SET stock_actual = 1 WHERE nombre = $1', ['Pollo']);
    await conexion.consulta("INSERT INTO productos (nombre, unidad) VALUES ('Temporal', 'Libra')");

    reiniciar();

    expect(await conexion.una('SELECT stock_actual FROM productos WHERE nombre = $1', ['Pollo'])).toEqual({ stock_actual: 50 });
    expect(await conexion.una('SELECT COUNT(*) AS n FROM productos')).toEqual({ n: 5 });
    // Los ids vuelven a empezar: la tabla se creó de nuevo.
    expect(await conexion.una('SELECT MIN(id) AS id FROM productos')).toEqual({ id: 1 });
  });

  test('se niega a correr con NODE_ENV=production', () => {
    expect(() => reiniciar({ NODE_ENV: 'production' })).toThrow(/NODE_ENV=production/);
  });
});
