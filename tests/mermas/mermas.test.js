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
const inventarioService = require('../../src/services/inventarioService');
const mermaService = require('../../src/services/mermaService');
const { diaLocal } = require('../../src/utils/fechas');

const RUTA = '/api/mermas';
const contar = async (tabla) => (await conexion.una(`SELECT COUNT(*) AS n FROM ${tabla}`)).n;
const idDe = async (nombre) => (await conexion.una('SELECT id FROM productos WHERE nombre = $1', [nombre])).id;
const stockDe = async (nombre) =>
  (await conexion.una('SELECT stock_actual FROM productos WHERE nombre = $1', [nombre])).stock_actual;
const camposConError = (respuesta) => respuesta.body.error.details.map((d) => d.campo);

// Inserción directa, sin kardex: solo para probar los CHECK de la BD (la fila nunca llega a quedar).
const insertarMerma = async (fecha, { insumo = 'Tomate', tipo = 'TECNICA', cantidad = 1, motivo = 'Prueba' } = {}) =>
  await conexion.consulta('INSERT INTO mermas (producto_id, tipo, cantidad, motivo, fecha) VALUES ($1, $2, $3, $4, $5)', [await idDe(insumo), tipo, cantidad, motivo, fecha]);

// Merma con fecha fija (UTC) para probar el filtro. Pasa por el servicio real (merma + movimiento
// MERMA en una transacción) y luego se fechan ambos: así el kardex sigue cuadrando.
async function registrarMermaEn(fecha, { insumo = 'Tomate', tipo = 'TECNICA', cantidad = 1, motivo = 'Prueba' } = {}) {
  const { merma, movimiento } = await mermaService.registrar({ producto_id: await idDe(insumo), tipo, cantidad, motivo }, null);
  await conexion.consulta('UPDATE mermas SET fecha = $1 WHERE id = $2', [fecha, merma.id]);
  await conexion.consulta('UPDATE movimientos_inventario SET fecha = $1 WHERE id = $2', [fecha, movimiento.id]);
}

