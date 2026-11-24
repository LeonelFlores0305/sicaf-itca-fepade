const {
  configurarEntornoPrueba,
  reiniciarDatos,
  limpiarEntornoPrueba,
  iniciarSesionComo,
  VIOLACION_CHECK,
  conEstado,
} = require('../helpers/bdPrueba');
const { esperarKardexConsistente } = require('../helpers/kardex');

configurarEntornoPrueba();

const request = require('supertest');
const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');
const { enTransaccion } = require('../../src/db/transaccion');
const movimientoModel = require('../../src/models/movimientoModel');
const inventarioService = require('../../src/services/inventarioService');

const idDe = async (nombre) => (await conexion.una('SELECT id FROM productos WHERE nombre = $1', [nombre])).id;
const stockDe = async (nombre) =>
  (await conexion.una('SELECT stock_actual FROM productos WHERE nombre = $1', [nombre])).stock_actual;
const totalMovimientos = async () => (await conexion.una('SELECT COUNT(*) AS n FROM movimientos_inventario')).n;
const camposConError = (respuesta) => respuesta.body.error.details.map((d) => d.campo);

describe('inventario y kardex (RF-04, RF-05)', () => {
  let app;
  let bodega;

  beforeEach(async () => {
    await reiniciarDatos();
    app = createApp();
    bodega = await iniciarSesionComo(app, 'bodega');
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    // Pase lo que pase en la prueba, el kardex debe seguir cuadrando con el stock.
    await esperarKardexConsistente();
  });

  afterAll(async () => await limpiarEntornoPrueba());

  const entrada = async (agente, nombre, cantidad, extra = {}) =>
    agente.post('/api/inventario/entradas').send({ producto_id: await idDe(nombre), cantidad, ...extra });
  const salida = async (agente, nombre, cantidad, extra = {}) =>
    agente.post('/api/inventario/salidas').send({ producto_id: await idDe(nombre), cantidad, ...extra });

  describe('saldo inicial', () => {
    test('el seed deja un movimiento SALDO_INICIAL por insumo y el kardex cuadra', async () => {
      const filas = await conexion.una("SELECT COUNT(*) AS n FROM movimientos_inventario WHERE referencia_tipo = 'SALDO_INICIAL'");
      expect(filas.n).toBe(5);
    });
  });

  describe('TC-09: entrada de inventario', () => {
    test('+20 lb de Pollo → stock 70 y kardex con saldo 70', async () => {
      const respuesta = await entrada(bodega, 'Pollo', 20, { observacion: 'Factura 001' });

      expect(respuesta.status).toBe(201);
      expect(respuesta.body.producto).toMatchObject({ nombre: 'Pollo', stock_actual: 70, en_alerta: false });
      expect(respuesta.body.movimiento).toMatchObject({
        tipo: 'ENTRADA',
        sentido: 1,
        cantidad: 20,
        saldo_resultante: 70,
        observacion: 'Factura 001',
        usuario: 'bodega',
      });
      expect(await stockDe('Pollo')).toBe(70);

      const { body } = await bodega.get(`/api/inventario/kardex/${await idDe('Pollo')}`).expect(200);
      expect(body.movimientos.at(-1)).toMatchObject({ tipo: 'ENTRADA', cantidad: 20, saldo_resultante: 70 });
    });

    test('suma decimales sin error de punto flotante (0.1 × 3 = 0.3)', async () => {
      for (let i = 0; i < 3; i += 1) conEstado(await entrada(bodega, 'Sal', 0.1), 201);
      expect(await stockDe('Sal')).toBe(10.3);
    });
  });

  describe('TC-10: salida de inventario', () => {
    test('−5 lb de Arroz → stock 95', async () => {
      const respuesta = await salida(bodega, 'Arroz', 5);

      expect(respuesta.status).toBe(201);
      expect(respuesta.body.movimiento).toMatchObject({ tipo: 'SALIDA', sentido: -1, cantidad: 5, saldo_resultante: 95 });
      expect(await stockDe('Arroz')).toBe(95);
    });

    test('puede sacar exactamente todo el stock y quedar en 0', async () => {
      conEstado(await salida(bodega, 'Aceite', 20), 201);
      expect(await stockDe('Aceite')).toBe(0);
    });
  });

  describe('TC-11: el kardex lista todos los movimientos con su saldo', () => {
    test('orden cronológico, saldo correcto en cada línea y totales', async () => {
      conEstado(await entrada(bodega, 'Pollo', 20), 201);
      conEstado(await salida(bodega, 'Pollo', 5), 201);
      conEstado(await salida(bodega, 'Pollo', 12.5), 201);
      conEstado(await entrada(bodega, 'Arroz', 3), 201); // de otro insumo: no debe aparecer

      const { body } = await bodega.get(`/api/inventario/kardex/${await idDe('Pollo')}`).expect(200);

      expect(body.movimientos.map(({ tipo, cantidad, saldo_resultante }) => [tipo, cantidad, saldo_resultante])).toEqual([
        ['ENTRADA', 50, 50],
        ['ENTRADA', 20, 70],
        ['SALIDA', 5, 65],
        ['SALIDA', 12.5, 52.5],
      ]);
      expect(body.movimientos[0].referencia_tipo).toBe('SALDO_INICIAL');
      expect(body.totales).toEqual({ entradas: 70, salidas: 17.5, saldo: 52.5 });
      expect(body.producto).toMatchObject({ nombre: 'Pollo', stock_actual: 52.5 });

      const ids = body.movimientos.map((m) => m.id);
      expect(ids).toEqual(ids.toSorted((a, b) => a - b));
      body.movimientos.forEach((m) => expect(m.fecha).toBeTruthy());
    });

    test('insumo inexistente o eliminado → 404', async () => {
      expect((await bodega.get('/api/inventario/kardex/9999')).status).toBe(404);
      await bodega.delete(`/api/productos/${await idDe('Sal')}`).expect(204);
      expect((await bodega.get(`/api/inventario/kardex/${await idDe('Sal')}`)).status).toBe(404);
    });
  });

  describe('TC-12: no se permite una salida mayor al stock', () => {
    test('−200 lb de Arroz se rechaza y nada cambia', async () => {
      const movimientosAntes = await totalMovimientos();
      const respuesta = await salida(bodega, 'Arroz', 200);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.error.code).toBe('STOCK_INSUFICIENTE');
      expect(respuesta.body.error.message).toMatch(/Arroz/);
      expect(respuesta.body.error.details).toEqual([
        { producto_id: await idDe('Arroz'), insumo: 'Arroz', unidad: 'Libra', requerido: 200, disponible: 100 },
      ]);
      expect(await stockDe('Arroz')).toBe(100);
      expect(await totalMovimientos()).toBe(movimientosAntes);
    });

    test('la BD rechaza un stock negativo aunque se salte el servicio', async () => {
      await expect(conexion.consulta('UPDATE productos SET stock_actual = -1 WHERE nombre = $1', ['Arroz'])).rejects.toMatchObject({
        code: VIOLACION_CHECK,
      });
    });
  });

  describe('TC-13: alerta de stock mínimo', () => {
    test('−7 lb de Sal deja 3 (= mínimo) → alerta activa; una entrada la quita', async () => {
      const respuesta = await salida(bodega, 'Sal', 7);
      expect(respuesta.status).toBe(201);
      expect(respuesta.body.producto).toMatchObject({ stock_actual: 3, stock_minimo: 3, en_alerta: true });

      const alertas = await bodega.get('/api/inventario/alertas').expect(200);
      expect(alertas.body.productos.map((p) => p.nombre)).toEqual(['Sal']);

      const existencias = await bodega.get('/api/inventario').expect(200);
      expect(existencias.body.en_alerta).toBe(1);
      expect(existencias.body.productos.find((p) => p.nombre === 'Sal').en_alerta).toBe(true);
      expect(existencias.body.productos.find((p) => p.nombre === 'Pollo').en_alerta).toBe(false);

      conEstado(await entrada(bodega, 'Sal', 0.0001), 201);
      expect((await bodega.get('/api/inventario/alertas')).body.total).toBe(0);
    });

    test('sin movimientos ningún insumo del seed está en alerta', async () => {
      const { body } = await bodega.get('/api/inventario').expect(200);
      expect(body.total).toBe(5);
      expect(body.en_alerta).toBe(0);
    });
  });

  describe('atomicidad (transacción BEGIN IMMEDIATE / ROLLBACK)', () => {
    test('si falla el registro del movimiento, el stock no cambia', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      jest.spyOn(movimientoModel, 'registrar').mockImplementation(() => {
        throw new Error('fallo simulado del kardex');
      });

      const respuesta = await entrada(bodega, 'Pollo', 20);

      expect(respuesta.status).toBe(500);
      expect(await stockDe('Pollo')).toBe(50);
    });

    test('un error después de varios movimientos revierte todos', async () => {
      const pollo = await idDe('Pollo');
      const arroz = await idDe('Arroz');
      await expect(
        enTransaccion(async () => {
          await inventarioService.aplicarMovimiento({ productoId: pollo, tipo: 'SALIDA', cantidad: 10 });
          await inventarioService.aplicarMovimiento({ productoId: arroz, tipo: 'SALIDA', cantidad: 500 });
        })
      ).rejects.toThrow(/Stock insuficiente de Arroz/);

      expect(await stockDe('Pollo')).toBe(50);
      expect(await stockDe('Arroz')).toBe(100);
    });

    test('aplicarMovimiento fuera de una transacción se niega a ejecutarse', async () => {
      const pollo = await idDe('Pollo');
      await expect(inventarioService.aplicarMovimiento({ productoId: pollo, tipo: 'ENTRADA', cantidad: 1 })).rejects.toThrow(
        /dentro de una transacción/
      );
      expect(await stockDe('Pollo')).toBe(50);
    });
  });

  describe('validación', () => {
    test.each([
      ['cantidad 0', { cantidad: 0 }, 'cantidad'],
      ['cantidad negativa', { cantidad: -5 }, 'cantidad'],
      ['cantidad que redondea a 0', { cantidad: 0.00001 }, 'cantidad'],
      ['cantidad como texto', { cantidad: '5' }, 'cantidad'],
      ['cantidad excesiva', { cantidad: 1_000_001 }, 'cantidad'],
      ['sin cantidad', { cantidad: undefined }, 'cantidad'],
      ['producto_id decimal', { producto_id: 1.5 }, 'producto_id'],
      ['producto_id como texto', { producto_id: '1' }, 'producto_id'],
      ['observación muy larga', { observacion: 'x'.repeat(201) }, 'observacion'],
      ['campo extra', { stock_actual: 1 }, ''],
    ])('%s → 422', async (caso, cambios, campo) => {
      const movimientosAntes = await totalMovimientos();
      const respuesta = await bodega
        .post('/api/inventario/entradas')
        .send({ producto_id: await idDe('Pollo'), cantidad: 5, ...cambios });

      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toContain(campo);
      expect(await totalMovimientos()).toBe(movimientosAntes);
    });

    test('insumo inexistente → 404', async () => {
      const respuesta = await bodega.post('/api/inventario/salidas').send({ producto_id: 9999, cantidad: 1 });
      expect(respuesta.status).toBe(404);
    });
  });

  describe('regla del kardex al crear y corregir insumos', () => {
    test('crear con stock inicial registra su ENTRADA de saldo inicial', async () => {
      const { body } = await bodega
        .post('/api/productos')
        .send({ nombre: 'Harina', unidad: 'Libra', stock_minimo: 5, stock_inicial: 25 })
        .expect(201);

      const kardex = await bodega.get(`/api/inventario/kardex/${body.producto.id}`).expect(200);
      expect(kardex.body.movimientos).toHaveLength(1);
      expect(kardex.body.movimientos[0]).toMatchObject({
        tipo: 'ENTRADA',
        cantidad: 25,
        saldo_resultante: 25,
        referencia_tipo: 'SALDO_INICIAL',
        usuario: 'bodega',
      });
    });

    test('crear sin stock no registra movimientos', async () => {
      const { body } = await bodega
        .post('/api/productos')
        .send({ nombre: 'Harina', unidad: 'Libra', stock_minimo: 5 })
        .expect(201);
      expect((await bodega.get(`/api/inventario/kardex/${body.producto.id}`)).body.movimientos).toEqual([]);
    });

    test.each([
      [62.5, 1, 12.5, 62.5],
      [45, -1, 5, 45],
    ])('corregir el stock inicial a %d registra un AJUSTE (sentido %d, cantidad %d)', async (nuevo, sentido, cantidad, saldo) => {
      await bodega
        .put(`/api/productos/${await idDe('Pollo')}`)
        .send({ nombre: 'Pollo', unidad: 'Libra', stock_minimo: 15, stock_inicial: nuevo })
        .expect(200);

      const { body } = await bodega.get(`/api/inventario/kardex/${await idDe('Pollo')}`);
      expect(body.movimientos.at(-1)).toMatchObject({
        tipo: 'AJUSTE',
        sentido,
        cantidad,
        saldo_resultante: saldo,
        referencia_tipo: 'CORRECCION_STOCK_INICIAL',
      });
    });

    test('editar sin cambiar el stock inicial no registra movimientos', async () => {
      const antes = await totalMovimientos();
      await bodega
        .put(`/api/productos/${await idDe('Pollo')}`)
        .send({ nombre: 'Pollo', unidad: 'Libra', stock_minimo: 20, stock_inicial: 50 })
        .expect(200);
      expect(await totalMovimientos()).toBe(antes);
    });
  });

  describe('permisos del módulo (RF-02: inventario)', () => {
    const OPERACIONES = {
      existencias: (a) => a.get('/api/inventario'),
      alertas: (a) => a.get('/api/inventario/alertas'),
      kardex: async (a) => a.get(`/api/inventario/kardex/${await idDe('Pollo')}`),
      entrada: async (a) => a.post('/api/inventario/entradas').send({ producto_id: await idDe('Pollo'), cantidad: 1 }),
      salida: async (a) => a.post('/api/inventario/salidas').send({ producto_id: await idDe('Pollo'), cantidad: 1 }),
    };

    test.each([
      ['admin', 'existencias', 200],
      ['admin', 'alertas', 200],
      ['admin', 'kardex', 200],
      ['admin', 'entrada', 201],
      ['admin', 'salida', 201],
      ['bodega', 'existencias', 200],
      ['bodega', 'alertas', 200],
      ['bodega', 'kardex', 200],
      ['bodega', 'entrada', 201],
      ['bodega', 'salida', 201],
      ['cocina', 'existencias', 200],
      ['cocina', 'alertas', 200],
      ['cocina', 'kardex', 200],
      ['cocina', 'entrada', 403],
      ['cocina', 'salida', 403],
      ['caja', 'existencias', 403],
      ['caja', 'alertas', 403],
      ['caja', 'kardex', 403],
      ['caja', 'entrada', 403],
      ['caja', 'salida', 403],
    ])('%s → %s responde %i', async (username, operacion, esperado) => {
      const agente = await iniciarSesionComo(app, username);
      const antes = await stockDe('Pollo');
      expect((await OPERACIONES[operacion](agente)).status).toBe(esperado);
      if (esperado === 403) expect(await stockDe('Pollo')).toBe(antes);
    });

    test.each(Object.keys(OPERACIONES))('%s sin sesión → 401', async (operacion) => {
      expect((await OPERACIONES[operacion](request(app))).status).toBe(401);
    });
  });
});
