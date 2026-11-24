const {
  configurarEntornoPrueba,
  reiniciarDatos,
  limpiarEntornoPrueba,
  iniciarSesionComo,
} = require('../helpers/bdPrueba');

configurarEntornoPrueba();

const request = require('supertest');
const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');

const INSUMO = { nombre: 'Harina', unidad: 'Libra', stock_minimo: 5 };

const idDe = async (nombre) =>
  (await conexion.una('SELECT id FROM productos WHERE nombre = $1', [nombre])).id;

describe('permisos por rol', () => {
  let app;

  beforeEach(async () => {
    await reiniciarDatos();
    app = createApp();
  });

  afterAll(async () => await limpiarEntornoPrueba());

  // Ampliar esta lista con cada módulo nuevo: TC-04 exige todos los módulos.
  describe('TC-04: Administrador accede a todos los módulos', () => {
    test.each(['/api/auth/me', '/api/productos', '/api/inventario', '/api/inventario/alertas', '/api/recetas', '/api/produccion', '/api/mermas', '/api/reportes/inventario', '/api/usuarios', '/api/dashboard', '/api/compras/proveedores', '/api/compras/familias', '/api/compras/requisiciones'])('GET %s responde 200', async (ruta) => {
      const agente = await iniciarSesionComo(app, 'admin');
      expect((await agente.get(ruta)).status).toBe(200);
    });
  });

  describe('TC-05: el módulo de usuarios es solo de Administrador', () => {
    test.each(['bodega', 'cocina', 'caja'])('%s recibe 403', async (username) => {
      const agente = await iniciarSesionComo(app, username);
      const respuesta = await agente.get('/api/usuarios');

      expect(respuesta.status).toBe(403);
      expect(respuesta.body.error.code).toBe('SIN_PERMISO');
      expect(JSON.stringify(respuesta.body)).not.toContain('admin');
    });

    test('sin sesión recibe 401', async () => {
      expect((await request(app).get('/api/usuarios')).status).toBe(401);
    });

    test('el listado no expone contraseñas ni hashes', async () => {
      const agente = await iniciarSesionComo(app, 'admin');
      const { body } = await agente.get('/api/usuarios');

      expect(body.usuarios).toHaveLength(4);
      expect(JSON.stringify(body)).not.toMatch(/password|hash|\$2[aby]\$/i);
    });
  });

  describe('matriz del módulo de insumos', () => {
    const OPERACIONES = {
      listar: (a) => a.get('/api/productos'),
      consultar: async (a) => a.get(`/api/productos/${await idDe('Pollo')}`),
      crear: (a) => a.post('/api/productos').send(INSUMO),
      editar: async (a) => a.put(`/api/productos/${await idDe('Pollo')}`).send({ ...INSUMO, nombre: 'Pollo fresco' }),
      eliminar: async (a) => a.delete(`/api/productos/${await idDe('Pollo')}`),
    };

    test.each([
      ['admin', 'listar', 200],
      ['admin', 'consultar', 200],
      ['admin', 'crear', 201],
      ['admin', 'editar', 200],
      ['admin', 'eliminar', 204],
      ['bodega', 'listar', 200],
      ['bodega', 'consultar', 200],
      ['bodega', 'crear', 201],
      ['bodega', 'editar', 200],
      ['bodega', 'eliminar', 204],
      ['cocina', 'listar', 200],
      ['cocina', 'consultar', 200],
      ['cocina', 'crear', 403],
      ['cocina', 'editar', 403],
      ['cocina', 'eliminar', 403],
      ['caja', 'listar', 200],
      ['caja', 'consultar', 200],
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

    test('un rol de solo lectura no modifica datos', async () => {
      const antes = await conexion.todas('SELECT * FROM productos ORDER BY id');
      const agente = await iniciarSesionComo(app, 'cocina');

      await OPERACIONES.crear(agente);
      await OPERACIONES.editar(agente);
      await OPERACIONES.eliminar(agente);

      expect(await conexion.todas('SELECT * FROM productos ORDER BY id')).toEqual(antes);
    });

    test('el permiso se revisa antes de validar los datos', async () => {
      const agente = await iniciarSesionComo(app, 'caja');
      expect((await agente.post('/api/productos').send({})).status).toBe(403);
    });
  });
});
