const {
  configurarEntornoPrueba,
  reiniciarDatos,
  limpiarEntornoPrueba,
  iniciarSesionComo,
} = require('../helpers/bdPrueba');
const { esperarKardexConsistente } = require('../helpers/kardex');

const dirTemporal = configurarEntornoPrueba();

const request = require('supertest');
const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');
const { diaLocal, inicioDeMesLocal } = require('../../src/utils/fechas');

const RUTA = '/api/dashboard';
const idDe = (nombre) => conexion.db.prepare('SELECT id FROM productos WHERE nombre = ?').get(nombre).id;
const idEnsalada = () => conexion.db.prepare("SELECT id FROM recetas WHERE nombre = 'Ensalada'").get().id;

describe('panel (RF-14)', () => {
  let app;
  let admin;

  const panel = async (agente = admin, consulta = '') => (await agente.get(`${RUTA}${consulta}`).expect(200)).body.panel;
  const salida = (insumo, cantidad) => admin.post('/api/inventario/salidas').send({ producto_id: idDe(insumo), cantidad }).expect(201);
  const merma = (agente, insumo, tipo, cantidad, motivo) =>
    agente.post('/api/mermas').send({ producto_id: idDe(insumo), tipo, cantidad, motivo }).expect(201);

  beforeEach(async () => {
    reiniciarDatos(conexion.db);
    app = createApp();
    admin = await iniciarSesionComo(app, 'admin');
  });

  afterEach(() => esperarKardexConsistente(conexion.db));

  afterAll(() => limpiarEntornoPrueba(conexion.db, dirTemporal));

  describe('TC-30: producción del día', () => {
    test('muestra las producciones de hoy con sus porciones', async () => {
      const cocina = await iniciarSesionComo(app, 'cocina');
      await cocina.post('/api/produccion').send({ receta_id: idEnsalada(), porciones: 10 }).expect(201);
      await cocina.post('/api/produccion').send({ receta_id: idEnsalada(), porciones: 4 }).expect(201);

      const { produccion, fecha } = await panel();
      expect(fecha).toBe(diaLocal());
      expect(produccion).toMatchObject({ fecha: diaLocal(), total: 2, total_porciones: 14 });
      expect(produccion.producciones.map((p) => [p.receta, p.porciones, p.usuario])).toEqual([
        ['Ensalada', 4, 'cocina'],
        ['Ensalada', 10, 'cocina'],
      ]);
    });

    test('no cuenta producciones de otros días', async () => {
      const { body } = await admin.post('/api/produccion').send({ receta_id: idEnsalada(), porciones: 10 }).expect(201);
      conexion.db.prepare("UPDATE producciones SET fecha = '2020-01-01 15:00:00' WHERE id = ?").run(body.produccion.id);
      expect((await panel()).produccion).toMatchObject({ total: 0, total_porciones: 0, producciones: [] });
    });

    test('coincide con el historial de producción del día', async () => {
      await admin.post('/api/produccion').send({ receta_id: idEnsalada(), porciones: 10 }).expect(201);
      const historial = (await admin.get('/api/produccion').expect(200)).body;
      expect((await panel()).produccion).toEqual(historial);
    });
  });

  describe('TC-31: stock crítico (en rojo en la pantalla)', () => {
    test('lista solo los insumos en el mínimo o bajo él, el más crítico primero, con lo que falta', async () => {
      await salida('Pollo', 40); // 10 de mínimo 15 → 67 % del mínimo
      await salida('Sal', 7); // 3 de mínimo 3 → justo en el mínimo, también es alerta (TC-13)

      const { stock_critico: critico } = await panel();
      expect(critico.total).toBe(2);
      expect(critico.insumos).toEqual([
        expect.objectContaining({ nombre: 'Pollo', unidad: 'Libra', stock_actual: 10, stock_minimo: 15, faltante: 5 }),
        expect.objectContaining({ nombre: 'Sal', stock_actual: 3, stock_minimo: 3, faltante: 0 }),
      ]);
    });

    test('coincide con las alertas del inventario', async () => {
      await salida('Tomate', 35);
      const alertas = (await admin.get('/api/inventario/alertas').expect(200)).body.productos.map((p) => p.nombre);
      expect((await panel()).stock_critico.insumos.map((p) => p.nombre)).toEqual(alertas);
    });

    test('un insumo sale de la lista cuando una entrada lo sube del mínimo', async () => {
      await salida('Pollo', 40);
      expect((await panel()).stock_critico.total).toBe(1);
      await admin.post('/api/inventario/entradas').send({ producto_id: idDe('Pollo'), cantidad: 6 }).expect(201);
      expect((await panel()).stock_critico).toEqual({ insumos: [], total: 0 });
    });

    test('con el seed recién cargado no hay stock crítico', async () => {
      expect((await panel()).stock_critico).toEqual({ insumos: [], total: 0 });
    });
  });

  describe('TC-32: mermas del período', () => {
    test('por defecto, del 1 del mes a hoy: registros por tipo y total por insumo igual a la BD', async () => {
      const cocina = await iniciarSesionComo(app, 'cocina');
      await merma(cocina, 'Tomate', 'TECNICA', 1.5, 'Cáscaras');
      await merma(cocina, 'Tomate', 'FACTOR_HUMANO', 0.25, 'Se cayó');
      await merma(cocina, 'Aceite', 'FACTOR_HUMANO', 0.5, 'Derrame');

      const { mermas } = await panel();
      expect(mermas).toMatchObject({ desde: inicioDeMesLocal(), hasta: diaLocal(), registros: 3, tecnicas: 1, factor_humano: 2, mensaje: null });
      expect(mermas.por_insumo).toEqual([
        expect.objectContaining({ insumo: 'Aceite', tecnica: 0, factor_humano: 0.5, total: 0.5, registros: 1 }),
        expect.objectContaining({ insumo: 'Tomate', tecnica: 1.5, factor_humano: 0.25, total: 1.75, registros: 2 }),
      ]);
      const enBd = conexion.db.prepare('SELECT ROUND(SUM(cantidad), 4) AS t FROM mermas').get().t;
      expect(mermas.por_insumo.reduce((s, f) => s + f.total, 0)).toBeCloseTo(enBd, 4);
    });

    test('el filtro desde–hasta cambia el período', async () => {
      await merma(admin, 'Tomate', 'TECNICA', 1, 'Recortes');
      conexion.db.prepare("UPDATE mermas SET fecha = '2026-10-15 15:00:00'").run();
      conexion.db.prepare("UPDATE movimientos_inventario SET fecha = '2026-10-15 15:00:00' WHERE tipo = 'MERMA'").run();

      expect((await panel(admin, '?desde=2026-10-01&hasta=2026-10-31')).mermas).toMatchObject({ registros: 1 });
      expect((await panel(admin, '?desde=2026-10-16&hasta=2026-10-31')).mermas).toMatchObject({ registros: 0 });
    });

    test('un período sin mermas dice "Sin registros en el período" con 0, sin error', async () => {
      expect((await panel(admin, '?desde=2020-01-01&hasta=2020-01-31')).mermas).toEqual({
        desde: '2020-01-01',
        hasta: '2020-01-31',
        registros: 0,
        tecnicas: 0,
        factor_humano: 0,
        por_insumo: [],
        mensaje: 'Sin registros en el período',
      });
    });

    test.each([
      ['hasta antes que desde', '?desde=2026-11-02&hasta=2026-11-01', 'hasta'],
      ['fecha inválida', '?desde=2026-02-30', 'desde'],
    ])('%s → 422', async (caso, consulta, campo) => {
      const respuesta = await admin.get(`${RUTA}${consulta}`);
      expect(respuesta.status).toBe(422);
      expect(respuesta.body.error.details.map((d) => d.campo)).toEqual([campo]);
    });
  });

  describe('contenido según rol (RF-02: dashboard parcial)', () => {
    test.each([
      ['admin', false, ['produccion', 'stock_critico', 'mermas']],
      ['bodega', false, ['produccion', 'stock_critico', 'mermas']],
      ['cocina', true, ['produccion', 'stock_critico']],
      ['caja', true, ['produccion']],
    ])('%s (parcial: %s) recibe solo %j', async (username, parcial, secciones) => {
      const datos = await panel(await iniciarSesionComo(app, username));
      expect(datos.parcial).toBe(parcial);
      expect(datos.secciones).toEqual(secciones);
      // Lo que no ve no sale del servidor: ni siquiera la clave.
      ['produccion', 'stock_critico', 'mermas'].forEach((s) => expect(s in datos).toBe(secciones.includes(s)));
    });

    test('sin sesión → 401', async () => {
      expect((await request(app).get(RUTA)).status).toBe(401);
    });

    test('el panel solo lee: no cambia stocks ni movimientos', async () => {
      const antes = conexion.db.prepare('SELECT (SELECT COUNT(*) FROM movimientos_inventario) AS m, (SELECT SUM(stock_actual) FROM productos) AS s').get();
      for (const u of ['admin', 'bodega', 'cocina', 'caja']) await panel(await iniciarSesionComo(app, u));
      expect(conexion.db.prepare('SELECT (SELECT COUNT(*) FROM movimientos_inventario) AS m, (SELECT SUM(stock_actual) FROM productos) AS s').get()).toEqual(antes);
    });
  });
});
