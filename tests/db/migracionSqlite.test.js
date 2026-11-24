// scripts/migrate-sqlite-to-pg.js contra una BD SQLite de prueba creada con las migraciones
// originales (legacy/sqlite/migrations): así se prueba con el mismo esquema que tiene data/sicaf.db.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { configurarEntornoPrueba, vaciarTablas, limpiarEntornoPrueba } = require('../helpers/bdPrueba');

configurarEntornoPrueba();

const Database = require('better-sqlite3');
const conexion = require('../../src/db/connection');
const { migrar } = require('../../scripts/migrate-sqlite-to-pg');

const DIR_LEGADO = path.resolve(__dirname, '../../legacy/sqlite/migrations');

function crearSqliteDePrueba(ruta) {
  const db = new Database(ruta);
  db.exec('CREATE TABLE schema_migrations (nombre TEXT PRIMARY KEY, aplicada_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  for (const archivo of fs.readdirSync(DIR_LEGADO).sort()) {
    db.exec(fs.readFileSync(path.join(DIR_LEGADO, archivo), 'utf8'));
    db.prepare('INSERT INTO schema_migrations (nombre) VALUES (?)').run(archivo);
  }
  db.exec(`
    INSERT INTO usuarios (id, username, password_hash, rol, activo, creado_en) VALUES
      (1, 'admin', '$2a$04$hash', 'ADMINISTRADOR', 1, '2026-10-01 14:00:00'),
      (7, 'baja', '$2a$04$hash', 'CAJERO', 0, '2026-10-02 14:00:00');
    INSERT INTO productos (id, nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo, activo, creado_en) VALUES
      (3, 'Pollo', 'Libra', 'Carnes', 50, 47.5, 15, 1, '2026-10-01 14:00:00'),
      (9, 'Retirado', 'Libra', NULL, 0, 0, 0, 0, '2026-10-01 14:00:00');
    INSERT INTO movimientos_inventario (id, producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, usuario_id, fecha) VALUES
      (1, 3, 'ENTRADA', 1, 50, 50, 'SALDO_INICIAL', 1, '2026-10-01 14:00:00');
    INSERT INTO mermas (id, producto_id, tipo, cantidad, motivo, usuario_id, fecha) VALUES
      (4, 3, 'FACTOR_HUMANO', 2.5, 'Derrame', 1, '2026-10-03 01:30:00');
    INSERT INTO movimientos_inventario (id, producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, referencia_id, usuario_id, fecha) VALUES
      (2, 3, 'MERMA', -1, 2.5, 47.5, 'MERMA', 4, 1, '2026-10-03 01:30:00');
  `);
  db.close();
}

describe('scripts/migrate-sqlite-to-pg.js', () => {
  let dirTemporal;
  let rutaSqlite;
  const silenciar = () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'table').mockImplementation(() => {});
  };

  beforeEach(async () => {
    dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'sicaf-migracion-'));
    rutaSqlite = path.join(dirTemporal, 'origen.db');
    crearSqliteDePrueba(rutaSqlite);
    await require('../../src/db/migrate').ejecutarMigraciones();
    await vaciarTablas();
    silenciar();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(dirTemporal, { recursive: true, force: true });
  });

  afterAll(() => limpiarEntornoPrueba());

  test('copia conservando ids, convierte 0/1 a BOOLEAN y las fechas a TIMESTAMPTZ en UTC', async () => {
    await migrar({ sqlite: rutaSqlite, simular: false });

    expect(await conexion.todas('SELECT id, username, activo, creado_en FROM usuarios ORDER BY id')).toEqual([
      { id: 1, username: 'admin', activo: true, creado_en: '2026-10-01 14:00:00' },
      { id: 7, username: 'baja', activo: false, creado_en: '2026-10-02 14:00:00' },
    ]);
    expect(await conexion.una('SELECT id, stock_actual, activo FROM productos WHERE id = 9')).toEqual({ id: 9, stock_actual: 0, activo: false });
    // 01:30 UTC del día 3 = 19:30 del día 2 en El Salvador: el instante se conserva exacto.
    expect(await conexion.una("SELECT fecha, (fecha AT TIME ZONE 'America/El_Salvador')::date::text AS dia_local FROM mermas")).toEqual({
      fecha: '2026-10-03 01:30:00',
      dia_local: '2026-10-02',
    });
  });

  test('ajusta las secuencias: el siguiente INSERT no choca con los ids copiados', async () => {
    await migrar({ sqlite: rutaSqlite, simular: false });

    const { id } = await conexion.una("INSERT INTO productos (nombre, unidad) VALUES ('Nuevo', 'Libra') RETURNING id");
    expect(id).toBe(10);
    const { id: usuario } = await conexion.una("INSERT INTO usuarios (username, password_hash, rol) VALUES ('x', 'h', 'CAJERO') RETURNING id");
    expect(usuario).toBe(8);
    const { id: receta } = await conexion.una("INSERT INTO recetas (nombre) VALUES ('Primera') RETURNING id");
    expect(receta).toBe(1); // tabla vacía en el origen: empieza en 1
  });

  test('--simular verifica todo pero no deja nada', async () => {
    await migrar({ sqlite: rutaSqlite, simular: true });
    expect(await conexion.una('SELECT COUNT(*) AS n FROM productos')).toEqual({ n: 0 });
  });

  test('no corre sobre tablas con datos, y no cambia nada', async () => {
    await conexion.consulta("INSERT INTO productos (nombre, unidad) VALUES ('Existente', 'Libra')");
    await expect(migrar({ sqlite: rutaSqlite, simular: false })).rejects.toThrow(/ya tiene datos en: productos \(1\)/);
    expect(await conexion.una('SELECT COUNT(*) AS n FROM usuarios')).toEqual({ n: 0 });
  });

  test('un kardex de origen que no cuadra cancela toda la migración', async () => {
    const db = new Database(rutaSqlite);
    db.prepare('UPDATE productos SET stock_actual = 40 WHERE id = 3').run();
    db.close();

    await expect(migrar({ sqlite: rutaSqlite, simular: false })).rejects.toThrow(/kardex migrado no cuadra[\s\S]*Pollo: stock_actual 40/);
    expect(await conexion.una('SELECT COUNT(*) AS n FROM usuarios')).toEqual({ n: 0 });
  });

  test('nunca modifica el archivo SQLite', async () => {
    const antes = fs.readFileSync(rutaSqlite);
    await migrar({ sqlite: rutaSqlite, simular: false });
    expect(fs.readFileSync(rutaSqlite).equals(antes)).toBe(true);
  });
});
