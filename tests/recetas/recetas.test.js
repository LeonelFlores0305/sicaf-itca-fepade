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

const RUTA = '/api/recetas';
const idDe = async (nombre) => (await conexion.una('SELECT id FROM productos WHERE nombre = $1', [nombre])).id;
const idReceta = async (nombre) => (await conexion.una('SELECT id FROM recetas WHERE nombre = $1', [nombre])).id;
const stocks = async () => await conexion.todas('SELECT nombre, stock_actual FROM productos ORDER BY id');
const camposConError = (respuesta) => respuesta.body.error.details.map((d) => d.campo);

// Reglas de cálculo §1: "Arroz con pollo", cantidades por porción.
const arrozConPollo = async () => ({
  nombre: 'Arroz con pollo',
  ingredientes: [
    { producto_id: await idDe('Pollo'), cantidad_por_porcion: 0.5 },
    { producto_id: await idDe('Arroz'), cantidad_por_porcion: 0.25 },
    { producto_id: await idDe('Tomate'), cantidad_por_porcion: 0.1 },
    { producto_id: await idDe('Aceite'), cantidad_por_porcion: 0.02 },
    { producto_id: await idDe('Sal'), cantidad_por_porcion: 0.01 },
  ],
});

describe('recetas (RF-06)', () => {
  let app;
  let cocina;

  beforeEach(async () => {
    await reiniciarDatos();
    app = createApp();
    cocina = await iniciarSesionComo(app, 'cocina');
  });

  afterAll(async () => await limpiarEntornoPrueba());

  describe('TC-14: crear "Arroz con pollo" con 5 ingredientes', () => {
    test('se guarda con sus 5 ingredientes y cantidades por porción', async () => {
      const respuesta = await cocina.post(RUTA).send(await arrozConPollo());

      expect(respuesta.status).toBe(201);
      expect(respuesta.headers.location).toBe(`${RUTA}/${respuesta.body.receta.id}`);
      expect(respuesta.body.receta.nombre).toBe('Arroz con pollo');
      expect(
        respuesta.body.receta.ingredientes.map(({ insumo, unidad, cantidad_por_porcion }) => [insumo, unidad, cantidad_por_porcion])
      ).toEqual([
        ['Pollo', 'Libra', 0.5],
        ['Arroz', 'Libra', 0.25],
        ['Tomate', 'Libra', 0.1],
        ['Aceite', 'Litro', 0.02],
        ['Sal', 'Libra', 0.01],
      ]);

      const detalle = await cocina.get(`${RUTA}/${respuesta.body.receta.id}`).expect(200);
      expect(detalle.body.receta.ingredientes).toHaveLength(5);

      const listado = await cocina.get(RUTA).expect(200);
      expect(listado.body.recetas.map(({ nombre, total_ingredientes }) => [nombre, total_ingredientes])).toEqual([
        ['Arroz con pollo', 5],
        ['Ensalada', 2],
      ]);
    });

    test('crear una receta no mueve inventario', async () => {
      const antes = await stocks();
      await cocina.post(RUTA).send(await arrozConPollo()).expect(201);
      expect(await stocks()).toEqual(antes);
      await esperarKardexConsistente();
    });
  });

  describe('seed', () => {
    test('trae Ensalada con tomate 0.15 y sal 0.05', async () => {
      const { body } = await cocina.get(`${RUTA}/${await idReceta('Ensalada')}`).expect(200);
      expect(body.receta.ingredientes.map((i) => [i.insumo, i.cantidad_por_porcion])).toEqual([
        ['Tomate', 0.15],
        ['Sal', 0.05],
      ]);
    });
  });

  describe('validación', () => {
    test('rechaza un insumo repetido', async () => {
      const receta = await arrozConPollo();
      receta.ingredientes.push({ producto_id: await idDe('Pollo'), cantidad_por_porcion: 1 });

      const respuesta = await cocina.post(RUTA).send(receta);
      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toEqual(['ingredientes.5.producto_id']);
    });

    test.each([
      ['sin nombre', { nombre: '   ' }, 'nombre'],
      ['sin ingredientes', { ingredientes: [] }, 'ingredientes'],
      ['ingredientes ausentes', { ingredientes: undefined }, 'ingredientes'],
      ['cantidad 0', { ingredientes: [{ producto_id: 1, cantidad_por_porcion: 0 }] }, 'ingredientes.0.cantidad_por_porcion'],
      ['cantidad negativa', { ingredientes: [{ producto_id: 1, cantidad_por_porcion: -0.5 }] }, 'ingredientes.0.cantidad_por_porcion'],
      ['producto_id inválido', { ingredientes: [{ producto_id: 'Pollo', cantidad_por_porcion: 1 }] }, 'ingredientes.0.producto_id'],
      ['campo extra', { activa: 0 }, ''],
    ])('%s → 422', async (caso, cambios, campo) => {
      const respuesta = await cocina.post(RUTA).send({ ...await arrozConPollo(), ...cambios });
      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toContain(campo);
      expect((await conexion.una('SELECT COUNT(*) AS n FROM recetas')).n).toBe(1);
    });

    test('rechaza un insumo inexistente o eliminado', async () => {
      await iniciarSesionComo(app, 'admin').then(async (admin) => admin.delete(`/api/productos/${await idDe('Sal')}`).expect(204));
      const receta = await arrozConPollo();
      receta.ingredientes[0].producto_id = 9999;

      const respuesta = await cocina.post(RUTA).send(receta);
      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toEqual(['ingredientes.0.producto_id', 'ingredientes.4.producto_id']);
    });

    test.each(['Ensalada', 'ENSALADA', '  ensalada '])('nombre duplicado "%s" → 409', async (nombre) => {
      const respuesta = await cocina.post(RUTA).send({ ...await arrozConPollo(), nombre });
      expect(respuesta.status).toBe(409);
      expect(camposConError(respuesta)).toEqual(['nombre']);
    });

    test('redondea la cantidad por porción a 4 decimales', async () => {
      const receta = { nombre: 'Prueba', ingredientes: [{ producto_id: await idDe('Sal'), cantidad_por_porcion: 0.123456 }] };
      const { body } = await cocina.post(RUTA).send(receta).expect(201);
      expect(body.receta.ingredientes[0].cantidad_por_porcion).toBe(0.1235);
    });
  });

  describe('editar y eliminar', () => {
    test('PUT reemplaza nombre e ingredientes', async () => {
      const id = await idReceta('Ensalada');
      const { body } = await cocina
        .put(`${RUTA}/${id}`)
        .send({ nombre: 'Ensalada fresca', ingredientes: [{ producto_id: await idDe('Tomate'), cantidad_por_porcion: 0.2 }] })
        .expect(200);

      expect(body.receta).toMatchObject({ id, nombre: 'Ensalada fresca' });
      expect(body.receta.ingredientes).toEqual([
        { producto_id: await idDe('Tomate'), insumo: 'Tomate', unidad: 'Libra', cantidad_por_porcion: 0.2 },
      ]);
    });

    test('PUT puede conservar su propio nombre', async () => {
      const id = await idReceta('Ensalada');
      await cocina
        .put(`${RUTA}/${id}`)
        .send({ nombre: 'Ensalada', ingredientes: [{ producto_id: await idDe('Tomate'), cantidad_por_porcion: 0.2 }] })
        .expect(200);
    });

    test('un PUT inválido no deja la receta a medias', async () => {
      const id = await idReceta('Ensalada');
      const respuesta = await cocina
        .put(`${RUTA}/${id}`)
        .send({ nombre: 'Otra', ingredientes: [{ producto_id: 9999, cantidad_por_porcion: 1 }] });

      expect(respuesta.status).toBe(422);
      const { body } = await cocina.get(`${RUTA}/${id}`);
      expect(body.receta.nombre).toBe('Ensalada');
      expect(body.receta.ingredientes).toHaveLength(2);
    });

    test('DELETE es lógico: desaparece del listado y deja de consultarse', async () => {
      const id = await idReceta('Ensalada');
      await cocina.delete(`${RUTA}/${id}`).expect(204);

      expect((await cocina.get(RUTA)).body.total).toBe(0);
      expect((await cocina.get(`${RUTA}/${id}`)).status).toBe(404);
      expect((await cocina.delete(`${RUTA}/${id}`)).status).toBe(404);
      expect((await conexion.una('SELECT activa FROM recetas WHERE id = $1', [id])).activa).toBe(false);
    });

    test.each(['get', 'put', 'delete'])('%s de una receta inexistente → 404', async (metodo) => {
      const respuesta = await cocina[metodo](`${RUTA}/9999`).send(await arrozConPollo());
      expect(respuesta.status).toBe(404);
    });

    test('id no numérico → 422', async () => {
      expect((await cocina.get(`${RUTA}/abc`)).status).toBe(422);
    });
  });

  describe('permisos del módulo (RF-02: recetas)', () => {
    const OPERACIONES = {
      listar: (a) => a.get(RUTA),
      consultar: async (a) => a.get(`${RUTA}/${await idReceta('Ensalada')}`),
      crear: async (a) => a.post(RUTA).send(await arrozConPollo()),
      editar: async (a) =>
        a.put(`${RUTA}/${await idReceta('Ensalada')}`).send({ ...await arrozConPollo(), nombre: 'Ensalada' }),
      eliminar: async (a) => a.delete(`${RUTA}/${await idReceta('Ensalada')}`),
    };

    test.each([
      ['admin', 'listar', 200],
      ['admin', 'consultar', 200],
      ['admin', 'crear', 201],
      ['admin', 'editar', 200],
      ['admin', 'eliminar', 204],
      ['cocina', 'listar', 200],
      ['cocina', 'consultar', 200],
      ['cocina', 'crear', 201],
      ['cocina', 'editar', 200],
      ['cocina', 'eliminar', 204],
      ['bodega', 'listar', 200],
      ['bodega', 'consultar', 200],
      ['bodega', 'crear', 403],
      ['bodega', 'editar', 403],
      ['bodega', 'eliminar', 403],
      ['caja', 'listar', 403],
      ['caja', 'consultar', 403],
      ['caja', 'crear', 403],
      ['caja', 'editar', 403],
      ['caja', 'eliminar', 403],
    ])('%s al %s recibe %i', async (username, operacion, esperado) => {
      const agente = await iniciarSesionComo(app, username);
      expect((await OPERACIONES[operacion](agente)).status).toBe(esperado);
    });

    test.each(Object.keys(OPERACIONES))('%s sin sesión recibe 401', async (operacion) => {
      expect((await OPERACIONES[operacion](request(app))).status).toBe(401);
    });
  });
});
