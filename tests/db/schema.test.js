const fs = require('fs');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const {
  BD_PRUEBA,
  VIOLACION_UNICA,
  VIOLACION_CHECK,
  configurarEntornoPrueba,
  vaciarTablas,
  limpiarEntornoPrueba,
} = require('../helpers/bdPrueba');
const { erroresDeKardex } = require('../helpers/kardex');

configurarEntornoPrueba();

const conexion = require('../../src/db/connection');
const { enTransaccion } = require('../../src/db/transaccion');
const { ejecutarMigraciones } = require('../../src/db/migrate');
const { ejecutarSeed, USUARIOS_SEED, PRODUCTOS_SEED } = require('../../src/db/seed');

const VIOLACION_LLAVE_FORANEA = '23503';
const VIOLACION_NOT_NULL = '23502';

const contar = async (tabla) => (await conexion.una(`SELECT COUNT(*) AS total FROM ${tabla}`)).total;

const insertarProducto = (nombre, stockActual = 0) =>
  conexion.una('INSERT INTO productos (nombre, unidad, stock_actual) VALUES ($1, $2, $3) RETURNING id', [nombre, 'Libra', stockActual]);

describe('capa de datos (PostgreSQL)', () => {
  beforeAll(() => ejecutarMigraciones());
  beforeEach(() => vaciarTablas());
  afterAll(() => limpiarEntornoPrueba());

  describe('conexión', () => {
    test('trabaja en la BD de prueba, en UTC y con fechas en el formato de la API', async () => {
      const fila = await conexion.una(
        "SELECT current_database() AS bd, current_setting('TimeZone') AS zona, TIMESTAMPTZ '2026-11-03 01:00:00.6+00' AS instante"
      );
      expect(fila.bd).toBe(BD_PRUEBA);
      expect(fila.zona).toBe('UTC');
      // Mismo texto que guardaba SQLite con CURRENT_TIMESTAMP: public/app.js y utils/fechas.js no cambian.
      expect(fila.instante).toBe('2026-11-03 01:00:00');
    });

    test('COUNT(*) y los ids BIGINT llegan como números, no como texto', async () => {
      const { id } = await insertarProducto('Pollo');
      expect(id).toBe(1);
      expect(await contar('productos')).toBe(1);
    });

    test('normaliza a UTC aunque PostgreSQL entregue otra zona horaria', () => {
      expect(conexion.textoUtcDeTimestamptz('2026-11-02 19:00:00-06')).toBe('2026-11-03 01:00:00');
      expect(conexion.textoUtcDeTimestamptz('2026-11-03 01:00:00.123456+00')).toBe('2026-11-03 01:00:00');
    });

    test.each([
      ['localhost sin SSL por defecto', { PGHOST: 'localhost' }, false],
      ['PGSSL=true lo activa y verifica el certificado', { PGSSL: 'true' }, { rejectUnauthorized: true }],
      ['PGSSL=true sin verificar (último recurso)', { PGSSL: 'true', PGSSL_REJECT_UNAUTHORIZED: 'false' }, { rejectUnauthorized: false }],
      [
        'PGSSL_CA con el certificado raíz del proveedor, escrito en una línea',
        { PGSSL: 'true', PGSSL_CA: '-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----' },
        { rejectUnauthorized: true, ca: '-----BEGIN CERTIFICATE-----\nABC\n-----END CERTIFICATE-----' },
      ],
      ['sslmode en DATABASE_URL lo decide la URL', { DATABASE_URL: 'postgresql://u:p@db.example.com:5432/sicaf?sslmode=require' }, undefined],
    ])('SSL del pool: %s', (caso, entorno, ssl) => {
      expect(conexion.configuracionPool(entorno).ssl).toEqual(ssl);
    });

    test('con PGSSL=true se quitan los parámetros ssl* de la URL (pg les daría prioridad)', () => {
      const { connectionString } = conexion.configuracionPool({
        DATABASE_URL: 'postgresql://u:p@db.example.com:6543/postgres?sslmode=require&pgbouncer=true',
        PGSSL: 'true',
      });
      expect(connectionString).toBe('postgresql://u:p@db.example.com:6543/postgres?pgbouncer=true');
    });

    test.each([
      ['local (PG*): fija la sesión en UTC', { PGHOST: 'localhost' }, '-c timezone=UTC'],
      ['DATABASE_URL: no envía parámetros de arranque (poolers)', { DATABASE_URL: 'postgresql://u:p@h/db' }, undefined],
      ['PGSESION_UTC=true lo fuerza', { DATABASE_URL: 'postgresql://u:p@h/db', PGSESION_UTC: 'true' }, '-c timezone=UTC'],
      ['PGSESION_UTC=false lo quita', { PGHOST: 'localhost', PGSESION_UTC: 'false' }, undefined],
    ])('zona de la sesión: %s', (caso, entorno, opciones) => {
      expect(conexion.configuracionPool(entorno).options).toBe(opciones);
    });

    test('DATABASE_URL tiene prioridad sobre las variables PG*', () => {
      const url = 'postgresql://postgres:secreto@localhost:5432/otra';
      expect(conexion.configuracionPool({ DATABASE_URL: url, PGDATABASE: 'sicaf' })).toMatchObject({ connectionString: url });
    });

    // En despliegue la sesión puede no estar en UTC (pooler): los rangos del día deben dar lo mismo.
    test('los historiales por día no dependen de la zona horaria de la sesión', async () => {
      const { rangoUtcDelDia } = require('../../src/utils/fechas');
      const produccionModel = require('../../src/models/produccionModel');
      await ejecutarSeed();
      const receta = await conexion.una("SELECT id FROM recetas WHERE nombre = 'Ensalada'");
      // 02:00 del 2 de noviembre en El Salvador = 08:00 UTC. El día local 2 es [06:00, 06:00) UTC; si los
      // límites se leyeran en la zona de la sesión, el rango se correría a [12:00, 12:00) y la perdería.
      await conexion.consulta("INSERT INTO producciones (receta_id, porciones, fecha) VALUES ($1, 1, '2026-11-02 08:00:00+00')", [receta.id]);
      const { inicio, fin } = rangoUtcDelDia('2026-11-02');

      const enUtc = await produccionModel.listarEntre(inicio, fin);
      const enElSalvador = await enTransaccion(async () => {
        await conexion.consulta("SET LOCAL TIME ZONE 'America/El_Salvador'");
        return produccionModel.listarEntre(inicio, fin);
      });

      expect(enUtc).toHaveLength(1);
      expect(enElSalvador).toEqual(enUtc);
      expect(enElSalvador[0].fecha).toBe('2026-11-02 08:00:00');
    });
  });

  describe('restricciones', () => {
    test('rechaza un producto con stock_actual negativo', async () => {
      await expect(insertarProducto('Pollo', -1)).rejects.toMatchObject({ code: VIOLACION_CHECK });
      expect(await contar('productos')).toBe(0);
    });

    test('rechaza nombres de producto repetidos sin distinguir mayúsculas', async () => {
      await insertarProducto('Pollo');
      await expect(insertarProducto('Pollo')).rejects.toMatchObject({ code: VIOLACION_UNICA });
      await expect(insertarProducto('POLLO')).rejects.toMatchObject({ code: VIOLACION_UNICA });
      expect(await contar('productos')).toBe(1);
    });

    describe('kardex y recetas', () => {
      const movimiento = (cambios = {}) => {
        const fila = { tipo: 'ENTRADA', sentido: 1, cantidad: 5, saldo_resultante: 5, ...cambios };
        return conexion.consulta(
          'INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante) VALUES ($1, $2, $3, $4, $5)',
          [fila.producto_id ?? 1, fila.tipo, fila.sentido, fila.cantidad, fila.saldo_resultante]
        );
      };

      beforeEach(() => insertarProducto('Pollo', 5));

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
      ])('rechaza un movimiento con %s', async (caso, cambios) => {
        await expect(movimiento(cambios)).rejects.toMatchObject({ code: VIOLACION_CHECK });
        expect(await contar('movimientos_inventario')).toBe(0);
      });

      test.each([1, -1])('acepta un AJUSTE con sentido %i', async (sentido) => {
        await movimiento({ tipo: 'AJUSTE', sentido });
        expect(await contar('movimientos_inventario')).toBe(1);
      });

      test('rechaza un movimiento de un producto inexistente', async () => {
        await expect(movimiento({ producto_id: 999 })).rejects.toMatchObject({ code: VIOLACION_LLAVE_FORANEA });
      });

      test('no permite el mismo insumo dos veces en una receta y borra ingredientes en cascada', async () => {
        const { id: recetaId } = await conexion.una("INSERT INTO recetas (nombre) VALUES ('Sopa') RETURNING id");
        const ingrediente = (cantidad) =>
          conexion.consulta('INSERT INTO receta_ingredientes (receta_id, producto_id, cantidad_por_porcion) VALUES ($1, 1, $2)', [
            recetaId,
            cantidad,
          ]);
        await ingrediente(0.5);
        await expect(ingrediente(0.7)).rejects.toMatchObject({ code: VIOLACION_UNICA });
        await expect(
          conexion.consulta('INSERT INTO receta_ingredientes (receta_id, producto_id, cantidad_por_porcion) VALUES ($1, 1, 0)', [recetaId])
        ).rejects.toMatchObject({ code: VIOLACION_CHECK });
        await expect(conexion.consulta("INSERT INTO recetas (nombre) VALUES ('SOPA')")).rejects.toMatchObject({ code: VIOLACION_UNICA });

        await conexion.consulta('DELETE FROM recetas WHERE id = $1', [recetaId]);
        expect(await contar('receta_ingredientes')).toBe(0);
      });

      test('producciones exige porciones enteras positivas', async () => {
        const { id: recetaId } = await conexion.una("INSERT INTO recetas (nombre) VALUES ('Sopa') RETURNING id");
        await expect(conexion.consulta('INSERT INTO producciones (receta_id, porciones) VALUES ($1, 0)', [recetaId])).rejects.toMatchObject({
          code: VIOLACION_CHECK,
        });
      });
    });

    test.each([
      ['GERENTE', VIOLACION_CHECK],
      [null, VIOLACION_NOT_NULL],
    ])('rechaza un usuario con rol %s', async (rol, codigo) => {
      await expect(
        conexion.consulta('INSERT INTO usuarios (username, password_hash, rol) VALUES ($1, $2, $3)', ['prueba', 'hash', rol])
      ).rejects.toMatchObject({ code: codigo });
      expect(await contar('usuarios')).toBe(0);
    });

    test('activo es BOOLEAN y nace en true', async () => {
      await insertarProducto('Pollo');
      expect(await conexion.una('SELECT activo FROM productos')).toEqual({ activo: true });
    });
  });

  describe('migraciones', () => {
    let dirTemporal;
    beforeEach(() => {
      dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'sicaf-migraciones-'));
    });
    afterEach(() => fs.rmSync(dirTemporal, { recursive: true, force: true }));

    test('son idempotentes y quedan registradas con nombre y fecha', async () => {
      expect(await ejecutarMigraciones()).toEqual([]);

      const registros = await conexion.todas('SELECT nombre, aplicada_en FROM schema_migrations ORDER BY nombre');
      expect(registros.map((r) => r.nombre)).toEqual(['001_esquema_inicial.sql']);
      registros.forEach((r) => expect(r.aplicada_en).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/));
    });

    test('el esquema inicial crea todas las tablas de SICAF', async () => {
      const tablas = await conexion.todas(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
      );
      expect(tablas.map((t) => t.table_name)).toEqual([
        'mermas',
        'movimientos_inventario',
        'produccion_detalle',
        'producciones',
        'productos',
        'proveedores',
        'receta_ingredientes',
        'recetas',
        'requisicion_detalle',
        'requisiciones',
        'schema_migrations',
        'usuarios',
      ]);
    });

    test('revierten por completo una migración que falla (DDL transaccional)', async () => {
      fs.writeFileSync(path.join(dirTemporal, '999_falla.sql'), 'CREATE TABLE tabla_parcial (id INTEGER); SENTENCIA INVALIDA;');

      await expect(ejecutarMigraciones(dirTemporal)).rejects.toThrow();

      expect(await conexion.una("SELECT to_regclass('public.tabla_parcial') AS tabla")).toEqual({ tabla: null });
      expect(await contar('schema_migrations')).toBe(1);
    });
  });

  describe('transacciones', () => {
    beforeEach(() => ejecutarSeed());

    test('ROLLBACK deshace todo lo escrito dentro de la transacción', async () => {
      await expect(
        enTransaccion(async () => {
          await conexion.consulta("UPDATE productos SET stock_actual = 1 WHERE nombre = 'Pollo'");
          throw new Error('fallo a propósito');
        })
      ).rejects.toThrow('fallo a propósito');
      expect(await conexion.una("SELECT stock_actual FROM productos WHERE nombre = 'Pollo'")).toEqual({ stock_actual: 50 });
    });

    test('una transacción anidada que falla solo revierte su SAVEPOINT', async () => {
      await enTransaccion(async () => {
        await conexion.consulta("UPDATE productos SET stock_minimo = 1 WHERE nombre = 'Pollo'");
        await expect(
          enTransaccion(async () => {
            await conexion.consulta("UPDATE productos SET stock_minimo = 2 WHERE nombre = 'Arroz'");
            throw new Error('falla la interna');
          })
        ).rejects.toThrow('falla la interna');
      });
      const minimos = await conexion.todas("SELECT nombre, stock_minimo FROM productos WHERE nombre IN ('Pollo', 'Arroz') ORDER BY nombre");
      expect(minimos).toEqual([
        { nombre: 'Arroz', stock_minimo: 30 },
        { nombre: 'Pollo', stock_minimo: 1 },
      ]);
    });
  });

  // BEGIN IMMEDIATE de SQLite serializaba todo. En PostgreSQL lo garantizan los bloqueos de fila
  // (FOR UPDATE) y el advisory lock del correlativo: aquí se prueban con peticiones simultáneas reales.
  describe('concurrencia', () => {
    const inventarioService = require('../../src/services/inventarioService');
    const produccionService = require('../../src/services/produccionService');
    const compraService = require('../../src/services/compraService');

    beforeEach(() => ejecutarSeed());

    const idDe = async (nombre) => (await conexion.una('SELECT id FROM productos WHERE nombre = $1', [nombre])).id;

    test('salidas simultáneas nunca dejan el stock negativo ni descuadran el kardex', async () => {
      const pollo = await idDe('Pollo'); // 50 lb
      const resultados = await Promise.allSettled(
        Array.from({ length: 8 }, () => inventarioService.registrarSalida({ producto_id: pollo, cantidad: 10 }, null))
      );

      expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
      resultados
        .filter((r) => r.status === 'rejected')
        .forEach((r) => expect(r.reason.message).toMatch(/Stock insuficiente/));
      expect(await conexion.una('SELECT stock_actual FROM productos WHERE id = $1', [pollo])).toEqual({ stock_actual: 0 });
      expect(await erroresDeKardex()).toEqual([]);
    });

    test('producciones simultáneas de la misma receta no se cuelan entre la validación y el descuento', async () => {
      const receta = await conexion.una("SELECT id FROM recetas WHERE nombre = 'Ensalada'"); // 0.05 lb de sal por porción, hay 10
      const resultados = await Promise.allSettled(
        Array.from({ length: 6 }, () => produccionService.registrar({ receta_id: receta.id, porciones: 40 }, null)) // 2 lb de sal cada una
      );

      expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
      expect((await conexion.una("SELECT stock_actual FROM productos WHERE nombre = 'Sal'")).stock_actual).toBeCloseTo(0, 4);
      expect(await erroresDeKardex()).toEqual([]);
    });

    test('requisiciones simultáneas reciben correlativos consecutivos, sin huecos ni repetidos', async () => {
      const proveedor = await conexion.una('SELECT id FROM proveedores ORDER BY id LIMIT 1');
      const arroz = await idDe('Arroz');
      const creadas = await Promise.all(
        Array.from({ length: 6 }, () =>
          compraService.crearRequisicion({ tipo: 'ESPECIFICA', producto_id: arroz, cantidad: 1, proveedor_id: proveedor.id }, null)
        )
      );
      expect(creadas.map((r) => r.correlativo).toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
    });
  });

  describe('seed', () => {
    beforeEach(() => ejecutarSeed());

    test('registra el saldo inicial de cada insumo en el kardex y la receta Ensalada', async () => {
      const saldos = await conexion.todas(
        `SELECT p.nombre, m.tipo, m.cantidad, m.saldo_resultante FROM movimientos_inventario m
         JOIN productos p ON p.id = m.producto_id ORDER BY m.id`
      );
      expect(saldos).toEqual(
        PRODUCTOS_SEED.map(({ nombre, stock_actual }) => ({ nombre, tipo: 'ENTRADA', cantidad: stock_actual, saldo_resultante: stock_actual }))
      );
      expect(await conexion.todas('SELECT nombre FROM recetas')).toEqual([{ nombre: 'Ensalada' }]);
      expect(await contar('receta_ingredientes')).toBe(2);
    });

    test('carga 4 usuarios y 5 productos con los datos de referencia', async () => {
      expect(await contar('usuarios')).toBe(4);
      expect(await contar('productos')).toBe(5);

      const productos = await conexion.todas('SELECT nombre, unidad, stock_actual, stock_minimo, familia FROM productos ORDER BY id');
      expect(productos).toEqual(PRODUCTOS_SEED);
    });

    test('guarda las contraseñas solo como hash bcrypt', async () => {
      for (const { username, password, rol } of USUARIOS_SEED) {
        const usuario = await conexion.una('SELECT password_hash, rol FROM usuarios WHERE username = $1', [username]);

        expect(usuario.rol).toBe(rol);
        expect(usuario.password_hash).not.toBe(password);
        expect(usuario.password_hash.startsWith('$2')).toBe(true);
        expect(bcrypt.compareSync(password, usuario.password_hash)).toBe(true);
      }
    });

    test('se puede ejecutar varias veces sin duplicar ni sobrescribir datos', async () => {
      await conexion.consulta('UPDATE productos SET stock_actual = 42 WHERE nombre = $1', ['Pollo']);

      expect(await ejecutarSeed()).toEqual({ usuarios: 0, productos: 0, recetas: 0, proveedores: 0 });

      expect(await contar('usuarios')).toBe(4);
      expect(await contar('productos')).toBe(5);
      expect(await conexion.una('SELECT stock_actual FROM productos WHERE nombre = $1', ['Pollo'])).toEqual({ stock_actual: 42 });
    });
  });
});
