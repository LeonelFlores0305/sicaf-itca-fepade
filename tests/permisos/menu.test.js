const {
  configurarEntornoPrueba,
  reiniciarDatos,
  limpiarEntornoPrueba,
  iniciarSesionComo,
} = require('../helpers/bdPrueba');

const dirTemporal = configurarEntornoPrueba();

const jwt = require('jsonwebtoken');
const request = require('supertest');
const createApp = require('../../src/app');
const { GRUPOS, construirMenu } = require('../../src/config/menu');
const PERMISOS = require('../../src/config/permisos');
const conexion = require('../../src/db/connection');
const { USUARIOS_SEED } = require('../../src/db/seed');
const { NOMBRE_COOKIE } = require('../../src/utils/cookieSesion');

const aplanar = (menu) => menu.flatMap(({ elementos }) => elementos);
const accesos = (menu) => Object.fromEntries(aplanar(menu).map(({ id, acceso }) => [id, acceso]));

// RF-02, escrita a mano a propósito: no se deriva de la matriz que se está probando.
const ESPERADO = {
  ADMINISTRADOR: {
    dashboard: 'lectura',
    productos: 'escritura',
    inventario: 'escritura',
    recetas: 'escritura',
    produccion: 'escritura',
    mermas: 'escritura',
    reportes: 'lectura',
    compras: 'escritura',
    usuarios: 'escritura',
  },
  BODEGUERO: {
    dashboard: 'lectura',
    productos: 'escritura',
    inventario: 'escritura',
    recetas: 'lectura',
    produccion: 'lectura',
    mermas: 'escritura',
    reportes: 'lectura',
  },
  COCINERO: {
    dashboard: 'parcial',
    productos: 'lectura',
    inventario: 'lectura',
    recetas: 'escritura',
    produccion: 'escritura',
    mermas: 'escritura',
  },
  CAJERO: {
    dashboard: 'parcial',
    productos: 'lectura',
  },
};

// Rutas reales de la API de los módulos que ya tienen pantalla.
const RUTA_API = {
  dashboard: '/api/dashboard',
  productos: '/api/productos',
  inventario: '/api/inventario',
  recetas: '/api/recetas',
  produccion: '/api/produccion',
  mermas: '/api/mermas',
  reportes: '/api/reportes/inventario',
  compras: '/api/compras/requisiciones',
  usuarios: '/api/usuarios',
};

describe('menú según rol y permisos', () => {
  let app;

  beforeEach(() => {
    reiniciarDatos(conexion.db);
    app = createApp();
  });

  afterAll(() => limpiarEntornoPrueba(conexion.db, dirTemporal));

  describe('contenido por rol (RF-02)', () => {
    test.each(Object.keys(ESPERADO))('%s recibe exactamente sus módulos y su nivel', (rol) => {
      expect(accesos(construirMenu(rol))).toEqual(ESPERADO[rol]);
    });

    test('un rol desconocido no recibe ninguna opción', () => {
      expect(construirMenu('INVENTADO')).toEqual([]);
      expect(construirMenu(undefined)).toEqual([]);
    });

    test('un grupo sin opciones para el rol no aparece', () => {
      const grupos = construirMenu('CAJERO').map(({ grupo }) => grupo);
      expect(grupos).toEqual([null, 'Bodega']);
    });

    test('todo módulo del menú existe en la matriz y viceversa', () => {
      const delMenu = GRUPOS.flatMap(({ modulos }) => modulos.map(({ id }) => id));
      expect([...delMenu].sort()).toEqual(Object.keys(PERMISOS).sort());
    });

    test('solo Administrador ve compras y usuarios (TC-05, TC-33)', () => {
      ['BODEGUERO', 'COCINERO', 'CAJERO'].forEach((rol) => {
        const ids = aplanar(construirMenu(rol)).map(({ id }) => id);
        expect(ids).not.toContain('compras');
        expect(ids).not.toContain('usuarios');
      });
    });
  });

  describe('entrega por la API', () => {
    test.each(USUARIOS_SEED)('login y /me entregan a $username el menú de $rol', async (usuario) => {
      const login = await request(app)
        .post('/api/auth/login')
        .send({ username: usuario.username, password: usuario.password });
      const agente = await iniciarSesionComo(app, usuario.username);
      const perfil = await agente.get('/api/auth/me');

      expect(accesos(login.body.menu)).toEqual(ESPERADO[usuario.rol]);
      expect(perfil.body.menu).toEqual(login.body.menu);
    });

    test('sin sesión no se entrega menú', async () => {
      const respuesta = await request(app).get('/api/auth/me');
      expect(respuesta.status).toBe(401);
      expect(respuesta.body.menu).toBeUndefined();
    });

    test('un login fallido no entrega menú', async () => {
      const respuesta = await request(app)
        .post('/api/auth/login')
        .send({ username: 'admin', password: 'Incorrecta1*' });
      expect(respuesta.status).toBe(401);
      expect(respuesta.body.menu).toBeUndefined();
    });

    test('el menú sigue al rol de la BD, no al que dice el token', async () => {
      const { id, username } = conexion.db
        .prepare('SELECT id, username FROM usuarios WHERE username = ?')
        .get('caja');
      const token = jwt.sign({ username, rol: 'ADMINISTRADOR' }, process.env.JWT_SECRET, {
        subject: String(id),
        expiresIn: '30m',
      });

      const respuesta = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${NOMBRE_COOKIE}=${token}`);

      expect(accesos(respuesta.body.menu)).toEqual(ESPERADO.CAJERO);
    });

    test('un cambio de rol en la BD cambia el menú en la siguiente petición', async () => {
      const agente = await iniciarSesionComo(app, 'caja');
      conexion.db.prepare('UPDATE usuarios SET rol = ? WHERE username = ?').run('BODEGUERO', 'caja');

      const { body } = await agente.get('/api/auth/me');
      expect(accesos(body.menu)).toEqual(ESPERADO.BODEGUERO);
    });
  });

  // El menú no debe prometer lo que el backend niega, ni ocultar lo que permite.
  describe('el menú coincide con lo que permite el backend', () => {
    const casos = USUARIOS_SEED.flatMap(({ username, rol }) =>
      Object.keys(RUTA_API).map((modulo) => [username, modulo, rol])
    );

    test.each(casos)('%s en %s', async (username, modulo, rol) => {
      const agente = await iniciarSesionComo(app, username);
      const respuesta = await agente.get(RUTA_API[modulo]);
      const enMenu = modulo in accesos(construirMenu(rol));

      expect(respuesta.status).toBe(enMenu ? 200 : 403);
    });

    test('todo módulo disponible tiene ruta real en la API', () => {
      const disponibles = GRUPOS.flatMap(({ modulos }) => modulos)
        .filter(({ disponible }) => disponible)
        .map(({ id }) => id);
      expect(disponibles.sort()).toEqual(Object.keys(RUTA_API).sort());
    });
  });
});
