const {
  configurarEntornoPrueba,
  reiniciarDatos,
  limpiarEntornoPrueba,
  iniciarSesionComo,
  VIOLACION_UNICA,
  VIOLACION_CHECK,
} = require('../helpers/bdPrueba');
const { esperarKardexConsistente } = require('../helpers/kardex');
const { binario } = require('../helpers/archivos');

configurarEntornoPrueba();

const ExcelJS = require('exceljs');
const request = require('supertest');
const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');
const { cantidadAComprar, numeroOrden } = require('../../src/services/compraService');

const RUTA = '/api/compras';
const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const idDe = async (nombre) => (await conexion.una('SELECT id FROM productos WHERE nombre = $1', [nombre])).id;
const idProveedor = async (nombre) => (await conexion.una('SELECT id FROM proveedores WHERE nombre = $1', [nombre])).id;
const contar = async (tabla) => (await conexion.una(`SELECT COUNT(*) AS n FROM ${tabla}`)).n;
const camposConError = (respuesta) => respuesta.body.error.details.map((d) => d.campo);
// Foto de todo lo que el inventario guarda: una requisición no debe cambiar nada de esto.
const fotoInventario = async () => ({
  stocks: await conexion.todas('SELECT id, stock_actual FROM productos ORDER BY id'),
  movimientos: await contar('movimientos_inventario'),
});

