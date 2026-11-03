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

    describe('kardex y recetas (004)', () => {
      const movimiento = (cambios = {}) => {
        const fila = { tipo: 'ENTRADA', sentido: 1, cantidad: 5, saldo_resultante: 5, ...cambios };
        return db
          .prepare(
            'INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante) VALUES (?, ?, ?, ?, ?)'
          )
          .run(fila.producto_id ?? 1, fila.tipo, fila.sentido, fila.cantidad, fila.saldo_resultante);
      };

      beforeEach(() => insertarProducto(db, 'Pollo', 5));

      test.each([
        ['cantidad 0', { cantidad: 0 }],
        ['cantidad negativa', { cantidad: -1 }],
        ['saldo negativo', { saldo_resultante: -1 }],
        ['tipo desconocido', { tipo: 'REGALO' }],
        ['sentido inválido', { sentido: 2 }],
        ['ENTRADA que resta', { tipo: 'ENTRADA', sentido: -1 }],
        ['SALIDA que suma', { tipo: 'SALIDA', sentido: 1 }],
        ['PRODUCCION que suma', { tipo: 'PRODUCCION', sentido: 1 }],
        ['MERMA que suma', { tipo: 'MERMA', sentido: 1 }],
      ])('rechaza un movimiento con %s', (caso, cambios) => {
        expect(() => movimiento(cambios)).toThrow(/CHECK constraint failed/);
        expect(contar(db, 'movimientos_inventario')).toBe(0);
      });

      test.each([1, -1])('acepta un AJUSTE con sentido %i', (sentido) => {
        movimiento({ tipo: 'AJUSTE', sentido });
        expect(contar(db, 'movimientos_inventario')).toBe(1);
      });

      test('rechaza un movimiento de un producto inexistente', () => {
        expect(() => movimiento({ producto_id: 999 })).toThrow(/FOREIGN KEY constraint failed/);
      });

      test('no permite el mismo insumo dos veces en una receta y borra ingredientes en cascada', () => {
        const recetaId = db.prepare("INSERT INTO recetas (nombre) VALUES ('Sopa')").run().lastInsertRowid;
        const ingrediente = db.prepare(
          'INSERT INTO receta_ingredientes (receta_id, producto_id, cantidad_por_porcion) VALUES (?, 1, ?)'
        );
        ingrediente.run(recetaId, 0.5);
        expect(() => ingrediente.run(recetaId, 0.7)).toThrow(/UNIQUE constraint failed/);
        expect(() =>
          db.prepare("INSERT INTO receta_ingredientes (receta_id, producto_id, cantidad_por_porcion) VALUES (?, 1, 0)").run(recetaId)
        ).toThrow(/CHECK constraint failed/);
        expect(() => db.prepare("INSERT INTO recetas (nombre) VALUES ('SOPA')").run()).toThrow(/UNIQUE constraint failed/);

        db.prepare('DELETE FROM recetas WHERE id = ?').run(recetaId);
        expect(contar(db, 'receta_ingredientes')).toBe(0);
      });

      test('producciones exige porciones enteras positivas', () => {
        const recetaId = db.prepare("INSERT INTO recetas (nombre) VALUES ('Sopa')").run().lastInsertRowid;
        expect(() =>
          db.prepare('INSERT INTO producciones (receta_id, porciones) VALUES (?, 0)').run(recetaId)
        ).toThrow(/CHECK constraint failed/);
      });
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
      expect(registros.map((r) => r.nombre)).toEqual([
        '001_usuarios.sql',
        '002_productos.sql',
        '003_stock_inicial.sql',
        '004_inventario_recetas.sql',
        '005_produccion_desviacion.sql',
        '006_mermas.sql',
        '007_compras.sql',
      ]);
      registros.forEach((r) => expect(r.aplicada_en).toBeTruthy());
    });

    test('003 copia el stock actual como inicial en una base que ya tenía insumos', () => {
      const dirMigraciones = path.join(dirTemporal, 'hasta-002');
      fs.mkdirSync(dirMigraciones);
      ['001_usuarios.sql', '002_productos.sql'].forEach((archivo) =>
        fs.copyFileSync(path.join(__dirname, '../../src/db/migrations', archivo), path.join(dirMigraciones, archivo))
      );
      const anterior = abrirConexion(path.join(dirTemporal, 'anterior.db'));
      ejecutarMigraciones(anterior, dirMigraciones);
      insertarProducto(anterior, 'Pollo', 42.5);

      expect(ejecutarMigraciones(anterior)).toEqual(['003_stock_inicial.sql', '004_inventario_recetas.sql', '005_produccion_desviacion.sql', '006_mermas.sql', '007_compras.sql']);
      expect(anterior.prepare('SELECT stock_inicial, stock_actual FROM productos').get()).toEqual({
        stock_inicial: 42.5,
        stock_actual: 42.5,
      });
      expect(() =>
        anterior.prepare('UPDATE productos SET stock_inicial = -1').run()
      ).toThrow(/CHECK constraint failed/);
      anterior.close();
    });

    test('004 registra el stock existente como saldo inicial del kardex', () => {
      const dirMigraciones = path.join(dirTemporal, 'hasta-003');
      fs.mkdirSync(dirMigraciones);
      ['001_usuarios.sql', '002_productos.sql', '003_stock_inicial.sql'].forEach((archivo) =>
        fs.copyFileSync(path.join(__dirname, '../../src/db/migrations', archivo), path.join(dirMigraciones, archivo))
      );
      const anterior = abrirConexion(path.join(dirTemporal, 'anterior-003.db'));
      ejecutarMigraciones(anterior, dirMigraciones);
      insertarProducto(anterior, 'Pollo', 42.5);
      insertarProducto(anterior, 'Vacío', 0);

      expect(ejecutarMigraciones(anterior)).toEqual(['004_inventario_recetas.sql', '005_produccion_desviacion.sql', '006_mermas.sql', '007_compras.sql']);
      expect(
        anterior.prepare('SELECT producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo FROM movimientos_inventario').all()
      ).toEqual([
        { producto_id: 1, tipo: 'ENTRADA', sentido: 1, cantidad: 42.5, saldo_resultante: 42.5, referencia_tipo: 'SALDO_INICIAL' },
      ]);
      anterior.close();
    });

    test('revierten por completo una migración que falla', () => {
      const dirMigraciones = path.join(dirTemporal, 'migraciones');
      fs.mkdirSync(dirMigraciones);
      fs.writeFileSync(
        path.join(dirMigraciones, '999_falla.sql'),
        'CREATE TABLE tabla_parcial (id INTEGER); SENTENCIA INVALIDA;'
      );

      expect(() => ejecutarMigraciones(db, dirMigraciones)).toThrow();

      const tabla = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'tabla_parcial'")
        .get();
      expect(tabla).toBeUndefined();
      expect(contar(db, 'schema_migrations')).toBe(7);
    });
  });

  describe('seed', () => {
    beforeEach(() => ejecutarSeed(db));

    test('registra el saldo inicial de cada insumo en el kardex y la receta Ensalada', () => {
      const saldos = db
        .prepare(
          `SELECT p.nombre, m.tipo, m.cantidad, m.saldo_resultante FROM movimientos_inventario m
           JOIN productos p ON p.id = m.producto_id ORDER BY m.id`
        )
        .all();
      expect(saldos).toEqual(
        PRODUCTOS_SEED.map(({ nombre, stock_actual }) => ({ nombre, tipo: 'ENTRADA', cantidad: stock_actual, saldo_resultante: stock_actual }))
      );
      expect(db.prepare('SELECT nombre FROM recetas').all()).toEqual([{ nombre: 'Ensalada' }]);
      expect(contar(db, 'receta_ingredientes')).toBe(2);
    });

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

      expect(ejecutarSeed(db)).toEqual({ usuarios: 0, productos: 0, recetas: 0, proveedores: 0 });

      expect(contar(db, 'usuarios')).toBe(4);
      expect(contar(db, 'productos')).toBe(5);
      const pollo = db.prepare('SELECT stock_actual FROM productos WHERE nombre = ?').get('Pollo');
      expect(pollo.stock_actual).toBe(42);
    });
  });
});
