const {
  configurarEntornoPrueba,
  reiniciarDatos,
  limpiarEntornoPrueba,
  iniciarSesionComo,
} = require('../helpers/bdPrueba');
const { esperarKardexConsistente } = require('../helpers/kardex');
const { binario, textoDePdf, paginasDePdf } = require('../helpers/archivos');

configurarEntornoPrueba();

const ExcelJS = require('exceljs');
const request = require('supertest');
const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');
const recetaService = require('../../src/services/recetaService');

const RUTA = '/api/reportes';
const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const idDe = async (nombre) => (await conexion.una('SELECT id FROM productos WHERE nombre = $1', [nombre])).id;
const ultimoMovimiento = async () => (await conexion.una('SELECT MAX(id) AS id FROM movimientos_inventario')).id;
const fecharMovimientosDesde = async (desdeId, fecha) =>
  await conexion.consulta('UPDATE movimientos_inventario SET fecha = $1 WHERE id > $2', [fecha, desdeId]);
const camposConError = (respuesta) => respuesta.body.error.details.map((d) => d.campo);
const seccion = (reporte, id) => reporte.secciones.find((s) => s.id === id);

/*
 * Historia de octubre de 2026, registrada por la API (con sus movimientos de kardex) y luego
 * fechada. Las horas son UTC (15:00 = 09:00 en Santa Tecla). Pollo:
 *   01-oct saldo inicial 50 · 10-oct entrada +20 (70) · 15-oct producción 20 porciones −10 (60)
 *   20-oct merma técnica −2 (58) · 22-oct mermas de Tomate · 25-oct salida −5 (53)
 */
async function cargarOctubre(admin) {
  await conexion.consulta("UPDATE movimientos_inventario SET fecha = '2026-10-01 15:00:00'");

  let marca = await ultimoMovimiento();
  await admin.post('/api/inventario/entradas').send({ producto_id: await idDe('Pollo'), cantidad: 20 }).expect(201);
  await fecharMovimientosDesde(marca, '2026-10-10 15:00:00');

  const recetaId = (await recetaService.crear({
    nombre: 'Arroz con pollo',
    ingredientes: [
      { producto_id: await idDe('Pollo'), cantidad_por_porcion: 0.5 },
      { producto_id: await idDe('Arroz'), cantidad_por_porcion: 0.25 },
      { producto_id: await idDe('Tomate'), cantidad_por_porcion: 0.1 },
      { producto_id: await idDe('Aceite'), cantidad_por_porcion: 0.02 },
      { producto_id: await idDe('Sal'), cantidad_por_porcion: 0.01 },
    ],
  })).id;
  marca = await ultimoMovimiento();
  const { body } = await admin.post('/api/produccion').send({ receta_id: recetaId, porciones: 20 }).expect(201);
  await conexion.consulta("UPDATE producciones SET fecha = '2026-10-15 15:00:00' WHERE id = $1", [body.produccion.id]);
  await fecharMovimientosDesde(marca, '2026-10-15 15:00:00');

  marca = await ultimoMovimiento();
  await admin.post('/api/mermas').send({ producto_id: await idDe('Pollo'), tipo: 'TECNICA', cantidad: 2, motivo: 'Recortes de piel' }).expect(201);
  await conexion.consulta("UPDATE mermas SET fecha = '2026-10-20 15:00:00'");
  await fecharMovimientosDesde(marca, '2026-10-20 15:00:00');

  marca = await ultimoMovimiento();
  for (const [tipo, cantidad, motivo] of [
    ['TECNICA', 0.1, 'Cáscaras'],
    ['TECNICA', 0.2, 'Semillas'],
    ['FACTOR_HUMANO', 0.4, 'Se cayó al piso'],
  ]) {
    await admin.post('/api/mermas').send({ producto_id: await idDe('Tomate'), tipo, cantidad, motivo }).expect(201);
  }
  await conexion.consulta("UPDATE mermas SET fecha = '2026-10-22 15:00:00' WHERE fecha <> '2026-10-20 15:00:00'");
  await fecharMovimientosDesde(marca, '2026-10-22 15:00:00');

  marca = await ultimoMovimiento();
  await admin.post('/api/inventario/salidas').send({ producto_id: await idDe('Pollo'), cantidad: 5 }).expect(201);
  await fecharMovimientosDesde(marca, '2026-10-25 15:00:00');
}

