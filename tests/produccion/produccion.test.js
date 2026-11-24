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
const inventarioService = require('../../src/services/inventarioService');
const recetaService = require('../../src/services/recetaService');
const { diaLocal } = require('../../src/utils/fechas');

const RUTA = '/api/produccion';
const contar = async (tabla) => (await conexion.una(`SELECT COUNT(*) AS n FROM ${tabla}`)).n;
const idDe = async (nombre) => (await conexion.una('SELECT id FROM productos WHERE nombre = $1', [nombre])).id;
const stockDe = async (nombre) =>
  (await conexion.una('SELECT stock_actual FROM productos WHERE nombre = $1', [nombre])).stock_actual;
const stocks = async () =>
  Object.fromEntries((await conexion.todas('SELECT nombre, stock_actual FROM productos')).map((p) => [p.nombre, p.stock_actual]));
const camposConError = (respuesta) => respuesta.body.error.details.map((d) => d.campo);

// TC-14 es la precondición de TC-15…TC-17: "Arroz con pollo" no viene en el seed.
async function crearArrozConPollo() {
  return (await recetaService.crear({
    nombre: 'Arroz con pollo',
    ingredientes: [
      { producto_id: await idDe('Pollo'), cantidad_por_porcion: 0.5 },
      { producto_id: await idDe('Arroz'), cantidad_por_porcion: 0.25 },
      { producto_id: await idDe('Tomate'), cantidad_por_porcion: 0.1 },
      { producto_id: await idDe('Aceite'), cantidad_por_porcion: 0.02 },
      { producto_id: await idDe('Sal'), cantidad_por_porcion: 0.01 },
    ],
  })).id;
}

const idEnsalada = async () => (await conexion.una("SELECT id FROM recetas WHERE nombre = 'Ensalada'")).id;

