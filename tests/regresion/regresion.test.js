// Regresión acumulada (Plan de semanas, TC-37): TC-01 y TC-15 desde el Sprint 3; TC-22 y TC-30 desde
// el Sprint 4. Se re-ejecutan de punta a punta por la API, y se comprueba que lo que produce TC-15
// se vea igual en los módulos nuevos (reportes, panel).
// Ejecutar solo esta suite: npm run test:regresion
const {
  configurarEntornoPrueba,
  reiniciarDatos,
  limpiarEntornoPrueba,
  iniciarSesionComo,
} = require('../helpers/bdPrueba');
const { erroresDeKardex, esperarKardexConsistente } = require('../helpers/kardex');
const { binario, textoDePdf } = require('../helpers/archivos');

configurarEntornoPrueba();

const request = require('supertest');
const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');
const { USUARIOS_SEED } = require('../../src/db/seed');

const idDe = async (nombre) => (await conexion.una('SELECT id FROM productos WHERE nombre = $1', [nombre])).id;
const stockDe = async (nombre) =>
  (await conexion.una('SELECT stock_actual FROM productos WHERE nombre = $1', [nombre])).stock_actual;
const seccion = (reporte, id) => reporte.secciones.find((s) => s.id === id);

// TC-15 (Reglas de cálculo §4): 20 porciones de Arroz con pollo desde el seed.
const ESPERADO_TC15 = [
  ['Pollo', 0.5, 10, 40],
  ['Arroz', 0.25, 5, 95],
  ['Tomate', 0.1, 2, 38],
  ['Aceite', 0.02, 0.4, 19.6],
  ['Sal', 0.01, 0.2, 9.8],
];

