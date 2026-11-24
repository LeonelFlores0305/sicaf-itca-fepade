const {
  configurarEntornoPrueba,
  reiniciarDatos,
  limpiarEntornoPrueba,
  iniciarSesionComo,
} = require('../helpers/bdPrueba');
const { esperarKardexConsistente } = require('../helpers/kardex');

configurarEntornoPrueba();

const request = require('supertest');
const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');
const { diaLocal, inicioDeMesLocal, sumarDias, horaLocal } = require('../../src/utils/fechas');

const RUTA = '/api/dashboard';
const idDe = async (nombre) => (await conexion.una('SELECT id FROM productos WHERE nombre = $1', [nombre])).id;
const idEnsalada = async () => (await conexion.una("SELECT id FROM recetas WHERE nombre = 'Ensalada'")).id;

describe('panel (RF-14)', () => {
  let app;
  let admin;

  const panel = async (agente = admin, consulta = '') => (await agente.get(`${RUTA}${consulta}`).expect(200)).body.panel;
  const salida = async (insumo, cantidad) => admin.post('/api/inventario/salidas').send({ producto_id: await idDe(insumo), cantidad }).expect(201);
  const merma = async (agente, insumo, tipo, cantidad, motivo) =>
    agente.post('/api/mermas').send({ producto_id: await idDe(insumo), tipo, cantidad, motivo }).expect(201);

  beforeEach(async () => {
    await reiniciarDatos();
    app = createApp();
    admin = await iniciarSesionComo(app, 'admin');
  });

  afterEach(async () => await esperarKardexConsistente());

  afterAll(async () => await limpiarEntornoPrueba());

  describe('TC-30: producción del día', () => {
    test('muestra las producciones de hoy con sus porciones', async () => {
      const cocina = await iniciarSesionComo(app, 'cocina');
      await cocina.post('/api/produccion').send({ receta_id: await idEnsalada(), porciones: 10 }).expect(201);
      await cocina.post('/api/produccion').send({ receta_id: await idEnsalada(), porciones: 4 }).expect(201);

      const { produccion, fecha } = await panel();
      expect(fecha).toBe(diaLocal());
      expect(produccion).toMatchObject({ fecha: diaLocal(), total: 2, total_porciones: 14 });
      expect(produccion.producciones.map((p) => [p.receta, p.porciones, p.usuario])).toEqual([
        ['Ensalada', 4, 'cocina'],
        ['Ensalada', 10, 'cocina'],
      ]);
    });

    test('no cuenta producciones de otros días', async () => {
      const { body } = await admin.post('/api/produccion').send({ receta_id: await idEnsalada(), porciones: 10 }).expect(201);
      await conexion.consulta("UPDATE producciones SET fecha = '2020-01-01 15:00:00' WHERE id = $1", [body.produccion.id]);
      expect((await panel()).produccion).toMatchObject({ total: 0, total_porciones: 0, producciones: [] });
    });

    test('coincide con el historial de producción del día', async () => {
      await admin.post('/api/produccion').send({ receta_id: await idEnsalada(), porciones: 10 }).expect(201);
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
      await admin.post('/api/inventario/entradas').send({ producto_id: await idDe('Pollo'), cantidad: 6 }).expect(201);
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
      const enBd = (await conexion.una('SELECT ROUND(SUM(cantidad)::numeric, 4)::float8 AS t FROM mermas')).t;
      expect(mermas.por_insumo.reduce((s, f) => s + f.total, 0)).toBeCloseTo(enBd, 4);
    });

    test('el filtro desde–hasta cambia el período', async () => {
      await merma(admin, 'Tomate', 'TECNICA', 1, 'Recortes');
      await conexion.consulta("UPDATE mermas SET fecha = '2026-10-15 15:00:00'");
      await conexion.consulta("UPDATE movimientos_inventario SET fecha = '2026-10-15 15:00:00' WHERE tipo = 'MERMA'");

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

  describe('tendencias de 14 días (gráficos del panel)', () => {
    const hoy = (t) => t.serie.at(-1);

    test('14 días que terminan hoy; el saldo inicial del seed no cuenta como operación', async () => {
      const { tendencias: t } = await panel();
      expect(t).toMatchObject({ periodo: '14d', dias: 14, granularidad: 'dia' });
      expect(t.serie).toHaveLength(14);
      expect(t.hasta).toBe(diaLocal());
      expect(hoy(t).fecha).toBe(diaLocal());
      expect(t.serie.every((d) => d.entradas === 0 && d.salidas === 0 && d.porciones === 0 && d.mermas === 0)).toBe(true);
      // Sin consumo no hay ritmo: null, no infinito ni cero.
      expect(t.cobertura.every((c) => c.dias_cobertura === null && c.consumo_diario === 0)).toBe(true);
      expect(t.por_receta).toEqual([]);
    });

    test('una salida cuenta en hoy y fija los días de cobertura al ritmo de la ventana', async () => {
      await salida('Pollo', 14); // 50 → 36; consumo 14 / 14 días = 1 lb diaria
      await admin.post('/api/inventario/entradas').send({ producto_id: await idDe('Arroz'), cantidad: 5 }).expect(201);
      const { tendencias: t } = await panel();
      expect(hoy(t)).toMatchObject({ entradas: 1, salidas: 1 });
      const pollo = t.cobertura.find((c) => c.nombre === 'Pollo');
      expect(pollo.consumo_diario).toBeCloseTo(1);
      expect(pollo.dias_cobertura).toBeCloseTo(36);
      // Lo que se acaba primero va arriba; lo que no se consume, al final.
      expect(t.cobertura[0].nombre).toBe('Pollo');
      expect(t.cobertura.at(-1).dias_cobertura).toBeNull();
    });

    test('la producción suma porciones al día y a su receta, y cada ingrediente descontado es una salida', async () => {
      await admin.post('/api/produccion').send({ receta_id: await idEnsalada(), porciones: 10 }).expect(201);
      const { tendencias: t } = await panel();
      const ingredientes = (await conexion.una('SELECT COUNT(*) AS n FROM receta_ingredientes WHERE receta_id = $1', [await idEnsalada()])).n;
      expect(hoy(t)).toMatchObject({ porciones: 10, salidas: ingredientes });
      expect(t.por_receta).toEqual([{ receta_id: await idEnsalada(), receta: 'Ensalada', porciones: 10, producciones: 1 }]);
    });

    test('las mermas cuentan por día', async () => {
      await merma(admin, 'Tomate', 'TECNICA', 1, 'Cáscaras');
      await merma(admin, 'Tomate', 'FACTOR_HUMANO', 0.5, 'Se cayó');
      const { tendencias: t } = await panel();
      expect(hoy(t).mermas).toBe(2);
    });
  });

  describe('filtro de período del panel', () => {
    test.each([
      ['14d', 14],
      ['1m', 30],
      ['2m', 60],
      ['3m', 90],
    ])('%s: %d días que terminan hoy, un punto por día; las mermas usan el mismo rango', async (periodo, dias) => {
      const datos = await panel(admin, `?periodo=${periodo}`);
      const desde = sumarDias(diaLocal(), -(dias - 1));
      expect(datos.periodo).toBe(periodo);
      expect(datos.tendencias).toMatchObject({ periodo, dias, desde, hasta: diaLocal(), granularidad: 'dia' });
      expect(datos.tendencias.serie).toHaveLength(dias);
      expect(datos.tendencias.serie[0].fecha).toBe(desde);
      expect(datos.mermas).toMatchObject({ desde, hasta: diaLocal() });
    });

    test('hoy: 24 horas; una salida cuenta en la hora en curso y el ritmo es el del día', async () => {
      await salida('Pollo', 5); // 50 → 45; 5 lb en 1 día = 5 diarias → 9 días
      await merma(admin, 'Tomate', 'TECNICA', 1, 'Cáscaras');
      const { tendencias: t, mermas } = await panel(admin, '?periodo=hoy');
      expect(t).toMatchObject({ periodo: 'hoy', dias: 1, desde: diaLocal(), hasta: diaLocal(), granularidad: 'hora' });
      expect(t.serie).toHaveLength(24);
      const ahora = t.serie[horaLocal()];
      expect(ahora).toMatchObject({ hora: horaLocal(), salidas: 2, mermas: 1 });
      expect(t.serie.reduce((s, h) => s + h.salidas, 0)).toBe(2);
      expect(t.cobertura.find((c) => c.nombre === 'Pollo')).toMatchObject({ consumo_diario: 5, dias_cobertura: 9 });
      expect(mermas).toMatchObject({ desde: diaLocal(), hasta: diaLocal(), registros: 1 });
    });

    test('un movimiento de hace 20 días entra en "último mes" pero no en "14 días"', async () => {
      await salida('Pollo', 3);
      const haceVeinte = `${sumarDias(diaLocal(), -20)} 18:00:00`;
      await conexion.consulta("UPDATE movimientos_inventario SET fecha = $1 WHERE tipo = 'SALIDA'", [haceVeinte]);
      const suma = (t) => t.serie.reduce((s, d) => s + d.salidas, 0);
      expect(suma((await panel(admin, '?periodo=14d')).tendencias)).toBe(0);
      expect(suma((await panel(admin, '?periodo=1m')).tendencias)).toBe(1);
    });

    test('un período desconocido → 422', async () => {
      const respuesta = await admin.get(`${RUTA}?periodo=semana`);
      expect(respuesta.status).toBe(422);
      expect(respuesta.body.error.details.map((d) => d.campo)).toEqual(['periodo']);
    });
  });

  describe('contenido según rol (RF-02: dashboard parcial)', () => {
    test.each([
      ['admin', false, ['produccion', 'stock_critico', 'mermas', 'tendencias']],
      ['bodega', false, ['produccion', 'stock_critico', 'mermas', 'tendencias']],
      ['cocina', true, ['produccion', 'stock_critico', 'tendencias']],
      ['caja', true, ['produccion']],
    ])('%s (parcial: %s) recibe solo %j', async (username, parcial, secciones) => {
      const datos = await panel(await iniciarSesionComo(app, username));
      expect(datos.parcial).toBe(parcial);
      expect(datos.secciones).toEqual(secciones);
      // Lo que no ve no sale del servidor: ni siquiera la clave.
      ['produccion', 'stock_critico', 'mermas', 'tendencias'].forEach((s) => expect(s in datos).toBe(secciones.includes(s)));
    });

    test('sin sesión → 401', async () => {
      expect((await request(app).get(RUTA)).status).toBe(401);
    });

    test('el panel solo lee: no cambia stocks ni movimientos', async () => {
      const antes = await conexion.una('SELECT (SELECT COUNT(*) FROM movimientos_inventario) AS m, (SELECT SUM(stock_actual) FROM productos) AS s');
      for (const u of ['admin', 'bodega', 'cocina', 'caja']) await panel(await iniciarSesionComo(app, u));
      expect(await conexion.una('SELECT (SELECT COUNT(*) FROM movimientos_inventario) AS m, (SELECT SUM(stock_actual) FROM productos) AS s')).toEqual(antes);
    });
  });
});
