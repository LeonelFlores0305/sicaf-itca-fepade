// Historial general de movimientos (GET /api/inventario/movimientos): todos los insumos en un solo
// listado. Lo registrado por mermas y producción debe aparecer ahí, igual que en el kardex del insumo.
const { configurarEntornoPrueba, reiniciarDatos, limpiarEntornoPrueba, iniciarSesionComo } = require('../helpers/bdPrueba');

configurarEntornoPrueba();

const request = require('supertest');
const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');
const { LIMITE_HISTORIAL } = require('../../src/services/inventarioService');

const RUTA = '/api/inventario/movimientos';
const idDe = async (tabla, nombre) => (await conexion.una(`SELECT id FROM ${tabla} WHERE nombre = $1`, [nombre])).id;
const resumen = (respuesta) => respuesta.body.movimientos.map((m) => `${m.tipo}:${m.insumo}`);

describe('historial general de movimientos', () => {
  let app;
  let admin;
  let tomate;

  beforeEach(async () => {
    await reiniciarDatos();
    app = createApp();
    admin = await iniciarSesionComo(app, 'admin');
    tomate = await idDe('productos', 'Tomate');
  });

  afterAll(() => limpiarEntornoPrueba());

  const registrarMermaYProduccion = async () => {
    await admin.post('/api/mermas').send({ producto_id: tomate, tipo: 'TECNICA', cantidad: 2, motivo: 'Golpeado 50%' }).expect(201);
    await admin.post('/api/produccion').send({ receta_id: await idDe('recetas', 'Ensalada'), porciones: 2 }).expect(201);
  };

  test('la merma y la producción del administrador aparecen, lo más reciente primero', async () => {
    await registrarMermaYProduccion();

    const respuesta = await admin.get(RUTA).expect(200);

    expect(resumen(respuesta).slice(0, 3)).toEqual(['PRODUCCION:Sal', 'PRODUCCION:Tomate', 'MERMA:Tomate']);
    expect(respuesta.body.total).toBe(8); // 5 saldos iniciales + merma + 2 ingredientes de la producción
    const merma = respuesta.body.movimientos.find((m) => m.tipo === 'MERMA');
    expect(merma).toMatchObject({
      insumo: 'Tomate',
      unidad: 'Libra',
      sentido: -1,
      cantidad: 2,
      saldo_resultante: 38,
      usuario: 'admin',
      referencia_tipo: 'MERMA',
      observacion: 'Técnica: Golpeado 50%',
    });
    expect(respuesta.body.usuarios).toEqual(['admin']);
    expect(respuesta.body.limite).toBe(LIMITE_HISTORIAL);
  });

  test('coincide con el kardex del insumo', async () => {
    await registrarMermaYProduccion();

    const general = await admin.get(`${RUTA}?producto_id=${tomate}`).expect(200);
    const kardex = await admin.get(`/api/inventario/kardex/${tomate}`).expect(200);

    expect(general.body.movimientos.map((m) => m.id)).toEqual(kardex.body.movimientos.map((m) => m.id).toReversed());
  });

  test.each([
    ['tipo=MERMA', ['MERMA:Tomate']],
    ['tipo=PRODUCCION', ['PRODUCCION:Sal', 'PRODUCCION:Tomate']],
    ['usuario=admin', ['PRODUCCION:Sal', 'PRODUCCION:Tomate', 'MERMA:Tomate']],
    ['buscar=ensalada', ['PRODUCCION:Sal', 'PRODUCCION:Tomate']],
    ['buscar=verduras', ['PRODUCCION:Tomate', 'MERMA:Tomate', 'ENTRADA:Tomate']], // familia del insumo
    ['buscar=50%25', ['MERMA:Tomate']], // el % se busca literal, no como comodín
    ['tipo=MERMA&usuario=bodega', []],
  ])('filtra por %s', async (consulta, esperado) => {
    await registrarMermaYProduccion();
    const respuesta = await admin.get(`${RUTA}?${consulta}`).expect(200);
    expect(resumen(respuesta)).toEqual(esperado);
    expect(respuesta.body.total).toBe(esperado.length);
  });

  test('los filtros vacíos cuentan como «todos»', async () => {
    const respuesta = await admin.get(`${RUTA}?tipo=&producto_id=&usuario=&buscar=`).expect(200);
    expect(respuesta.body.total).toBe(5);
  });

  test('sin fechas abarca los últimos 7 días; un período sin movimientos no es error', async () => {
    const porDefecto = await admin.get(RUTA).expect(200);
    expect(porDefecto.body.desde < porDefecto.body.hasta).toBe(true);

    const vacio = await admin.get(`${RUTA}?desde=2020-01-01&hasta=2020-01-31`).expect(200);
    expect(vacio.body).toMatchObject({ total: 0, movimientos: [], usuarios: [] });
  });

  test.each([
    ['tipo=OTRO', 'tipo'],
    ['producto_id=abc', 'producto_id'],
    ['desde=2026-02-01&hasta=2026-01-01', 'hasta'],
    [`buscar=${'x'.repeat(101)}`, 'buscar'],
  ])('rechaza %s con 422', async (consulta, campo) => {
    const respuesta = await admin.get(`${RUTA}?${consulta}`).expect(422);
    expect(respuesta.body.error.details.map((d) => d.campo)).toContain(campo);
  });

  test('respeta la matriz de permisos: el cajero no ve el inventario', async () => {
    await request(app).get(RUTA).expect(401);
    const cajero = await iniciarSesionComo(app, 'caja');
    await cajero.get(RUTA).expect(403);
    const cocinero = await iniciarSesionComo(app, 'cocina');
    await cocinero.get(RUTA).expect(200);
  });
});
