const fs = require('fs');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const { abrirConexion } = require('../../src/db/connection');
const { ejecutarMigraciones } = require('../../src/db/migrate');
const { ejecutarSeed, USUARIOS_SEED, PRODUCTOS_SEED } = require('../../src/db/seed');

const contar = (db, tabla) => db.prepare(`SELECT COUNT(*) AS total FROM ${tabla}`).get().total;

const insertarProducto = (db, nombre, stockActual = 0) =>
  db
    .prepare('INSERT INTO productos (nombre, unidad, stock_actual) VALUES (?, ?, ?)')
    .run(nombre, 'Libra', stockActual);

describe('capa de datos', () => {
  let dirTemporal;
  let db;

  beforeEach(() => {
    dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'sicaf-test-'));
    db = abrirConexion(path.join(dirTemporal, 'nueva', 'carpeta', 'test.db'));
    ejecutarMigraciones(db);
  });

  afterEach(() => {
    db.close();
    fs.rmSync(dirTemporal, { recursive: true, force: true });
  });

  describe('conexión', () => {
    test('crea la carpeta de la BD y activa las llaves foráneas y WAL', () => {
      expect(fs.existsSync(db.name)).toBe(true);
      expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
      expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
    });
  });

  describe('restricciones', () => {
    test('rechaza un producto con stock_actual negativo', () => {
      expect(() => insertarProducto(db, 'Pollo', -1)).toThrow(/CHECK constraint failed/);
      expect(contar(db, 'productos')).toBe(0);
    });

    test('rechaza nombres de producto repetidos sin distinguir mayúsculas', () => {
      insertarProducto(db, 'Pollo');
      expect(() => insertarProducto(db, 'Pollo')).toThrow(/UNIQUE constraint failed/);
      expect(() => insertarProducto(db, 'POLLO')).toThrow(/UNIQUE constraint failed/);
      expect(contar(db, 'productos')).toBe(1);
    });

    test.each(['GERENTE', null])('rechaza un usuario con rol %s', (rol) => {
      const insertar = db.prepare(
        'INSERT INTO usuarios (username, password_hash, rol) VALUES (?, ?, ?)'
      );
      expect(() => insertar.run('prueba', 'hash', rol)).toThrow(/constraint failed/);
      expect(contar(db, 'usuarios')).toBe(0);
    });
  });

  describe('migraciones', () => {
    test('son idempotentes y quedan registradas con nombre y fecha', () => {
      expect(ejecutarMigraciones(db)).toEqual([]);

      const registros = db
        .prepare('SELECT nombre, aplicada_en FROM schema_migrations ORDER BY nombre')
        .all();
      expect(registros.map((r) => r.nombre)).toEqual(['001_usuarios.sql', '002_productos.sql']);
      registros.forEach((r) => expect(r.aplicada_en).toBeTruthy());
    });

    test('revierten por completo una migración que falla', () => {
      const dirMigraciones = path.join(dirTemporal, 'migraciones');
      fs.mkdirSync(dirMigraciones);
      fs.writeFileSync(
        path.join(dirMigraciones, '003_falla.sql'),
        'CREATE TABLE tabla_parcial (id INTEGER); SENTENCIA INVALIDA;'
      );

      expect(() => ejecutarMigraciones(db, dirMigraciones)).toThrow();

      const tabla = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'tabla_parcial'")
        .get();
      expect(tabla).toBeUndefined();
      expect(contar(db, 'schema_migrations')).toBe(2);
    });
  });

  describe('seed', () => {
    beforeEach(() => ejecutarSeed(db));

    test('carga 4 usuarios y 5 productos con los datos de referencia', () => {
      expect(contar(db, 'usuarios')).toBe(4);
      expect(contar(db, 'productos')).toBe(5);

      const productos = db
        .prepare(
          'SELECT nombre, unidad, stock_actual, stock_minimo, familia FROM productos ORDER BY id'
        )
        .all();
      expect(productos).toEqual(PRODUCTOS_SEED);
    });

    test('guarda las contraseñas solo como hash bcrypt', () => {
      for (const { username, password, rol } of USUARIOS_SEED) {
        const usuario = db
          .prepare('SELECT password_hash, rol FROM usuarios WHERE username = ?')
          .get(username);

        expect(usuario.rol).toBe(rol);
        expect(usuario.password_hash).not.toBe(password);
        expect(usuario.password_hash.startsWith('$2')).toBe(true);
        expect(bcrypt.compareSync(password, usuario.password_hash)).toBe(true);
      }
    });

    test('se puede ejecutar varias veces sin duplicar ni sobrescribir datos', () => {
      db.prepare('UPDATE productos SET stock_actual = 42 WHERE nombre = ?').run('Pollo');

      expect(ejecutarSeed(db)).toEqual({ usuarios: 0, productos: 0 });

      expect(contar(db, 'usuarios')).toBe(4);
      expect(contar(db, 'productos')).toBe(5);
      const pollo = db.prepare('SELECT stock_actual FROM productos WHERE nombre = ?').get('Pollo');
      expect(pollo.stock_actual).toBe(42);
    });
  });
});
