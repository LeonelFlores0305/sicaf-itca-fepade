// Sprint 5: flujo completo (TC-36) y rendimiento (TC-38, TC-39) contra PostgreSQL.
// TC-34, TC-35 y la medición en la URL desplegada: scripts/verificar-despliegue.js.
// TC-37 (regresión): tests/regresion. TC-40 (UAT): manual, con acta.
const {
  configurarEntornoPrueba,
  reiniciarDatos,
  limpiarEntornoPrueba,
  iniciarSesionComo,
} = require('../helpers/bdPrueba');
const { esperarKardexConsistente } = require('../helpers/kardex');
const { binario, textoDePdf } = require('../helpers/archivos');

configurarEntornoPrueba();

const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');
const { diaLocal } = require('../../src/utils/fechas');

const idDe = async (nombre) => (await conexion.una('SELECT id FROM productos WHERE nombre = $1', [nombre])).id;
const stockDe = async (nombre) => (await conexion.una('SELECT stock_actual FROM productos WHERE nombre = $1', [nombre])).stock_actual;
const seccion = (reporte, id) => reporte.secciones.find((s) => s.id === id);

describe('Sprint 5', () => {
  let app;

  beforeEach(async () => {
    await reiniciarDatos();
    app = createApp();
  });

  afterAll(() => limpiarEntornoPrueba());

  // Cada rol hace su parte, como en la cafetería: el administrador compra, bodega recibe, cocina
  // produce y registra la merma, y el administrador revisa los reportes y el panel.
  describe('TC-36: flujo completo compra → inventario → producción → merma → reporte', () => {
    test('las cifras cuadran en cada paso y el kardex queda consistente', async () => {
      const [admin, bodega, cocina] = await Promise.all(['admin', 'bodega', 'cocina'].map((u) => iniciarSesionComo(app, u)));
      const tomate = await idDe('Tomate');
      const hoy = diaLocal();

      // 1. Compra (RF-13): la requisición pide 20 lb de tomate, pero NO mueve stock.
      const { body: proveedores } = await admin.get('/api/compras/proveedores').expect(200);
      const { body: compra } = await admin
        .post('/api/compras/requisiciones')
        .send({ tipo: 'ESPECIFICA', producto_id: tomate, cantidad: 20, proveedor_id: proveedores.proveedores[0].id })
        .expect(201);
      expect(compra.requisicion.numero_orden).toBe('OC-0001');
      expect(await stockDe('Tomate')).toBe(40);

      // 2. Inventario (RF-04): bodega recibe lo comprado como ENTRADA.
      await bodega
        .post('/api/inventario/entradas')
        .send({ producto_id: tomate, cantidad: 20, observacion: `Recepción ${compra.requisicion.numero_orden}` })
        .expect(201);
      expect(await stockDe('Tomate')).toBe(60);

      // 3. Producción (RF-07): 100 porciones de Ensalada = 15 lb de tomate y 5 lb de sal.
      const ensalada = await conexion.una("SELECT id FROM recetas WHERE nombre = 'Ensalada'");
      await cocina.post('/api/produccion').send({ receta_id: ensalada.id, porciones: 100 }).expect(201);
      expect(await stockDe('Tomate')).toBeCloseTo(45, 4);
      expect(await stockDe('Sal')).toBeCloseTo(5, 4);

      // 4. Merma (RF-09): 2 lb de tomate dañado.
      await cocina.post('/api/mermas').send({ producto_id: tomate, tipo: 'TECNICA', cantidad: 2, motivo: 'Tomate dañado' }).expect(201);
      expect(await stockDe('Tomate')).toBeCloseTo(43, 4);

      // 5. Reportes (RF-11) del día: el kardex del tomate explica cada movimiento.
      const { body: kardex } = await admin.get(`/api/reportes/kardex?producto_id=${tomate}&desde=${hoy}&hasta=${hoy}`).expect(200);
      expect(seccion(kardex.reporte, 'movimientos').filas.map((f) => [f.movimiento, f.entrada, f.salida, f.saldo])).toEqual([
        ['Entrada', 40, null, 40],
        ['Entrada', 20, null, 60],
        ['Producción', null, 15, 45],
        ['Merma', null, 2, 43],
      ]);
      expect(kardex.reporte.resumen.find((r) => r.etiqueta === 'Saldo final').valor).toBe(43);

      const { body: inventario } = await admin.get(`/api/reportes/inventario?desde=${hoy}&hasta=${hoy}`).expect(200);
      expect(seccion(inventario.reporte, 'existencias').filas.find((f) => f.insumo === 'Tomate')).toMatchObject({
        entradas: 60,
        salidas: 17,
        saldo_final: 43,
      });

      const { body: mermas } = await admin.get(`/api/reportes/mermas?desde=${hoy}&hasta=${hoy}`).expect(200);
      expect(seccion(mermas.reporte, 'totales').filas).toEqual([expect.objectContaining({ insumo: 'Tomate', total: 2, registros: 1 })]);

      // 6. Panel (RF-14): la producción del día aparece con sus porciones.
      const { body: panel } = await admin.get('/api/dashboard').expect(200);
      expect(panel.panel.produccion).toMatchObject({ total: 1, total_porciones: 100 });

      await esperarKardexConsistente();
    });
  });

  // Rendimiento (RNF-02) con un volumen mayor al del seed. Mide la API completa (HTTP + BD + armado),
  // en local. En la URL desplegada lo mide scripts/verificar-despliegue.js.
  describe('rendimiento con volumen', () => {
    const INSUMOS = 300;
    const MOVIMIENTOS = 2000;

    beforeEach(async () => {
      // 300 insumos con su saldo inicial en el kardex.
      await conexion.consulta(
        `WITH nuevos AS (
           INSERT INTO productos (nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo)
           SELECT 'Insumo ' || n, 'Libra', 'Familia ' || (n % 10), 100, 100, 10 FROM generate_series(1, $1) AS n
           RETURNING id)
         INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, observacion)
         SELECT id, 'ENTRADA', 1, 100, 100, 'SALDO_INICIAL', 'Saldo inicial' FROM nuevos`,
        [INSUMOS]
      );
      // Un kardex largo para el PDF: 2000 entradas de 1 lb sobre el pollo (50 → 2050).
      const pollo = await idDe('Pollo');
      await conexion.consulta(
        `INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante, observacion)
         SELECT $1, 'ENTRADA', 1, 1, 50 + n, 'Carga de rendimiento' FROM generate_series(1, $2) AS n ORDER BY n`,
        [pollo, MOVIMIENTOS]
      );
      await conexion.consulta('UPDATE productos SET stock_actual = $1 WHERE id = $2', [50 + MOVIMIENTOS, pollo]);
    });

    afterEach(() => esperarKardexConsistente());

    const medir = async (peticion) => {
      const inicio = performance.now();
      const respuesta = await peticion;
      return { respuesta, ms: performance.now() - inicio };
    };

    test(`TC-38: el listado de inventario (${INSUMOS + 5} insumos) responde en ≤ 2 s`, async () => {
      const bodega = await iniciarSesionComo(app, 'bodega');
      for (const ruta of ['/api/inventario', '/api/productos']) {
        const { respuesta, ms } = await medir(bodega.get(ruta));
        expect(respuesta.status).toBe(200);
        expect(respuesta.body.productos).toHaveLength(INSUMOS + 5);
        expect(ms).toBeLessThanOrEqual(2000);
      }
    });

    test(`TC-39: el PDF del kardex (${MOVIMIENTOS + 1} movimientos) se genera en ≤ 5 s`, async () => {
      const admin = await iniciarSesionComo(app, 'admin');
      const pollo = await idDe('Pollo');
      const hoy = diaLocal();
      const { respuesta, ms } = await medir(
        admin.get(`/api/reportes/kardex?producto_id=${pollo}&desde=${hoy}&hasta=${hoy}&formato=pdf`).buffer(true).parse(binario)
      );
      expect(respuesta.status).toBe(200);
      expect(respuesta.headers['content-type']).toMatch(/application\/pdf/);
      expect(textoDePdf(respuesta.body)).toContain('Kardex de Pollo');
      expect(ms).toBeLessThanOrEqual(5000);
    });

    test('TC-39: el Excel del reporte de inventario se genera en ≤ 5 s', async () => {
      const admin = await iniciarSesionComo(app, 'admin');
      const hoy = diaLocal();
      const { respuesta, ms } = await medir(
        admin.get(`/api/reportes/inventario?desde=${hoy}&hasta=${hoy}&formato=xlsx`).buffer(true).parse(binario)
      );
      expect(respuesta.status).toBe(200);
      expect(respuesta.body.length).toBeGreaterThan(0);
      expect(ms).toBeLessThanOrEqual(5000);
    });
  });
});