describe('reportes (RF-11, RF-12)', () => {
  let app;
  let admin;

  const reporte = async (tipo, consulta) => (await admin.get(`${RUTA}/${tipo}?${consulta}`).expect(200)).body.reporte;
  const descargar = (agente, tipo, consulta) => agente.get(`${RUTA}/${tipo}?${consulta}`).buffer(true).parse(binario);

  beforeEach(async () => {
    await reiniciarDatos();
    app = createApp();
    admin = await iniciarSesionComo(app, 'admin');
    await cargarOctubre(admin);
  });

  afterEach(async () => await esperarKardexConsistente());

  afterAll(async () => await limpiarEntornoPrueba());

  describe('inventario', () => {
    test('saldo inicial, entradas, salidas y saldo final de cada insumo en el período', async () => {
      const { filas } = seccion(await reporte('inventario', 'desde=2026-10-11&hasta=2026-10-20'), 'existencias');
      const pollo = filas.find((f) => f.insumo === 'Pollo');

      expect(pollo).toMatchObject({ unidad: 'Libra', saldo_inicial: 70, entradas: 0, salidas: 12, saldo_final: 58, estado: 'Suficiente' });
      filas.forEach((f) => expect(f.saldo_inicial + f.entradas - f.salidas).toBeCloseTo(f.saldo_final, 4));
    });

    test('al cierre del mes el saldo final de cada insumo es su stock actual', async () => {
      const { filas } = seccion(await reporte('inventario', 'desde=2026-10-01&hasta=2026-10-31'), 'existencias');
      const stock = Object.fromEntries((await conexion.todas('SELECT nombre, stock_actual FROM productos')).map((p) => [p.nombre, p.stock_actual]));

      expect(filas.map((f) => f.insumo)).toEqual(['Aceite', 'Arroz', 'Pollo', 'Sal', 'Tomate']);
      filas.forEach((f) => expect(f.saldo_final).toBeCloseTo(stock[f.insumo], 4));
      expect(filas.find((f) => f.insumo === 'Pollo')).toMatchObject({ saldo_inicial: 0, entradas: 70, salidas: 17, saldo_final: 53 });
    });

    test('marca "Bajo mínimo" según el saldo al cierre', async () => {
      await admin.post('/api/inventario/salidas').send({ producto_id: await idDe('Sal'), cantidad: 7 }).expect(201);
      const hoy = (await admin.get(`${RUTA}/inventario`).expect(200)).body.reporte;
      expect(seccion(hoy, 'existencias').filas.find((f) => f.insumo === 'Sal').estado).toBe('Bajo mínimo');
      expect(hoy.resumen).toContainEqual({ etiqueta: 'Bajo el mínimo al cierre', valor: 1 });
    });
  });

  describe('kardex', () => {
    test('movimientos del período con saldo anterior y final', async () => {
      const kardex = await reporte('kardex', `producto_id=${await idDe('Pollo')}&desde=2026-10-11&hasta=2026-10-20`);

      expect(kardex.titulo).toBe('Kardex de Pollo');
      expect(seccion(kardex, 'movimientos').filas.map((f) => [f.movimiento, f.entrada, f.salida, f.saldo])).toEqual([
        ['Producción', null, 10, 60],
        ['Merma', null, 2, 58],
      ]);
      expect(kardex.resumen.map((r) => [r.etiqueta, r.valor])).toEqual([
        ['Saldo inicial', 70],
        ['Entradas', 0],
        ['Salidas', 12],
        ['Saldo final', 58],
      ]);
    });

    test('sin insumo → 422; insumo inexistente → 404', async () => {
      const sinInsumo = await admin.get(`${RUTA}/kardex?desde=2026-10-01`);
      expect(sinInsumo.status).toBe(422);
      expect(camposConError(sinInsumo)).toEqual(['producto_id']);
      expect((await admin.get(`${RUTA}/kardex?producto_id=9999`)).status).toBe(404);
    });
  });

  describe('producción y mermas', () => {
    test('producción: las del período y el consumo teórico contra real por insumo', async () => {
      const produccion = await reporte('produccion', 'desde=2026-10-15&hasta=2026-10-15');

      expect(seccion(produccion, 'producciones').filas).toEqual([
        expect.objectContaining({ receta: 'Arroz con pollo', porciones: 20, usuario: 'admin', ingredientes_con_diferencia: 0 }),
      ]);
      expect(seccion(produccion, 'consumo').filas.find((f) => f.insumo === 'Pollo')).toMatchObject({
        cantidad_teorica: 10,
        cantidad_real: 10,
        diferencia: 0,
        desviacion_pct: 0,
      });
      expect(produccion.resumen).toEqual([
        { etiqueta: 'Producciones', valor: 1 },
        { etiqueta: 'Porciones', valor: 20 },
      ]);
    });

    test('mermas: detalle y total por insumo', async () => {
      const mermas = await reporte('mermas', 'desde=2026-10-01&hasta=2026-10-31');
      expect(seccion(mermas, 'mermas').filas.map((f) => [f.tipo, f.insumo, f.cantidad, f.motivo])).toEqual([
        ['Técnica', 'Pollo', 2, 'Recortes de piel'],
        ['Técnica', 'Tomate', 0.1, 'Cáscaras'],
        ['Técnica', 'Tomate', 0.2, 'Semillas'],
        ['Factor humano', 'Tomate', 0.4, 'Se cayó al piso'],
      ]);
    });
  });

  describe('TC-22: kardex en PDF descargable y legible', () => {
    test('se descarga como PDF con el contenido del kardex', async () => {
      const respuesta = await descargar(admin, 'kardex', `producto_id=${await idDe('Pollo')}&desde=2026-10-01&hasta=2026-10-31&formato=pdf`);

      expect(respuesta.status).toBe(200);
      expect(respuesta.headers['content-type']).toBe('application/pdf');
      expect(respuesta.headers['content-disposition']).toBe('attachment; filename="sicaf-kardex-pollo-2026-10-01-2026-10-31.pdf"');
      const pdf = respuesta.body;
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdf.subarray(-6).toString()).toMatch(/%%EOF/);

      const texto = textoDePdf(pdf);
      ['Kardex de Pollo', 'Período: 01/10/2026', 'Unidad: Libra', 'Saldo inicial: 0 Libra', 'Saldo final: 53 Libra',
        'Movimientos', 'Entrada', 'Producción', 'Merma', 'Salida', 'Arroz con pollo · 20 porciones', 'Técnica: Recortes de piel',
        'Página 1 de 1', 'SICAF'].forEach((esperado) => expect(texto).toContain(esperado));
    });

    test('un kardex largo pasa a varias páginas y numera cada una', async () => {
      for (let i = 0; i < 45; i += 1) {
        await admin.post('/api/inventario/entradas').send({ producto_id: await idDe('Arroz'), cantidad: 1 }).expect(201);
      }
      const { body } = await descargar(admin, 'kardex', `producto_id=${await idDe('Arroz')}&formato=pdf`);
      const paginas = paginasDePdf(body);
      expect(paginas).toBeGreaterThan(1);
      expect(textoDePdf(body)).toContain(`Página ${paginas} de ${paginas}`);
    });

    test('un error de validación sigue respondiendo JSON, no un PDF roto', async () => {
      const respuesta = await admin.get(`${RUTA}/kardex?producto_id=9999&formato=pdf`);
      expect(respuesta.status).toBe(404);
      expect(respuesta.headers['content-type']).toMatch(/application\/json/);
    });
  });

  describe('TC-23: producción en Excel con datos correctos', () => {
    test('una hoja por sección, cifras numéricas iguales a la BD', async () => {
      const respuesta = await descargar(admin, 'produccion', 'desde=2026-10-01&hasta=2026-10-31&formato=xlsx');

      expect(respuesta.status).toBe(200);
      expect(respuesta.headers['content-type']).toBe(TIPO_XLSX);
      expect(respuesta.headers['content-disposition']).toBe('attachment; filename="sicaf-produccion-2026-10-01-2026-10-31.xlsx"');

      const libro = new ExcelJS.Workbook();
      await libro.xlsx.load(respuesta.body);
      expect(libro.worksheets.map((h) => h.name)).toEqual(['Producciones', 'Consumo por insumo']);

      const filasDe = (hoja) => {
        const valores = [];
        hoja.eachRow((fila) => valores.push(fila.values.slice(1)));
        return valores;
      };
      const producciones = filasDe(libro.getWorksheet('Producciones'));
      expect(producciones[0]).toEqual(['Reporte de producción']);
      const encabezado = producciones.findIndex((f) => f[0] === 'Fecha');
      expect(producciones[encabezado]).toEqual(['Fecha', 'Receta', 'Porciones', 'Registró', 'Ingredientes con diferencia']);
      // 15-oct 15:00 UTC = 09:00 en Santa Tecla.
      expect(producciones[encabezado + 1]).toEqual(['15/10/2026, 09:00', 'Arroz con pollo', 20, 'admin', 0]);

      const consumo = filasDe(libro.getWorksheet('Consumo por insumo'));
      const fila = (insumo) => consumo.find((f) => f[0] === insumo);
      const enBd = await conexion.una('SELECT ROUND(SUM(cantidad_teorica)::numeric, 4)::float8 AS t, ROUND(SUM(cantidad_real)::numeric, 4)::float8 AS r FROM produccion_detalle WHERE producto_id = $1', [await idDe('Aceite')]);
      expect(fila('Aceite')).toEqual(['Aceite', 'Litro', enBd.t, enBd.r, 0, 0]);
      expect(fila('Pollo')).toEqual(['Pollo', 'Libra', 10, 10, 0, 0]);
      expect(typeof fila('Pollo')[2]).toBe('number');
    });

    test('los otros tres reportes también se exportan a Excel', async () => {
      for (const [tipo, consulta] of [
        ['inventario', ''],
        ['kardex', `producto_id=${await idDe('Pollo')}&`],
        ['mermas', ''],
      ]) {
        const respuesta = await descargar(admin, tipo, `${consulta}desde=2026-10-01&hasta=2026-10-31&formato=xlsx`);
        expect(respuesta.status).toBe(200);
        const libro = new ExcelJS.Workbook();
        await libro.xlsx.load(respuesta.body);
        expect(libro.worksheets.length).toBeGreaterThan(0);
      }
    });
  });

  describe('TC-24: el filtro desde–hasta funciona en todos los reportes', () => {
    // 14–16 de octubre: solo ocurrió la producción del 15.
    const RANGO = 'desde=2026-10-14&hasta=2026-10-16';

    test.each([
      ['inventario', (r) => expect(seccion(r, 'existencias').filas.find((f) => f.insumo === 'Pollo')).toMatchObject({ saldo_inicial: 70, salidas: 10, entradas: 0, saldo_final: 60 })],
      ['kardex', (r) => expect(seccion(r, 'movimientos').filas.map((f) => f.movimiento)).toEqual(['Producción'])],
      ['produccion', (r) => expect(seccion(r, 'producciones').filas).toHaveLength(1)],
      ['mermas', (r) => expect(seccion(r, 'mermas').filas).toHaveLength(0)],
    ])('%s', async (tipo, comprobar) => {
      const extra = tipo === 'kardex' ? `producto_id=${await idDe('Pollo')}&` : '';
      const datos = await reporte(tipo, `${extra}${RANGO}`);
      expect(datos).toMatchObject({ desde: '2026-10-14', hasta: '2026-10-16', periodo: '14/10/2026 – 16/10/2026' });
      comprobar(datos);
    });

    test('los extremos son inclusivos: el día 20 entra en "hasta=2026-10-20"', async () => {
      expect(seccion(await reporte('mermas', 'desde=2026-10-20&hasta=2026-10-20'), 'mermas').filas).toHaveLength(1);
      expect(seccion(await reporte('mermas', 'desde=2026-10-21&hasta=2026-10-21'), 'mermas').filas).toHaveLength(0);
    });
  });

  describe('TC-25: un rango sin datos dice "sin registros" y no falla', () => {
    // Enero de 2020: antes de que existiera cualquier insumo o movimiento.
    const VACIO = 'desde=2020-01-01&hasta=2020-01-31';
    const SIN_REGISTROS = 'Sin registros en el período';
    const consultaVacia = async (tipo) => `${tipo === 'kardex' ? `producto_id=${await idDe('Pollo')}&` : ''}${VACIO}`;
    const TIPOS = ['inventario', 'kardex', 'produccion', 'mermas'];

    test.each(TIPOS)('%s en JSON: 200, secciones vacías y el aviso declarado una vez', async (tipo) => {
      const datos = await reporte(tipo, await consultaVacia(tipo));
      expect(datos).toMatchObject({ sin_registros: true, mensaje: SIN_REGISTROS, desde: '2020-01-01', hasta: '2020-01-31' });
      datos.secciones.forEach((s) => {
        expect(s.filas).toEqual([]);
        expect(s.vacio).toBe(SIN_REGISTROS);
      });
    });

    test('inventario: un insumo que aún no existía no aparece ni se marca "Bajo mínimo" (defecto corregido)', async () => {
      const datos = await reporte('inventario', VACIO);
      expect(datos.resumen).toEqual([
        { etiqueta: 'Insumos', valor: 0 },
        { etiqueta: 'Bajo el mínimo al cierre', valor: 0 },
      ]);
    });

    test('inventario: un período sin movimientos pero con existencias NO es vacío', async () => {
      // 26–31 oct: no hubo movimientos, pero los insumos existían con el saldo del 25.
      const datos = await reporte('inventario', 'desde=2026-10-26&hasta=2026-10-31');
      expect(datos).toMatchObject({ sin_registros: false, mensaje: null });
      expect(seccion(datos, 'existencias').filas.find((f) => f.insumo === 'Pollo')).toMatchObject({
        saldo_inicial: 53, entradas: 0, salidas: 0, saldo_final: 53, estado: 'Suficiente',
      });
    });

    test('kardex sin movimientos en el período: arrastra el saldo anterior en el resumen', async () => {
      const datos = await reporte('kardex', `producto_id=${await idDe('Pollo')}&desde=2026-10-26&hasta=2026-10-31`);
      expect(datos).toMatchObject({ sin_registros: true, mensaje: SIN_REGISTROS });
      expect(datos.resumen.map((r) => r.valor)).toEqual([53, 0, 0, 53]);
    });

    test('un reporte con datos no lleva el aviso', async () => {
      expect(await reporte('mermas', 'desde=2026-10-01&hasta=2026-10-31')).toMatchObject({ sin_registros: false, mensaje: null });
    });

    test.each(TIPOS)('%s en PDF: se descarga y dice "sin registros"', async (tipo) => {
      const pdf = await descargar(admin, tipo, `${await consultaVacia(tipo)}&formato=pdf`);
      expect(pdf.status).toBe(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
      expect(textoDePdf(pdf.body)).toContain(SIN_REGISTROS);
    });

    test.each(TIPOS)('%s en Excel: se descarga y cada hoja dice "sin registros"', async (tipo) => {
      const xlsx = await descargar(admin, tipo, `${await consultaVacia(tipo)}&formato=xlsx`);
      expect(xlsx.status).toBe(200);
      expect(xlsx.headers['content-type']).toBe(TIPO_XLSX);
      const libro = new ExcelJS.Workbook();
      await libro.xlsx.load(xlsx.body);
      expect(libro.worksheets.length).toBeGreaterThan(0);
      libro.worksheets.forEach((hoja) => {
        const textos = [];
        hoja.eachRow((fila) => textos.push(...fila.values.slice(1)));
        expect(textos).toContain(SIN_REGISTROS);
      });
    });
  });

  describe('TC-26: el total de mermas del reporte coincide con la BD', () => {
    test('totales por insumo y tipo iguales a SUM en SQL, y a la suma de sus filas', async () => {
      const mermas = await reporte('mermas', 'desde=2026-10-01&hasta=2026-10-31');
      const totales = seccion(mermas, 'totales').filas;
      const enBd = await conexion.todas(`SELECT p.nombre AS insumo, ROUND(SUM(m.cantidad)::numeric, 4)::float8 AS total
           FROM mermas m JOIN productos p ON p.id = m.producto_id GROUP BY m.producto_id, p.nombre ORDER BY p.nombre`);

      expect(totales.map((t) => ({ insumo: t.insumo, total: t.total }))).toEqual(enBd);
      expect(totales.find((t) => t.insumo === 'Tomate')).toMatchObject({ tecnica: 0.3, factor_humano: 0.4, total: 0.7, registros: 3 });
      const filas = seccion(mermas, 'mermas').filas;
      totales.forEach((t) => {
        const suma = filas.filter((f) => f.insumo === t.insumo).reduce((s, f) => s + f.cantidad, 0);
        expect(suma).toBeCloseTo(t.total, 4);
      });
      // Y coincide con lo que el kardex descontó como MERMA.
      const enKardex = (await conexion.una("SELECT ROUND(SUM(cantidad)::numeric, 4)::float8 AS t FROM movimientos_inventario WHERE tipo = 'MERMA'")).t;
      expect(totales.reduce((s, t) => s + t.total, 0)).toBeCloseTo(enKardex, 4);
    });
  });

  describe('validación', () => {
    test.each([
      ['reporte desconocido', '/ventas', 'tipo'],
      ['formato no soportado', '/mermas?formato=csv', 'formato'],
      ['hasta antes que desde', '/mermas?desde=2026-10-02&hasta=2026-10-01', 'hasta'],
      ['insumo no numérico', '/kardex?producto_id=pollo', 'producto_id'],
    ])('%s → 422', async (caso, ruta, campo) => {
      const respuesta = await admin.get(`${RUTA}${ruta}`);
      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toEqual([campo]);
    });
  });

  describe('permisos del módulo (RF-02: reportes)', () => {
    test.each([
      ['admin', 200],
      ['bodega', 200],
      ['cocina', 403],
      ['caja', 403],
    ])('%s → %i en JSON, PDF y Excel', async (username, esperado) => {
      const agente = await iniciarSesionComo(app, username);
      for (const formato of ['json', 'pdf', 'xlsx']) {
        expect((await descargar(agente, 'mermas', `formato=${formato}`)).status).toBe(esperado);
      }
    });

    test('sin sesión → 401', async () => {
      expect((await request(app).get(`${RUTA}/inventario?formato=pdf`)).status).toBe(401);
    });
  });
});
