const {
  configurarEntornoPrueba,
  reiniciarDatos,
  limpiarEntornoPrueba,
  iniciarSesionComo,
} = require('../helpers/bdPrueba');

configurarEntornoPrueba();

const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');
const { PRODUCTOS_SEED } = require('../../src/db/seed');

const RUTA = '/api/productos';
const VALIDO = {
  nombre: 'Harina',
  unidad: 'Libra',
  familia: 'Abarrotes',
  stock_inicial: 25,
  stock_minimo: 5,
};

const filaDe = async (id) => await conexion.una('SELECT * FROM productos WHERE id = $1', [id]);
const idDe = async (nombre) =>
  (await conexion.una('SELECT id FROM productos WHERE nombre = $1', [nombre])).id;
const contar = async () => (await conexion.una('SELECT COUNT(*) AS total FROM productos')).total;
const camposConError = (respuesta) => respuesta.body.error.details.map((d) => d.campo);

describe('CRUD de insumos (RF-03)', () => {
  let agente;

  beforeEach(async () => {
    await reiniciarDatos();
    agente = await iniciarSesionComo(createApp(), 'bodega');
  });

  afterAll(async () => await limpiarEntornoPrueba());

  describe('TC-06: crear insumo con datos válidos', () => {
    test('responde 201 y el insumo aparece en la lista', async () => {
      const respuesta = await agente.post(RUTA).send(VALIDO);

      expect(respuesta.status).toBe(201);
      expect(respuesta.headers.location).toBe(`${RUTA}/${respuesta.body.producto.id}`);
      expect(respuesta.body.producto).toEqual({
        id: expect.any(Number),
        nombre: 'Harina',
        unidad: 'Libra',
        familia: 'Abarrotes',
        stock_inicial: 25,
        stock_actual: 25,
        stock_minimo: 5,
        creado_en: expect.any(String),
      });

      const lista = await agente.get(RUTA);
      expect(lista.body.total).toBe(PRODUCTOS_SEED.length + 1);
      expect(lista.body.productos.map((p) => p.nombre)).toContain('Harina');
    });

    test('la familia y el stock inicial son opcionales', async () => {
      const { nombre, unidad, stock_minimo } = VALIDO;
      const respuesta = await agente.post(RUTA).send({ nombre, unidad, stock_minimo });

      expect(respuesta.status).toBe(201);
      expect(respuesta.body.producto.familia).toBeNull();
      expect(respuesta.body.producto.stock_actual).toBe(0);
    });

    test('limpia espacios y acepta stock en cero', async () => {
      const respuesta = await agente
        .post(RUTA)
        .send({ ...VALIDO, nombre: '  Harina   de  trigo ', familia: '   ', stock_inicial: 0, stock_minimo: 0 });

      expect(respuesta.status).toBe(201);
      expect(respuesta.body.producto.nombre).toBe('Harina de trigo');
      expect(respuesta.body.producto.familia).toBeNull();
      expect(respuesta.body.producto.stock_minimo).toBe(0);
    });

    test('redondea las cantidades a 4 decimales', async () => {
      const respuesta = await agente
        .post(RUTA)
        .send({ ...VALIDO, stock_inicial: 0.123456, stock_minimo: 0.00004 });

      expect(respuesta.body.producto.stock_actual).toBe(0.1235);
      expect(respuesta.body.producto.stock_minimo).toBe(0);
    });

    test('guarda texto con caracteres especiales sin alterarlo', async () => {
      const nombre = `<img src=x onerror=alert(1)>'; DROP TABLE productos;--`;
      const respuesta = await agente.post(RUTA).send({ ...VALIDO, nombre });

      expect(respuesta.status).toBe(201);
      expect(respuesta.body.producto.nombre).toBe(nombre);
      expect(await contar()).toBe(PRODUCTOS_SEED.length + 1);
    });
  });

  describe('TC-07: la validación impide guardar datos inválidos', () => {
    test.each([
      ['sin nombre', { nombre: undefined }, 'nombre'],
      ['nombre vacío', { nombre: '' }, 'nombre'],
      ['nombre solo con espacios', { nombre: '    ' }, 'nombre'],
      ['nombre que no es texto', { nombre: 123 }, 'nombre'],
      ['nombre de más de 100 caracteres', { nombre: 'x'.repeat(101) }, 'nombre'],
      ['sin unidad', { unidad: undefined }, 'unidad'],
      ['unidad no soportada', { unidad: 'Barril' }, 'unidad'],
      ['familia de más de 50 caracteres', { familia: 'x'.repeat(51) }, 'familia'],
      ['sin stock mínimo', { stock_minimo: undefined }, 'stock_minimo'],
      ['stock mínimo negativo', { stock_minimo: -1 }, 'stock_minimo'],
      ['stock mínimo como texto', { stock_minimo: '5' }, 'stock_minimo'],
      ['stock mínimo nulo', { stock_minimo: null }, 'stock_minimo'],
      ['stock mínimo excesivo', { stock_minimo: 1_000_001 }, 'stock_minimo'],
      ['stock inicial negativo', { stock_inicial: -0.01 }, 'stock_inicial'],
      ['stock inicial como texto', { stock_inicial: 'diez' }, 'stock_inicial'],
    ])('rechaza %s', async (_caso, cambio, campo) => {
      const respuesta = await agente.post(RUTA).send({ ...VALIDO, ...cambio });

      expect(respuesta.status).toBe(422);
      expect(respuesta.body.error.code).toBe('VALIDACION');
      expect(camposConError(respuesta)).toContain(campo);
      expect(await contar()).toBe(PRODUCTOS_SEED.length);
    });

    test('explica en español que falta el nombre', async () => {
      const { nombre, ...sinNombre } = VALIDO;
      const respuesta = await agente.post(RUTA).send(sinNombre);

      expect(respuesta.body.error.details).toEqual([
        { campo: 'nombre', mensaje: 'El nombre es obligatorio' },
      ]);
    });

    test.each([['stock_actual'], ['activo'], ['id']])('rechaza el campo no permitido %s', async (campo) => {
      const respuesta = await agente.post(RUTA).send({ ...VALIDO, [campo]: 1 });

      expect(respuesta.status).toBe(422);
      expect(respuesta.body.error.details[0].mensaje).toContain(campo);
    });

    test('rechaza un cuerpo que no es objeto', async () => {
      const respuesta = await agente.post(RUTA).send([VALIDO]);

      expect(respuesta.status).toBe(422);
      expect(respuesta.body.error.details[0].mensaje).toBe('El cuerpo debe ser un objeto JSON');
    });

    test.each(['Pollo', 'POLLO', 'pollo', '  pOLLo  '])('rechaza con 409 el nombre repetido %j', async (nombre) => {
      const respuesta = await agente.post(RUTA).send({ ...VALIDO, nombre });

      expect(respuesta.status).toBe(409);
      expect(camposConError(respuesta)).toEqual(['nombre']);
      expect(await contar()).toBe(PRODUCTOS_SEED.length);
    });

    test('detecta nombres repetidos con ñ y tildes en otras mayúsculas', async () => {
      await agente.post(RUTA).send({ ...VALIDO, nombre: 'Piña' }).expect(201);
      await agente.post(RUTA).send({ ...VALIDO, nombre: 'Azúcar' }).expect(201);

      expect((await agente.post(RUTA).send({ ...VALIDO, nombre: 'PIÑA' })).status).toBe(409);
      expect((await agente.post(RUTA).send({ ...VALIDO, nombre: 'AZÚCAR' })).status).toBe(409);
      expect((await agente.post(RUTA).send({ ...VALIDO, nombre: 'Azúcar' })).status).toBe(409);
    });
  });

  describe('TC-08: editar insumo existente', () => {
    test('el cambio se refleja de inmediato en el listado y la consulta', async () => {
      const id = await idDe('Pollo');
      const cambios = { nombre: 'Pollo entero', unidad: 'Kilogramo', familia: 'Aves', stock_minimo: 20 };

      const respuesta = await agente.put(`${RUTA}/${id}`).send(cambios);

      expect(respuesta.status).toBe(200);
      expect(respuesta.body.producto).toMatchObject(cambios);

      const consulta = await agente.get(`${RUTA}/${id}`);
      expect(consulta.body.producto).toMatchObject(cambios);

      const lista = await agente.get(RUTA);
      expect(lista.body.productos.find((p) => p.id === id)).toMatchObject(cambios);
    });

    test('no cambia el stock actual', async () => {
      const id = await idDe('Pollo');
      const respuesta = await agente
        .put(`${RUTA}/${id}`)
        .send({ nombre: 'Pollo', unidad: 'Libra', stock_minimo: 1 });

      expect(respuesta.status).toBe(200);
      expect(respuesta.body.producto.stock_actual).toBe(50);
    });

    test('rechaza stock_actual al editar', async () => {
      const id = await idDe('Pollo');
      const respuesta = await agente
        .put(`${RUTA}/${id}`)
        .send({ nombre: 'Pollo', unidad: 'Libra', stock_minimo: 1, stock_actual: 999 });

      expect(respuesta.status).toBe(422);
      expect((await filaDe(id)).stock_actual).toBe(50);
    });
  });

  describe('corrección del stock inicial', () => {
    const POLLO = { nombre: 'Pollo', unidad: 'Libra', stock_minimo: 15 };

    test('el listado expone el stock inicial; el seed parte de inicial = actual', async () => {
      const { body } = await agente.get(RUTA);
      body.productos.forEach((p) => expect(p.stock_inicial).toBe(p.stock_actual));
    });

    test('al crear, el stock inicial queda guardado', async () => {
      const { body } = await agente.post(RUTA).send(VALIDO).expect(201);
      expect(await filaDe(body.producto.id)).toMatchObject({ stock_inicial: 25, stock_actual: 25 });
    });

    test('se guarda y el stock actual se mueve lo mismo', async () => {
      const id = await idDe('Pollo');
      const respuesta = await agente.put(`${RUTA}/${id}`).send({ ...POLLO, stock_inicial: 62.5 });

      expect(respuesta.status).toBe(200);
      expect(respuesta.body.producto).toMatchObject({ stock_inicial: 62.5, stock_actual: 62.5 });
      expect(await filaDe(id)).toMatchObject({ stock_inicial: 62.5, stock_actual: 62.5 });
    });

    test('conserva lo que el saldo ya se movió desde el inicial', async () => {
      const id = await idDe('Pollo');
      await conexion.consulta('UPDATE productos SET stock_actual = 30 WHERE id = $1', [id]);

      const { body } = await agente.put(`${RUTA}/${id}`).send({ ...POLLO, stock_inicial: 45 }).expect(200);

      expect(body.producto).toMatchObject({ stock_inicial: 45, stock_actual: 25 });
    });

    test('redondea a 4 decimales sin arrastrar error de punto flotante', async () => {
      const id = await idDe('Pollo');
      await conexion.consulta('UPDATE productos SET stock_inicial = 0.3, stock_actual = 0.3 WHERE id = $1', [id]);

      const { body } = await agente.put(`${RUTA}/${id}`).send({ ...POLLO, stock_inicial: 0.1 }).expect(200);

      expect(body.producto.stock_actual).toBe(0.1);
    });

    test('rechaza una corrección que dejaría el stock actual en negativo', async () => {
      const id = await idDe('Pollo');
      await conexion.consulta('UPDATE productos SET stock_actual = 10 WHERE id = $1', [id]);

      const respuesta = await agente.put(`${RUTA}/${id}`).send({ ...POLLO, stock_minimo: 1, stock_inicial: 20 });

      expect(respuesta.status).toBe(409);
      expect(camposConError(respuesta)).toEqual(['stock_inicial']);
      expect(await filaDe(id)).toMatchObject({ stock_inicial: 50, stock_actual: 10, stock_minimo: 15 });
    });

    test.each([
      ['negativo', -1],
      ['texto', 'diez'],
      ['texto numérico', '10'],
      ['nulo', null],
      ['mayor al máximo', 1_000_001],
    ])('rechaza con 422 un stock inicial %s', async (_caso, valor) => {
      const id = await idDe('Pollo');
      const respuesta = await agente.put(`${RUTA}/${id}`).send({ ...POLLO, stock_inicial: valor });

      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toEqual(['stock_inicial']);
      expect(await filaDe(id)).toMatchObject({ stock_inicial: 50, stock_actual: 50 });
    });

    test('un rol de solo lectura no puede corregirlo', async () => {
      const cocina = await iniciarSesionComo(createApp(), 'cocina');
      const id = await idDe('Pollo');

      expect((await cocina.put(`${RUTA}/${id}`).send({ ...POLLO, stock_inicial: 1 })).status).toBe(403);
      expect((await filaDe(id)).stock_inicial).toBe(50);
    });

    test('PUT reemplaza: una familia omitida queda vacía', async () => {
      const id = await idDe('Pollo');
      const { body } = await agente
        .put(`${RUTA}/${id}`)
        .send({ nombre: 'Pollo', unidad: 'Libra', stock_minimo: 15 });

      expect(body.producto.familia).toBeNull();
    });

    test('puede conservar su nombre o cambiar solo las mayúsculas', async () => {
      const id = await idDe('Pollo');
      const base = { unidad: 'Libra', stock_minimo: 15 };

      expect((await agente.put(`${RUTA}/${id}`).send({ ...base, nombre: 'Pollo' })).status).toBe(200);
      const respuesta = await agente.put(`${RUTA}/${id}`).send({ ...base, nombre: 'POLLO' });

      expect(respuesta.status).toBe(200);
      expect(respuesta.body.producto.nombre).toBe('POLLO');
    });

    test('no puede usar el nombre de otro insumo', async () => {
      const id = await idDe('Pollo');
      const respuesta = await agente
        .put(`${RUTA}/${id}`)
        .send({ nombre: 'arroz', unidad: 'Libra', stock_minimo: 15 });

      expect(respuesta.status).toBe(409);
      expect((await filaDe(id)).nombre).toBe('Pollo');
    });

    test('valida igual que al crear', async () => {
      const id = await idDe('Pollo');
      const respuesta = await agente.put(`${RUTA}/${id}`).send({ nombre: '', unidad: 'Libra', stock_minimo: -1 });

      expect(respuesta.status).toBe(422);
      expect(camposConError(respuesta)).toEqual(expect.arrayContaining(['nombre', 'stock_minimo']));
      expect((await filaDe(id)).nombre).toBe('Pollo');
    });

    test('un insumo inexistente responde 404', async () => {
      const respuesta = await agente
        .put(`${RUTA}/99999`)
        .send({ nombre: 'Nuevo', unidad: 'Libra', stock_minimo: 1 });

      expect(respuesta.status).toBe(404);
      expect(await contar()).toBe(PRODUCTOS_SEED.length);
    });
  });

  describe('listado y consulta', () => {
    test('el listado va ordenado según el español y sin columnas internas', async () => {
      await agente.post(RUTA).send({ ...VALIDO, nombre: 'Ñame' }).expect(201);
      const { body } = await agente.get(RUTA);
      const nombres = body.productos.map((p) => p.nombre);

      expect(nombres).toEqual(['Aceite', 'Arroz', 'Ñame', 'Pollo', 'Sal', 'Tomate']);
      expect(body.productos[0]).not.toHaveProperty('activo');
      expect(body.total).toBe(nombres.length);
    });

    test('la consulta de un insumo inexistente responde 404', async () => {
      const respuesta = await agente.get(`${RUTA}/99999`);

      expect(respuesta.status).toBe(404);
      expect(respuesta.body.error.code).toBe('NO_ENCONTRADO');
    });

    test.each(['abc', '0', '-1', '1.5', '1e3', '1%20OR%201=1'])('rechaza con 422 el identificador %s', async (id) => {
      expect((await agente.get(`${RUTA}/${id}`)).status).toBe(422);
    });
  });

  describe('eliminación lógica', () => {
    test('oculta el insumo sin borrar la fila', async () => {
      const id = await idDe('Pollo');

      expect((await agente.delete(`${RUTA}/${id}`)).status).toBe(204);

      expect((await agente.get(`${RUTA}/${id}`)).status).toBe(404);
      const lista = await agente.get(RUTA);
      expect(lista.body.productos.map((p) => p.id)).not.toContain(id);
      expect(await filaDe(id)).toMatchObject({ activo: false, stock_actual: 50 });
    });

    test('un insumo eliminado no se puede editar ni volver a eliminar', async () => {
      const id = await idDe('Pollo');
      await agente.delete(`${RUTA}/${id}`).expect(204);

      expect((await agente.delete(`${RUTA}/${id}`)).status).toBe(404);
      const edicion = await agente.put(`${RUTA}/${id}`).send({ nombre: 'Otro', unidad: 'Libra', stock_minimo: 1 });
      expect(edicion.status).toBe(404);
    });

    test('su nombre sigue reservado', async () => {
      await agente.delete(`${RUTA}/${await idDe('Pollo')}`).expect(204);
      expect((await agente.post(RUTA).send({ ...VALIDO, nombre: 'Pollo' })).status).toBe(409);
    });
  });
});