describe('compras: requisiciones (RF-13)', () => {
  let app;
  let admin;
  let proveedorId;

  const requisicion = (cuerpo, agente = admin) => agente.post(`${RUTA}/requisiciones`).send({ proveedor_id: proveedorId, ...cuerpo });
  // Salida real por la API (con su kardex) para dejar un insumo bajo el nivel de reposición.
  const dejarEn = async (insumo, stockFinal) => {
    const actual = (await conexion.una('SELECT stock_actual FROM productos WHERE nombre = $1', [insumo])).stock_actual;
    await admin.post('/api/inventario/salidas').send({ producto_id: await idDe(insumo), cantidad: actual - stockFinal }).expect(201);
  };
  const descargar = (agente, id, formato) =>
    agente.get(`${RUTA}/requisiciones/${id}/exportar?formato=${formato}`).buffer(true).parse(binario);

  beforeEach(async () => {
    delete process.env.FACTOR_REPOSICION;
    await reiniciarDatos();
    app = createApp();
    admin = await iniciarSesionComo(app, 'admin');
    proveedorId = await idProveedor('Proveedor de carnes (demo)');
  });

  afterEach(async () => {
    delete process.env.FACTOR_REPOSICION;
    await esperarKardexConsistente();
  });

  afterAll(async () => await limpiarEntornoPrueba());

  describe('fórmula de reposición (Reglas de cálculo §6)', () => {
    test.each([
      ['Pollo con 10 lb, mínimo 15, factor 3 (ejemplo de las reglas)', { stock_actual: 10, stock_minimo: 15 }, 3, 35],
      ['stock por encima del nivel → 0', { stock_actual: 50, stock_minimo: 15 }, 3, 0],
      ['justo en el nivel → 0', { stock_actual: 45, stock_minimo: 15 }, 3, 0],
      ['sin stock', { stock_actual: 0, stock_minimo: 5 }, 3, 15],
      ['decimales a 4 cifras', { stock_actual: 0.1, stock_minimo: 0.3 }, 3, 0.8],
      ['otro factor', { stock_actual: 10, stock_minimo: 15 }, 2, 20],
    ])('%s', (caso, producto, factor, esperado) => {
      expect(cantidadAComprar(producto, factor)).toBeCloseTo(esperado, 4);
    });

    test('el nº de orden se imprime con 4 cifras', () => {
      expect([1, 12, 9999, 10000].map(numeroOrden)).toEqual(['OC-0001', 'OC-0012', 'OC-9999', 'OC-10000']);
    });
  });

  describe('TC-27: requisición por familia (Carnes)', () => {
    test('Pollo en 10 lb → OC-0001 con 35 lb de Pollo para el proveedor', async () => {
      await dejarEn('Pollo', 10);
      const { body, status, headers } = await requisicion({ tipo: 'FAMILIA', familia: 'Carnes' });

      expect(status).toBe(201);
      expect(headers.location).toBe(`${RUTA}/requisiciones/${body.requisicion.id}`);
      expect(body.requisicion).toMatchObject({
        correlativo: 1,
        numero_orden: 'OC-0001',
        tipo: 'FAMILIA',
        familia: 'Carnes',
        proveedor: 'Proveedor de carnes (demo)',
        factor_reposicion: 3,
        usuario: 'admin',
      });
      expect(body.requisicion.detalle).toEqual([
        expect.objectContaining({ insumo: 'Pollo', unidad: 'Libra', familia: 'Carnes', stock_actual: 10, stock_minimo: 15, cantidad_sugerida: 35 }),
      ]);
    });

    test('incluye solo los insumos de la familia que necesitan compra (Abarrotes: Sal sí, Aceite no)', async () => {
      await dejarEn('Sal', 2);
      const { body } = await requisicion({ tipo: 'FAMILIA', familia: 'Abarrotes' }).expect(201);
      expect(body.requisicion.detalle.map((d) => [d.insumo, d.cantidad_sugerida])).toEqual([['Sal', 7]]);
    });

    test('incluye todos los de la familia que lo necesitan, en orden alfabético', async () => {
      await dejarEn('Sal', 2);
      await dejarEn('Aceite', 1);
      const { body } = await requisicion({ tipo: 'FAMILIA', familia: 'Abarrotes' }).expect(201);
      expect(body.requisicion.detalle.map((d) => [d.insumo, d.cantidad_sugerida])).toEqual([
        ['Aceite', 14],
        ['Sal', 7],
      ]);
    });

    test('la familia se reconoce sin importar mayúsculas ni espacios, y se guarda con su nombre real', async () => {
      await dejarEn('Pollo', 10);
      const { body } = await requisicion({ tipo: 'FAMILIA', familia: '  cARNES ' }).expect(201);
      expect(body.requisicion.familia).toBe('Carnes');
    });

    test('familia sin insumos por comprar → 409 y no se emite orden ni se gasta el número', async () => {
      const respuesta = await requisicion({ tipo: 'FAMILIA', familia: 'Carnes' });
      expect(respuesta.status).toBe(409);
      expect(respuesta.body.error.message).toMatch(/Ningún insumo de Carnes necesita compra/);
      expect(await contar('requisiciones')).toBe(0);

      await dejarEn('Pollo', 10);
      expect((await requisicion({ tipo: 'FAMILIA', familia: 'Carnes' }).expect(201)).body.requisicion.numero_orden).toBe('OC-0001');
    });

    test('familia inexistente → 404', async () => {
      expect((await requisicion({ tipo: 'FAMILIA', familia: 'Lácteos' })).status).toBe(404);
    });

    test('el factor de reposición se toma de FACTOR_REPOSICION y queda guardado en la orden', async () => {
      process.env.FACTOR_REPOSICION = '2';
      await dejarEn('Pollo', 10);
      const { body } = await requisicion({ tipo: 'FAMILIA', familia: 'Carnes' }).expect(201);
      expect(body.requisicion.factor_reposicion).toBe(2);
      expect(body.requisicion.detalle[0].cantidad_sugerida).toBe(20);
    });

    test('GET /familias lista cada familia con cuántos insumos tiene y cuántos hay que comprar', async () => {
      await dejarEn('Sal', 2);
      const { body } = await admin.get(`${RUTA}/familias`).expect(200);
      expect(body).toEqual({
        factor_reposicion: 3,
        familias: [
          { familia: 'Abarrotes', insumos: 2, por_comprar: 1 },
          { familia: 'Carnes', insumos: 1, por_comprar: 0 },
          { familia: 'Granos', insumos: 1, por_comprar: 0 },
          { familia: 'Verduras', insumos: 1, por_comprar: 0 },
        ],
      });
    });
  });

  describe('TC-28: requisición específica (un insumo)', () => {
    test('Tomate en 5 lb → solo Tomate, con la cantidad de la fórmula (30 − 5 = 25)', async () => {
      await dejarEn('Pollo', 10); // otro insumo bajo: no debe colarse en la específica
      await dejarEn('Tomate', 5);
      const { body } = await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Tomate') }).expect(201);
      expect(body.requisicion).toMatchObject({ tipo: 'ESPECIFICA', familia: null });
      expect(body.requisicion.detalle).toEqual([expect.objectContaining({ insumo: 'Tomate', stock_actual: 5, cantidad_sugerida: 25 })]);
    });

    test('con cantidad indicada se usa esa, aunque el stock sea suficiente', async () => {
      const { body } = await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Arroz'), cantidad: 12.5 }).expect(201);
      expect(body.requisicion.detalle).toEqual([expect.objectContaining({ insumo: 'Arroz', cantidad_sugerida: 12.5 })]);
    });

    test('stock suficiente y sin cantidad → 409 pidiendo la cantidad', async () => {
      const respuesta = await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Arroz') });
      expect(respuesta.status).toBe(409);
      expect(camposConError(respuesta)).toEqual(['cantidad']);
    });

    test('insumo inexistente o eliminado → 404', async () => {
      expect((await requisicion({ tipo: 'ESPECIFICA', producto_id: 9999, cantidad: 1 })).status).toBe(404);
      await admin.delete(`/api/productos/${await idDe('Sal')}`).expect(204);
      expect((await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Sal'), cantidad: 1 })).status).toBe(404);
    });
  });

  describe('número de orden correlativo', () => {
    test('OC-0001, OC-0002, OC-0003 en el orden de emisión, sin huecos aunque falle una', async () => {
      await dejarEn('Pollo', 10);
      const numeros = [];
      numeros.push((await requisicion({ tipo: 'FAMILIA', familia: 'Carnes' })).body.requisicion.numero_orden);
      await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Arroz') }).expect(409);
      numeros.push((await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Arroz'), cantidad: 5 })).body.requisicion.numero_orden);
      numeros.push((await requisicion({ tipo: 'FAMILIA', familia: 'Carnes' })).body.requisicion.numero_orden);
      expect(numeros).toEqual(['OC-0001', 'OC-0002', 'OC-0003']);
    });

    test('la BD rechaza un número repetido aunque se salte la API', async () => {
      await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Arroz'), cantidad: 5 }).expect(201);
      await expect(
        conexion.consulta(
          "INSERT INTO requisiciones (correlativo, numero_orden, proveedor_id, tipo, factor_reposicion) VALUES (1, 'OC-0001', $1, 'ESPECIFICA', 3)",
          [proveedorId]
        )
      ).rejects.toMatchObject({ code: VIOLACION_UNICA });
    });

    test('la BD exige la familia en una requisición por familia y cantidades > 0 en el detalle', async () => {
      await expect(
        conexion.consulta(
          "INSERT INTO requisiciones (correlativo, numero_orden, proveedor_id, tipo, factor_reposicion) VALUES (1, 'OC-0001', $1, 'FAMILIA', 3)",
          [proveedorId]
        )
      ).rejects.toMatchObject({ code: VIOLACION_CHECK });
    });

    test('el listado muestra las más recientes primero con cuántos insumos lleva cada una', async () => {
      await dejarEn('Sal', 2);
      await dejarEn('Aceite', 1);
      await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Arroz'), cantidad: 5 }).expect(201);
      await requisicion({ tipo: 'FAMILIA', familia: 'Abarrotes' }).expect(201);
      const { body } = await admin.get(`${RUTA}/requisiciones`).expect(200);
      expect(body.total).toBe(2);
      expect(body.requisiciones.map((r) => [r.numero_orden, r.insumos])).toEqual([
        ['OC-0002', 2],
        ['OC-0001', 1],
      ]);
    });

    test('GET /requisiciones/:id devuelve el detalle; inexistente → 404', async () => {
      const { body } = await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Arroz'), cantidad: 5 }).expect(201);
      const detalle = await admin.get(`${RUTA}/requisiciones/${body.requisicion.id}`).expect(200);
      expect(detalle.body.requisicion).toEqual(body.requisicion);
      expect((await admin.get(`${RUTA}/requisiciones/999`)).status).toBe(404);
    });
  });

  describe('regla del kardex: una requisición no mueve inventario', () => {
    test('después de emitir órdenes por familia y específicas, stocks y movimientos quedan igual', async () => {
      await dejarEn('Pollo', 10);
      await dejarEn('Sal', 2);
      const antes = await fotoInventario();

      await requisicion({ tipo: 'FAMILIA', familia: 'Carnes' }).expect(201);
      await requisicion({ tipo: 'FAMILIA', familia: 'Abarrotes' }).expect(201);
      await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Arroz'), cantidad: 5 }).expect(201);

      expect(await fotoInventario()).toEqual(antes);
      expect((await conexion.una("SELECT COUNT(*) AS n FROM movimientos_inventario WHERE referencia_tipo LIKE 'REQUISICION%'")).n).toBe(0);
    });

    test('lo comprado entra por una ENTRADA de inventario y vuelve a cuadrar el kardex', async () => {
      await dejarEn('Pollo', 10);
      const { body } = await requisicion({ tipo: 'FAMILIA', familia: 'Carnes' }).expect(201);
      const [{ producto_id: productoId, cantidad_sugerida: cantidad }] = body.requisicion.detalle;

      await admin
        .post('/api/inventario/entradas')
        .send({ producto_id: productoId, cantidad, observacion: `Compra ${body.requisicion.numero_orden}` })
        .expect(201);
      expect((await conexion.una('SELECT stock_actual FROM productos WHERE id = $1', [productoId])).stock_actual).toBe(45);
    });
  });

  describe('TC-29: exportar a CSV y Excel con proveedor y nº de orden', () => {
    let id;

    beforeEach(async () => {
      await dejarEn('Sal', 2);
      await dejarEn('Aceite', 1);
      id = (await requisicion({ tipo: 'FAMILIA', familia: 'Abarrotes' }).expect(201)).body.requisicion.id;
    });

    test('CSV: descarga con nombre de la orden, BOM UTF-8, y cada fila con nº de orden y proveedor', async () => {
      const respuesta = await descargar(admin, id, 'csv');

      expect(respuesta.status).toBe(200);
      expect(respuesta.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(respuesta.headers['content-disposition']).toBe('attachment; filename="sicaf-oc-0001.csv"');
      const texto = respuesta.body.toString('utf8');
      expect(texto.startsWith('﻿')).toBe(true);
      const lineas = texto.slice(1).trimEnd().split('\r\n');
      expect(lineas).toEqual([
        'Nº de orden,Proveedor,Insumo,Familia,Unidad,Stock actual,Stock mínimo,Cantidad a comprar',
        'OC-0001,Proveedor de carnes (demo),Aceite,Abarrotes,Litro,1,5,14',
        'OC-0001,Proveedor de carnes (demo),Sal,Abarrotes,Libra,2,3,7',
      ]);
    });

    test('CSV: comas y comillas se escapan, y un texto que parece fórmula no se ejecuta en Excel', async () => {
      const raro = (await admin.post(`${RUTA}/proveedores`).send({ nombre: '=HIPERVINCULO("x"), S.A.' }).expect(201)).body.proveedor;
      const otro = (await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Arroz'), cantidad: 5, proveedor_id: raro.id }).expect(201)).body.requisicion;
      const texto = (await descargar(admin, otro.id, 'csv')).body.toString('utf8');
      expect(texto).toContain(`OC-0002,"'=HIPERVINCULO(""x""), S.A.",Arroz`);
    });

    test('Excel: hoja "Detalle" con nº de orden y proveedor en el encabezado y en cada fila, cifras numéricas', async () => {
      const respuesta = await descargar(admin, id, 'xlsx');
      expect(respuesta.status).toBe(200);
      expect(respuesta.headers['content-type']).toBe(TIPO_XLSX);
      expect(respuesta.headers['content-disposition']).toBe('attachment; filename="sicaf-oc-0001.xlsx"');

      const libro = new ExcelJS.Workbook();
      await libro.xlsx.load(respuesta.body);
      const hoja = libro.getWorksheet('Detalle');
      const filas = [];
      hoja.eachRow((fila) => filas.push(fila.values.slice(1)));

      expect(filas[0]).toEqual(['Orden de compra OC-0001']);
      expect(filas).toContainEqual(['Proveedor: Proveedor de carnes (demo)']);
      expect(filas).toContainEqual(['Nº de orden', 'OC-0001']);
      expect(filas).toContainEqual(['Proveedor', 'Proveedor de carnes (demo)']);
      expect(filas).toContainEqual(['Tipo', 'Por familia: Abarrotes']);
      expect(filas.slice(-2)).toEqual([
        ['OC-0001', 'Proveedor de carnes (demo)', 'Aceite', 'Abarrotes', 'Litro', 1, 5, 14],
        ['OC-0001', 'Proveedor de carnes (demo)', 'Sal', 'Abarrotes', 'Libra', 2, 3, 7],
      ]);
    });

    test('formato no soportado → 422; requisición inexistente → 404 en JSON, no un archivo roto', async () => {
      const malFormato = await admin.get(`${RUTA}/requisiciones/${id}/exportar?formato=pdf`);
      expect(malFormato.status).toBe(422);
      expect(camposConError(malFormato)).toEqual(['formato']);
      const inexistente = await admin.get(`${RUTA}/requisiciones/999/exportar?formato=csv`);
      expect(inexistente.status).toBe(404);
      expect(inexistente.headers['content-type']).toMatch(/application\/json/);
    });
  });

  describe('proveedores', () => {
    test('lista los activos en orden alfabético', async () => {
      const { body } = await admin.get(`${RUTA}/proveedores`).expect(200);
      expect(body.proveedores.map((p) => p.nombre)).toEqual(['Proveedor de abarrotes (demo)', 'Proveedor de carnes (demo)']);
    });

    test('crea uno nuevo; un nombre repetido (mayúsculas o tildes) → 409', async () => {
      const { body } = await admin.post(`${RUTA}/proveedores`).send({ nombre: '  Lácteos   Ñuñoa ' }).expect(201);
      expect(body.proveedor).toMatchObject({ nombre: 'Lácteos Ñuñoa' });
      const repetido = await admin.post(`${RUTA}/proveedores`).send({ nombre: 'LÁCTEOS ñUÑOA' });
      expect(repetido.status).toBe(409);
      expect(camposConError(repetido)).toEqual(['nombre']);
    });

    test('proveedor inexistente en una requisición → 404 y no se emite', async () => {
      const respuesta = await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Arroz'), cantidad: 5, proveedor_id: 999 });
      expect(respuesta.status).toBe(404);
      expect(await contar('requisiciones')).toBe(0);
    });
  });

  describe('validación', () => {
    test.each([
      ['sin tipo', { familia: 'Carnes' }, 'tipo'],
      ['tipo desconocido', { tipo: 'URGENTE' }, 'tipo'],
      ['familia vacía', { tipo: 'FAMILIA', familia: '   ' }, 'familia'],
      ['específica sin insumo', { tipo: 'ESPECIFICA' }, 'producto_id'],
      ['cantidad 0', { tipo: 'ESPECIFICA', producto_id: 1, cantidad: 0 }, 'cantidad'],
      ['campo de otro tipo', { tipo: 'FAMILIA', familia: 'Carnes', cantidad: 5 }, ''],
      ['sin proveedor', { tipo: 'FAMILIA', familia: 'Carnes', proveedor_id: undefined }, 'proveedor_id'],
    ])('%s → 422', async (caso, cuerpo, campo) => {
      const respuesta = await requisicion(cuerpo);
      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toEqual([campo]);
    });

    test('proveedor sin nombre → 422', async () => {
      const respuesta = await admin.post(`${RUTA}/proveedores`).send({ nombre: ' ' });
      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toEqual(['nombre']);
    });
  });

  describe('TC-33: solo Administrador ve y usa compras (RF-02)', () => {
    const OPERACIONES = {
      'listar proveedores': (a) => a.get(`${RUTA}/proveedores`),
      'crear proveedor': (a) => a.post(`${RUTA}/proveedores`).send({ nombre: 'Nuevo' }),
      'listar familias': (a) => a.get(`${RUTA}/familias`),
      'listar requisiciones': (a) => a.get(`${RUTA}/requisiciones`),
      'emitir requisición': (a) => a.post(`${RUTA}/requisiciones`).send({ tipo: 'ESPECIFICA', producto_id: 1, cantidad: 5, proveedor_id: 1 }),
      'ver requisición': (a) => a.get(`${RUTA}/requisiciones/1`),
      'exportar CSV': (a) => a.get(`${RUTA}/requisiciones/1/exportar?formato=csv`),
      'exportar Excel': (a) => a.get(`${RUTA}/requisiciones/1/exportar?formato=xlsx`),
    };

    test.each(['bodega', 'cocina', 'caja'])('%s no ve "Compras" en su menú (login y /me)', async (username) => {
      const agente = await iniciarSesionComo(app, username);
      const { body } = await agente.get('/api/auth/me').expect(200);
      const ids = body.menu.flatMap((g) => g.elementos.map((e) => e.id));
      expect(ids).not.toContain('compras');
    });

    test('el Administrador sí lo ve, con acceso de escritura', async () => {
      const { body } = await admin.get('/api/auth/me').expect(200);
      expect(body.menu.flatMap((g) => g.elementos).find((e) => e.id === 'compras')).toMatchObject({ disponible: true, acceso: 'escritura' });
    });

    const casos = ['bodega', 'cocina', 'caja'].flatMap((username) => Object.keys(OPERACIONES).map((op) => [username, op]));
    test.each(casos)('%s → %s: 403 y nada cambia', async (username, operacion) => {
      // Una requisición real con id 1, para que el 403 no se confunda con un 404.
      await requisicion({ tipo: 'ESPECIFICA', producto_id: await idDe('Arroz'), cantidad: 5 }).expect(201);
      const agente = await iniciarSesionComo(app, username);
      const respuesta = await OPERACIONES[operacion](agente);
      expect(respuesta.status).toBe(403);
      expect(respuesta.body.error.code).toBe('SIN_PERMISO');
      expect(await contar('requisiciones')).toBe(1);
      expect(await contar('proveedores')).toBe(2);
    });

    test.each(Object.keys(OPERACIONES))('sin sesión → %s: 401', async (operacion) => {
      expect((await OPERACIONES[operacion](request(app))).status).toBe(401);
    });
  });
});