describe('producción con descuento automático (RF-07, RF-08)', () => {
  let app;
  let cocina;
  let recetaId;

  const producir = (agente, porciones, consumoReal, receta = recetaId) =>
    agente.post(RUTA).send({ receta_id: receta, porciones, ...(consumoReal && { consumo_real: consumoReal }) });

  beforeEach(async () => {
    await reiniciarDatos();
    app = createApp();
    recetaId = await crearArrozConPollo();
    cocina = await iniciarSesionComo(app, 'cocina');
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await esperarKardexConsistente();
  });

  afterAll(async () => await limpiarEntornoPrueba());

  describe('TC-15: 20 porciones de Arroz con pollo', () => {
    test('descuenta 10 lb pollo, 5 lb arroz, 2 lb tomate, 0.4 L aceite y 0.2 lb sal', async () => {
      expect(await stocks()).toEqual({ Pollo: 50, Arroz: 100, Tomate: 40, Aceite: 20, Sal: 10 });

      const respuesta = await producir(cocina, 20);

      expect(respuesta.status).toBe(201);
      expect(await stockDe('Pollo')).toBeCloseTo(40, 4);
      expect(await stockDe('Arroz')).toBeCloseTo(95, 4);
      expect(await stockDe('Tomate')).toBeCloseTo(38, 4);
      expect(await stockDe('Aceite')).toBeCloseTo(19.6, 4);
      expect(await stockDe('Sal')).toBeCloseTo(9.8, 4);
      // Ninguno queda en alerta (Reglas de cálculo §4).
      expect(respuesta.body.saldos.every((s) => !s.en_alerta)).toBe(true);
    });

    test('registra la producción (receta, porciones, usuario, fecha) y su detalle', async () => {
      const { body, headers } = await producir(cocina, 20).expect(201);

      expect(headers.location).toBe(`${RUTA}/${body.produccion.id}`);
      expect(body.produccion).toMatchObject({ receta: 'Arroz con pollo', porciones: 20, usuario: 'cocina' });
      expect(body.produccion.fecha).toBeTruthy();
      expect(body.produccion.detalle.map((d) => [d.insumo, d.cantidad_teorica, d.cantidad_real, d.diferencia])).toEqual([
        ['Pollo', 10, 10, 0],
        ['Arroz', 5, 5, 0],
        ['Tomate', 2, 2, 0],
        ['Aceite', 0.4, 0.4, 0],
        ['Sal', 0.2, 0.2, 0],
      ]);
    });

    test('genera 5 movimientos PRODUCCION en el kardex vinculados a la producción', async () => {
      const { body } = await producir(cocina, 20).expect(201);

      const movimientos = await conexion.todas(`SELECT p.nombre, m.tipo, m.sentido, m.cantidad, m.saldo_resultante, m.referencia_tipo, m.referencia_id, m.usuario_id
           FROM movimientos_inventario m JOIN productos p ON p.id = m.producto_id
           WHERE m.tipo = 'PRODUCCION' ORDER BY m.id`);
      expect(movimientos.map((m) => [m.nombre, m.cantidad, m.saldo_resultante])).toEqual([
        ['Pollo', 10, 40],
        ['Arroz', 5, 95],
        ['Tomate', 2, 38],
        ['Aceite', 0.4, 19.6],
        ['Sal', 0.2, 9.8],
      ]);
      movimientos.forEach((m) => {
        expect(m).toMatchObject({ sentido: -1, referencia_tipo: 'PRODUCCION', referencia_id: body.produccion.id });
        expect(m.usuario_id).toBe(body.produccion.usuario_id);
      });

      const kardex = await cocina.get(`/api/inventario/kardex/${await idDe('Pollo')}`).expect(200);
      expect(kardex.body.movimientos.at(-1)).toMatchObject({
        tipo: 'PRODUCCION',
        observacion: 'Arroz con pollo · 20 porciones',
      });
    });

    test('Ensalada, 10 porciones: Tomate −1.5 y Sal −0.5', async () => {
      await producir(cocina, 10, undefined, await idEnsalada()).expect(201);
      expect(await stockDe('Tomate')).toBeCloseTo(38.5, 4);
      expect(await stockDe('Sal')).toBeCloseTo(9.5, 4);
      expect(await stockDe('Pollo')).toBe(50);
    });

    test('avisa de los insumos que quedan en alerta de stock mínimo', async () => {
      // 70 porciones: Pollo 50 − 35 = 15 → 15 ≤ 15.
      const { body } = await producir(cocina, 70).expect(201);
      expect(body.saldos.filter((s) => s.en_alerta).map((s) => s.insumo)).toEqual(['Pollo']);
    });
  });

  describe('TC-16: consumo real distinto al teórico', () => {
    test('22 lb de pollo reales contra 10 teóricas → diferencia +12, +120 %, stock 28', async () => {
      const { body } = await producir(cocina, 20, [{ producto_id: await idDe('Pollo'), cantidad_real: 22 }]).expect(201);

      const pollo = body.produccion.detalle.find((d) => d.insumo === 'Pollo');
      expect(pollo).toMatchObject({ cantidad_teorica: 10, cantidad_real: 22, diferencia: 12, desviacion_pct: 120 });
      expect(await stockDe('Pollo')).toBeCloseTo(28, 4);
      // Los demás ingredientes usan el teórico.
      expect(await stockDe('Arroz')).toBeCloseTo(95, 4);

      const detalle = await cocina.get(`${RUTA}/${body.produccion.id}`).expect(200);
      expect(detalle.body.produccion.detalle.find((d) => d.insumo === 'Pollo').desviacion_pct).toBe(120);
    });

    test.each([
      [11, 1, 10, 39],
      [9, -1, -10, 41],
    ])('pollo real %d → diferencia %d (%d %%), stock %d', async (real, diferencia, desviacion, stock) => {
      const { body } = await producir(cocina, 20, [{ producto_id: await idDe('Pollo'), cantidad_real: real }]).expect(201);
      expect(body.produccion.detalle[0]).toMatchObject({ diferencia, desviacion_pct: desviacion });
      expect(await stockDe('Pollo')).toBeCloseTo(stock, 4);
    });

    test('consumo real 0: queda en el detalle y no genera movimiento', async () => {
      const movimientosSal = async () =>
        (await conexion.una('SELECT COUNT(*) AS n FROM movimientos_inventario WHERE producto_id = $1', [await idDe('Sal')])).n;
      const antes = await movimientosSal();

      const { body } = await producir(cocina, 20, [{ producto_id: await idDe('Sal'), cantidad_real: 0 }]).expect(201);

      expect(body.produccion.detalle.find((d) => d.insumo === 'Sal')).toMatchObject({ cantidad_real: 0, diferencia: -0.2, desviacion_pct: -100 });
      expect(await stockDe('Sal')).toBe(10);
      expect(await movimientosSal()).toBe(antes);
    });

    test('el consumo real también respeta la no negatividad', async () => {
      const respuesta = await producir(cocina, 20, [{ producto_id: await idDe('Pollo'), cantidad_real: 60 }]);
      expect(respuesta.status).toBe(409);
      expect(respuesta.body.error.details).toEqual([
        { producto_id: await idDe('Pollo'), insumo: 'Pollo', unidad: 'Libra', requerido: 60, disponible: 50 },
      ]);
      expect(await stockDe('Pollo')).toBe(50);
    });

    test('rechaza consumo real de un insumo que no está en la receta', async () => {
      const respuesta = await producir(cocina, 10, [{ producto_id: await idDe('Pollo'), cantidad_real: 1 }], await idEnsalada());
      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toEqual(['consumo_real.0.producto_id']);
      expect(await contar('producciones')).toBe(0);
    });
  });

  describe('TC-17: insumo insuficiente → error y sin descuento (todo o nada)', () => {
    test('101 porciones → 409, todos los stocks intactos, 0 movimientos y 0 producciones', async () => {
      const antes = { stocks: await stocks(), movimientos: await contar('movimientos_inventario') };

      const respuesta = await producir(cocina, 101);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.error.code).toBe('STOCK_INSUFICIENTE');
      expect(respuesta.body.error.message).toBe('Stock insuficiente de Pollo: se necesitan 50.5 y hay 50');
      expect(respuesta.body.error.details).toEqual([
        { producto_id: await idDe('Pollo'), insumo: 'Pollo', unidad: 'Libra', requerido: 50.5, disponible: 50 },
      ]);
      expect(await stocks()).toEqual(antes.stocks);
      expect(await contar('movimientos_inventario')).toBe(antes.movimientos);
      expect(await contar('producciones')).toBe(0);
      expect(await contar('produccion_detalle')).toBe(0);
    });

    test('100 porciones (el máximo) sí se registran y dejan el Pollo en 0', async () => {
      await producir(cocina, 100).expect(201);
      expect(await stockDe('Pollo')).toBe(0);
    });

    test('con varios insumos insuficientes los informa todos', async () => {
      const { body } = await producir(cocina, 1001).expect(409);
      expect(body.error.details.map((d) => d.insumo)).toEqual(['Pollo', 'Arroz', 'Tomate', 'Aceite', 'Sal']);
      expect(body.error.message).toBe('Stock insuficiente en varios insumos');
    });

    test('si falla un descuento a mitad de la producción, el ROLLBACK deshace los anteriores (BUG-01)', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      const original = inventarioService.aplicarMovimiento;
      let llamadas = 0;
      jest.spyOn(inventarioService, 'aplicarMovimiento').mockImplementation((...args) => {
        llamadas += 1;
        if (llamadas === 3) throw new Error('fallo simulado en el tercer ingrediente');
        return original(...args);
      });
      const antes = await stocks();

      const respuesta = await producir(cocina, 20);

      expect(respuesta.status).toBe(500);
      expect(llamadas).toBe(3);
      expect(await stocks()).toEqual(antes);
      expect(await contar('producciones')).toBe(0);
      expect(await contar('produccion_detalle')).toBe(0);
    });

    test('dos producciones que juntas superan el stock: la segunda se rechaza y nada queda negativo', async () => {
      await producir(cocina, 60).expect(201);
      const respuesta = await producir(cocina, 60);

      expect(respuesta.status).toBe(409);
      expect(await stockDe('Pollo')).toBe(20);
      expect(await contar('producciones')).toBe(1);
    });

    test('un insumo eliminado después de crear la receta impide producir', async () => {
      const admin = await iniciarSesionComo(app, 'admin');
      await admin.delete(`/api/productos/${await idDe('Sal')}`).expect(204);

      const respuesta = await producir(cocina, 1);
      expect(respuesta.status).toBe(409);
      expect(respuesta.body.error.message).toMatch(/Sal fue eliminado/);
      expect(await stockDe('Pollo')).toBe(50);
    });
  });

  describe('TC-18: historial de producción del día', () => {
    const insertarProduccion = async (fecha, porciones = 5) =>
      await conexion.consulta('INSERT INTO producciones (receta_id, porciones, fecha) VALUES ($1, $2, $3)', [recetaId, porciones, fecha]);

    test('lista las producciones de hoy, la más reciente primero', async () => {
      await producir(cocina, 20).expect(201);
      await producir(cocina, 10, undefined, await idEnsalada()).expect(201);

      const { body } = await cocina.get(RUTA).expect(200);

      expect(body.fecha).toBe(diaLocal());
      expect(body.total).toBe(2);
      expect(body.total_porciones).toBe(30);
      expect(body.producciones.map((p) => [p.receta, p.porciones, p.usuario])).toEqual([
        ['Ensalada', 10, 'cocina'],
        ['Arroz con pollo', 20, 'cocina'],
      ]);
    });

    test('marca cuántos ingredientes tuvieron diferencia real/teórica', async () => {
      await producir(cocina, 20, [{ producto_id: await idDe('Pollo'), cantidad_real: 22 }]).expect(201);
      const { body } = await cocina.get(RUTA).expect(200);
      expect(body.producciones[0].ingredientes_con_diferencia).toBe(1);
    });

    test('filtra por día local: las 7 p. m. del 2 de noviembre (01:00 UTC del 3) son del día 2', async () => {
      await insertarProduccion('2026-11-02 05:59:59'); // 1 nov, 11:59 p. m. local
      await insertarProduccion('2026-11-02 06:00:00'); // 2 nov, 12:00 a. m. local
      await insertarProduccion('2026-11-03 01:00:00'); // 2 nov, 7:00 p. m. local
      await insertarProduccion('2026-11-03 06:00:00'); // 3 nov, 12:00 a. m. local

      const dia2 = await cocina.get(`${RUTA}?fecha=2026-11-02`).expect(200);
      expect(dia2.body.producciones.map((p) => p.fecha)).toEqual(['2026-11-03 01:00:00', '2026-11-02 06:00:00']);

      const dia1 = await cocina.get(`${RUTA}?fecha=2026-11-01`).expect(200);
      expect(dia1.body.total).toBe(1);
    });

    test('un día sin producciones responde lista vacía, sin error', async () => {
      const { body } = await cocina.get(`${RUTA}?fecha=2020-01-01`).expect(200);
      expect(body).toEqual({ fecha: '2020-01-01', producciones: [], total: 0, total_porciones: 0 });
    });

    test.each(['2026-02-30', '02/11/2026', 'hoy'])('fecha inválida "%s" → 422', async (fecha) => {
      const respuesta = await cocina.get(`${RUTA}?fecha=${encodeURIComponent(fecha)}`);
      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toEqual(['fecha']);
    });

    test('GET /:id devuelve el detalle; inexistente → 404', async () => {
      const { body } = await producir(cocina, 20).expect(201);
      const detalle = await cocina.get(`${RUTA}/${body.produccion.id}`).expect(200);
      expect(detalle.body.produccion.detalle).toHaveLength(5);
      expect((await cocina.get(`${RUTA}/9999`)).status).toBe(404);
    });
  });

  describe('validación', () => {
    test.each([
      ['porciones 0', { porciones: 0 }, 'porciones'],
      ['porciones negativas', { porciones: -1 }, 'porciones'],
      ['porciones decimales', { porciones: 1.5 }, 'porciones'],
      ['porciones como texto', { porciones: '20' }, 'porciones'],
      ['demasiadas porciones', { porciones: 10_001 }, 'porciones'],
      ['sin receta', { receta_id: undefined }, 'receta_id'],
      ['consumo real negativo', { consumo_real: [{ producto_id: 1, cantidad_real: -1 }] }, 'consumo_real.0.cantidad_real'],
      ['consumo real repetido', { consumo_real: [{ producto_id: 1, cantidad_real: 1 }, { producto_id: 1, cantidad_real: 2 }] }, 'consumo_real.1.producto_id'],
      ['campo extra', { usuario_id: 1 }, ''],
    ])('%s → 422 y nada cambia', async (caso, cambios, campo) => {
      const antes = await stocks();
      const respuesta = await cocina.post(RUTA).send({ receta_id: recetaId, porciones: 20, ...cambios });

      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toContain(campo);
      expect(await stocks()).toEqual(antes);
      expect(await contar('producciones')).toBe(0);
    });

    test('receta inexistente o eliminada → 404', async () => {
      expect((await producir(cocina, 1, undefined, 9999)).status).toBe(404);
      await cocina.delete(`/api/recetas/${recetaId}`).expect(204);
      expect((await producir(cocina, 1)).status).toBe(404);
      expect(await contar('producciones')).toBe(0);
    });
  });

  describe('permisos del módulo (RF-02: producción)', () => {
    const OPERACIONES = {
      registrar: (a) => a.post(RUTA).send({ receta_id: recetaId, porciones: 1 }),
      historial: (a) => a.get(RUTA),
      detalle: (a) => a.get(`${RUTA}/1`),
    };

    beforeEach(async () => {
      // Una producción con id 1 para que "detalle" responda 200 a quien puede leer.
      // Sin id explícito: tras TRUNCATE … RESTART IDENTITY la primera producción siempre es la 1. Fijarlo
      // a mano no avanza la secuencia y la siguiente producción chocaría con el mismo id.
      const { id } = await conexion.una('INSERT INTO producciones (receta_id, porciones) VALUES ($1, 1) RETURNING id', [recetaId]);
      expect(id).toBe(1);
    });

    test.each([
      ['admin', 'registrar', 201],
      ['admin', 'historial', 200],
      ['admin', 'detalle', 200],
      ['cocina', 'registrar', 201],
      ['cocina', 'historial', 200],
      ['cocina', 'detalle', 200],
      ['bodega', 'registrar', 403],
      ['bodega', 'historial', 200],
      ['bodega', 'detalle', 200],
      ['caja', 'registrar', 403],
      ['caja', 'historial', 403],
      ['caja', 'detalle', 403],
    ])('%s → %s responde %i', async (username, operacion, esperado) => {
      const agente = await iniciarSesionComo(app, username);
      const antes = await stocks();
      expect((await OPERACIONES[operacion](agente)).status).toBe(esperado);
      if (esperado === 403) expect(await stocks()).toEqual(antes);
    });

    test.each(Object.keys(OPERACIONES))('%s sin sesión → 401', async (operacion) => {
      expect((await OPERACIONES[operacion](request(app))).status).toBe(401);
    });
  });
});