describe('mermas (RF-09, RF-10)', () => {
  let app;
  let cocina;

  const registrar = async (agente, cambios = {}) =>
    agente.post(RUTA).send({ producto_id: await idDe('Tomate'), tipo: 'TECNICA', cantidad: 1.5, motivo: 'Cáscaras y recortes', ...cambios });

  beforeEach(async () => {
    await reiniciarDatos();
    app = createApp();
    cocina = await iniciarSesionComo(app, 'cocina');
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await esperarKardexConsistente();
  });

  afterAll(async () => await limpiarEntornoPrueba());

  describe('TC-19: merma técnica (cáscaras) descuenta inventario', () => {
    test('1.5 lb de Tomate → stock 38.5, merma y movimiento MERMA vinculado', async () => {
      const respuesta = await registrar(cocina);

      expect(respuesta.status).toBe(201);
      expect(respuesta.body.merma).toMatchObject({
        insumo: 'Tomate',
        unidad: 'Libra',
        tipo: 'TECNICA',
        cantidad: 1.5,
        motivo: 'Cáscaras y recortes',
        usuario: 'cocina',
      });
      expect(respuesta.body.merma.fecha).toBeTruthy();
      expect(respuesta.body.producto).toMatchObject({ nombre: 'Tomate', stock_actual: 38.5 });
      expect(await stockDe('Tomate')).toBe(38.5);

      expect(respuesta.body.movimiento).toMatchObject({
        tipo: 'MERMA',
        sentido: -1,
        cantidad: 1.5,
        saldo_resultante: 38.5,
        referencia_tipo: 'MERMA',
        referencia_id: respuesta.body.merma.id,
        observacion: 'Técnica: Cáscaras y recortes',
        usuario: 'cocina',
      });
    });
  });

  describe('TC-20: merma por factor humano (derrame) descuenta inventario', () => {
    test('0.5 L de Aceite derramado → stock 19.5 y kardex con la merma', async () => {
      const { body } = conEstado(await registrar(cocina, {
        producto_id: await idDe('Aceite'),
        tipo: 'FACTOR_HUMANO',
        cantidad: 0.5,
        motivo: 'Derrame al servir',
      }), 201);

      expect(body.merma).toMatchObject({ tipo: 'FACTOR_HUMANO', insumo: 'Aceite', unidad: 'Litro' });
      expect(await stockDe('Aceite')).toBe(19.5);

      const kardex = await cocina.get(`/api/inventario/kardex/${await idDe('Aceite')}`).expect(200);
      expect(kardex.body.movimientos.at(-1)).toMatchObject({
        tipo: 'MERMA',
        saldo_resultante: 19.5,
        observacion: 'Factor humano: Derrame al servir',
      });
    });

    test('la merma deja el insumo en alerta si llega al mínimo', async () => {
      const { body } = conEstado(await registrar(cocina, { producto_id: await idDe('Sal'), cantidad: 7 }), 201);
      expect(body.producto).toMatchObject({ stock_actual: 3, en_alerta: true });
    });
  });

  describe('integridad (RNF-03)', () => {
    test('una merma mayor al stock se rechaza: ni merma, ni movimiento, ni descuento', async () => {
      const antes = { mermas: await contar('mermas'), movimientos: await contar('movimientos_inventario') };

      const respuesta = await registrar(cocina, { cantidad: 40.01 });

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.error.code).toBe('STOCK_INSUFICIENTE');
      expect(respuesta.body.error.details).toEqual([
        { producto_id: await idDe('Tomate'), insumo: 'Tomate', unidad: 'Libra', requerido: 40.01, disponible: 40 },
      ]);
      expect(await stockDe('Tomate')).toBe(40);
      // La fila de la merma se insertó antes del descuento: el ROLLBACK también la deshace.
      expect(await contar('mermas')).toBe(antes.mermas);
      expect(await contar('movimientos_inventario')).toBe(antes.movimientos);
    });

    test('puede mermar exactamente todo el stock', async () => {
      conEstado(await registrar(cocina, { cantidad: 40 }), 201);
      expect(await stockDe('Tomate')).toBe(0);
    });

    test('si el descuento falla, la merma no queda registrada', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      jest.spyOn(inventarioService, 'aplicarMovimiento').mockImplementation(() => {
        throw new Error('fallo simulado del descuento');
      });

      expect((await registrar(cocina)).status).toBe(500);
      expect(await contar('mermas')).toBe(0);
      expect(await stockDe('Tomate')).toBe(40);
    });

    test('la BD rechaza tipos, cantidades y motivos inválidos aunque se salte la API', async () => {
      await expect(insertarMerma('2026-11-01 12:00:00', { tipo: 'ROBO' })).rejects.toMatchObject({ code: VIOLACION_CHECK });
      await expect(insertarMerma('2026-11-01 12:00:00', { cantidad: 0 })).rejects.toMatchObject({ code: VIOLACION_CHECK });
      await expect(insertarMerma('2026-11-01 12:00:00', { motivo: '   ' })).rejects.toMatchObject({ code: VIOLACION_CHECK });
    });
  });

  describe('validación', () => {
    test.each([
      ['cantidad 0', { cantidad: 0 }, 'cantidad'],
      ['cantidad negativa', { cantidad: -1 }, 'cantidad'],
      ['cantidad como texto', { cantidad: '1' }, 'cantidad'],
      ['tipo desconocido', { tipo: 'ROBO' }, 'tipo'],
      ['tipo en minúsculas', { tipo: 'tecnica' }, 'tipo'],
      ['motivo vacío', { motivo: '   ' }, 'motivo'],
      ['sin motivo', { motivo: undefined }, 'motivo'],
      ['motivo muy largo', { motivo: 'x'.repeat(201) }, 'motivo'],
      ['campo extra', { fecha: '2020-01-01' }, ''],
    ])('%s → 422 y nada cambia', async (caso, cambios, campo) => {
      const respuesta = await registrar(cocina, cambios);
      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toContain(campo);
      expect(await contar('mermas')).toBe(0);
      expect(await stockDe('Tomate')).toBe(40);
    });

    test('insumo inexistente → 404 y no queda la merma', async () => {
      const respuesta = await registrar(cocina, { producto_id: 9999 });
      expect(respuesta.status).toBe(404);
      expect(await contar('mermas')).toBe(0);
    });
  });

  describe('TC-21: historial por rango de fechas (inclusivo)', () => {
    // Fechas en UTC; Santa Tecla es UTC−6. El día local 1-nov va de 06:00 del 1 a 06:00 del 2 (UTC).
    beforeEach(async () => {
      await registrarMermaEn('2026-11-01 05:59:59', { motivo: '31-oct 23:59' });
      await registrarMermaEn('2026-11-01 06:00:00', { motivo: '01-nov 00:00' });
      await registrarMermaEn('2026-11-02 18:00:00', { motivo: '02-nov 12:00', tipo: 'FACTOR_HUMANO', insumo: 'Aceite', cantidad: 0.25 });
      await registrarMermaEn('2026-11-03 05:59:59', { motivo: '02-nov 23:59', cantidad: 2.5 });
      await registrarMermaEn('2026-11-03 06:00:00', { motivo: '03-nov 00:00' });
    });

    test('desde 01-nov hasta 02-nov incluye ambos días completos y nada más', async () => {
      const { body } = await cocina.get(`${RUTA}?desde=2026-11-01&hasta=2026-11-02`).expect(200);

      expect(body.desde).toBe('2026-11-01');
      expect(body.hasta).toBe('2026-11-02');
      expect(body.mermas.map((m) => m.motivo)).toEqual(['01-nov 00:00', '02-nov 12:00', '02-nov 23:59']);
      expect(body.total).toBe(3);
      expect(body.mensaje).toBeNull();
    });

    test('muestra tipo, insumo, cantidad, motivo, usuario y fecha', async () => {
      const { body } = await cocina.get(`${RUTA}?desde=2026-11-02&hasta=2026-11-02`).expect(200);
      expect(body.mermas[0]).toEqual(
        expect.objectContaining({ tipo: 'FACTOR_HUMANO', insumo: 'Aceite', unidad: 'Litro', cantidad: 0.25, motivo: '02-nov 12:00', fecha: '2026-11-02 18:00:00' })
      );
      expect(body.mermas[0]).toHaveProperty('usuario');
    });

    test('totales del período por insumo y tipo, iguales a la suma en la BD', async () => {
      const { body } = await cocina.get(`${RUTA}?desde=2026-11-01&hasta=2026-11-02`).expect(200);

      expect(body.totales_por_insumo).toEqual([
        expect.objectContaining({ insumo: 'Aceite', tecnica: 0, factor_humano: 0.25, total: 0.25, registros: 1 }),
        expect.objectContaining({ insumo: 'Tomate', tecnica: 3.5, factor_humano: 0, total: 3.5, registros: 2 }),
      ]);
      const enBd = (await conexion.una("SELECT ROUND(SUM(cantidad)::numeric, 4)::float8 AS total FROM mermas WHERE fecha >= '2026-11-01 06:00:00' AND fecha < '2026-11-03 06:00:00'")).total;
      expect(body.totales_por_insumo.reduce((t, f) => t + f.total, 0)).toBeCloseTo(enBd, 4);
    });

    test('con una sola fecha se consulta ese día', async () => {
      const { body } = await cocina.get(`${RUTA}?desde=2026-11-03`).expect(200);
      expect(body).toMatchObject({ desde: '2026-11-03', hasta: '2026-11-03', total: 1 });
    });

    test.each([
      ['hasta antes que desde', 'desde=2026-11-02&hasta=2026-11-01', 'hasta'],
      ['rango de más de 366 días', 'desde=2025-01-01&hasta=2026-01-02', 'hasta'],
      ['fecha inexistente', 'desde=2026-02-30', 'desde'],
      ['formato dd/mm/aaaa', 'hasta=02/11/2026', 'hasta'],
    ])('%s → 422', async (caso, consulta, campo) => {
      const respuesta = await cocina.get(`${RUTA}?${consulta}`);
      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toEqual([campo]);
    });
  });

  describe('filtro por defecto', () => {
    // Fuera del bloque de TC-21: sus mermas de prueba caen en fechas fijas que pueden ser "hoy".
    test('sin fechas consulta hoy', async () => {
      conEstado(await registrar(cocina), 201);
      const { body } = await cocina.get(RUTA).expect(200);
      expect(body).toMatchObject({ desde: diaLocal(), hasta: diaLocal(), total: 1 });
    });
  });

  describe('TC-25: rango sin datos', () => {
    test('responde 200 con "Sin registros en el período", sin error', async () => {
      const { body } = await cocina.get(`${RUTA}?desde=2020-01-01&hasta=2020-01-31`).expect(200);
      expect(body).toEqual({
        desde: '2020-01-01',
        hasta: '2020-01-31',
        mermas: [],
        total: 0,
        totales_por_insumo: [],
        mensaje: 'Sin registros en el período',
      });
    });
  });

  describe('permisos del módulo (RF-02: mermas)', () => {
    const OPERACIONES = {
      registrar: async (a) => a.post(RUTA).send({ producto_id: await idDe('Tomate'), tipo: 'TECNICA', cantidad: 1, motivo: 'Recortes' }),
      historial: (a) => a.get(RUTA),
    };

    test.each([
      ['admin', 'registrar', 201],
      ['admin', 'historial', 200],
      ['bodega', 'registrar', 201],
      ['bodega', 'historial', 200],
      ['cocina', 'registrar', 201],
      ['cocina', 'historial', 200],
      ['caja', 'registrar', 403],
      ['caja', 'historial', 403],
    ])('%s → %s responde %i', async (username, operacion, esperado) => {
      const agente = await iniciarSesionComo(app, username);
      expect((await OPERACIONES[operacion](agente)).status).toBe(esperado);
      if (esperado === 403) expect(await stockDe('Tomate')).toBe(40);
    });

    test.each(Object.keys(OPERACIONES))('%s sin sesión → 401', async (operacion) => {
      expect((await OPERACIONES[operacion](request(app))).status).toBe(401);
    });
  });
});