describe('regresión acumulada: TC-01, TC-15, TC-22 y TC-30', () => {
  let app;

  beforeEach(async () => {
    await reiniciarDatos();
    app = createApp();
  });

  afterEach(async () => await esperarKardexConsistente());

  afterAll(async () => await limpiarEntornoPrueba());

  describe('TC-01: login con credenciales válidas → acceso concedido', () => {
    test.each(USUARIOS_SEED)('$username entra como $rol y su sesión abre /api/auth/me', async ({ username, password, rol }) => {
      const agente = request.agent(app);
      const login = await agente.post('/api/auth/login').send({ username, password });

      expect(login.status).toBe(200);
      expect(login.body.usuario).toMatchObject({ username, rol });
      expect(login.headers['set-cookie'].join(';')).toMatch(/HttpOnly/i);

      const perfil = await agente.get('/api/auth/me');
      expect(perfil.status).toBe(200);
      expect(perfil.body.usuario).toMatchObject({ username, rol });
    });
  });

  describe('TC-15: producción de 20 porciones → descuento automático', () => {
    let cocina;
    let produccion;

    // Flujo real del cocinero: crea la receta (TC-14) y registra la producción, todo por la API.
    beforeEach(async () => {
      cocina = await iniciarSesionComo(app, 'cocina');
      const receta = await cocina
        .post('/api/recetas')
        .send({
          nombre: 'Arroz con pollo',
          ingredientes: await Promise.all(
            ESPERADO_TC15.map(async ([insumo, porPorcion]) => ({ producto_id: await idDe(insumo), cantidad_por_porcion: porPorcion }))
          ),
        })
        .expect(201);
      const recetaId = receta.body.receta?.id ?? receta.body.id;
      produccion = (await cocina.post('/api/produccion').send({ receta_id: recetaId, porciones: 20 }).expect(201)).body;
    });

    test('stocks finales 40 / 95 / 38 / 19.6 / 9.8 y ninguno en alerta', async () => {
      // for…of y no forEach(async): forEach no espera, y las comprobaciones correrían después de la prueba.
      for (const [insumo, , , despues] of ESPERADO_TC15) expect(await stockDe(insumo)).toBeCloseTo(despues, 4);
      expect(produccion.saldos.every((s) => !s.en_alerta)).toBe(true);
    });

    test('5 movimientos PRODUCCION en el kardex, vinculados a la producción y con el saldo correcto', async () => {
      const movimientos = await conexion.todas(`SELECT p.nombre, k.cantidad, k.saldo_resultante FROM movimientos_inventario k
           JOIN productos p ON p.id = k.producto_id
           WHERE k.tipo = 'PRODUCCION' AND k.referencia_tipo = 'PRODUCCION' AND k.referencia_id = $1`, [produccion.produccion.id]);

      expect(movimientos).toHaveLength(5);
      ESPERADO_TC15.forEach(([insumo, , descuento, despues]) => {
        const m = movimientos.find((x) => x.nombre === insumo);
        expect(m.cantidad).toBeCloseTo(descuento, 4);
        expect(m.saldo_resultante).toBeCloseTo(despues, 4);
      });
    });

    test('los reportes del Sprint 3 muestran la producción con las mismas cifras', async () => {
      const admin = await iniciarSesionComo(app, 'admin');
      const ver = async (ruta) => (await admin.get(`/api/reportes/${ruta}`).expect(200)).body.reporte;

      // Sin fechas: el día de hoy, que es cuando se registró.
      const reporteProduccion = await ver('produccion');
      expect(reporteProduccion.sin_registros).toBe(false);
      expect(seccion(reporteProduccion, 'producciones').filas).toEqual([
        expect.objectContaining({ receta: 'Arroz con pollo', porciones: 20, usuario: 'cocina' }),
      ]);
      ESPERADO_TC15.forEach(([insumo, , descuento]) => {
        expect(seccion(reporteProduccion, 'consumo').filas.find((f) => f.insumo === insumo)).toMatchObject({
          cantidad_teorica: descuento,
          cantidad_real: descuento,
          diferencia: 0,
        });
      });

      const kardexPollo = await ver(`kardex?producto_id=${await idDe('Pollo')}`);
      expect(seccion(kardexPollo, 'movimientos').filas.find((f) => f.movimiento === 'Producción')).toMatchObject({ salida: 10, saldo: 40 });

      const inventario = await ver('inventario');
      expect(seccion(inventario, 'existencias').filas.find((f) => f.insumo === 'Pollo')).toMatchObject({ salidas: 10, saldo_final: 40 });
    });

    test('TC-22: el kardex de Pollo se descarga en PDF legible, con la producción y su saldo', async () => {
      const admin = await iniciarSesionComo(app, 'admin');
      const pdf = await admin.get(`/api/reportes/kardex?producto_id=${await idDe('Pollo')}&formato=pdf`).buffer(true).parse(binario);
      expect(pdf.status).toBe(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      const texto = textoDePdf(pdf.body);
      expect(texto).toContain('Kardex de Pollo');
      expect(texto).toContain('Producción');
      expect(texto).toContain('40');
    });

    test('TC-30: el panel muestra la producción del día con sus 20 porciones', async () => {
      const admin = await iniciarSesionComo(app, 'admin');
      const { panel } = (await admin.get('/api/dashboard').expect(200)).body;
      expect(panel.produccion).toMatchObject({ total: 1, total_porciones: 20 });
      expect(panel.produccion.producciones[0]).toMatchObject({ receta: 'Arroz con pollo', porciones: 20, usuario: 'cocina' });
    });

    test('una merma después de la producción sigue cuadrando el kardex (TC-15 + TC-19)', async () => {
      await cocina.post('/api/mermas').send({ producto_id: await idDe('Tomate'), tipo: 'TECNICA', cantidad: 1.5, motivo: 'Cáscaras' }).expect(201);
      expect(await stockDe('Tomate')).toBeCloseTo(36.5, 4);
    });
  });

  // La regla que se revisa después de cada prueba tiene que detectar de verdad una violación.
  describe('la regla del kardex detecta inconsistencias', () => {
    test('stock modificado sin movimiento', async () => {
      await conexion.consulta("UPDATE productos SET stock_actual = 45 WHERE nombre = 'Pollo'");
      expect(await erroresDeKardex()).toEqual([expect.stringContaining('Pollo: stock_actual 45')]);
      await conexion.consulta("UPDATE productos SET stock_actual = 50 WHERE nombre = 'Pollo'");
    });

    test('merma registrada sin su movimiento MERMA', async () => {
      const { id } = await conexion.una(
        "INSERT INTO mermas (producto_id, tipo, cantidad, motivo) VALUES ($1, 'TECNICA', 1, 'Sin kardex') RETURNING id",
        [await idDe('Tomate')]
      );
      expect(await erroresDeKardex()).toEqual([expect.stringContaining(`merma ${id}`)]);
      await conexion.consulta('DELETE FROM mermas WHERE id = $1', [id]);
    });
  });
});
