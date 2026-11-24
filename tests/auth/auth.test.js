const path = require('path');
const {
  configurarEntornoPrueba,
  reiniciarDatos,
  limpiarEntornoPrueba,
  BD_PRUEBA,
} = require('../helpers/bdPrueba');

configurarEntornoPrueba();

const bcrypt = require('bcryptjs');
const cookieParser = require('cookie-parser');
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');
const { USUARIOS_SEED } = require('../../src/db/seed');
const authenticate = require('../../src/middlewares/authenticate');
const authorize = require('../../src/middlewares/authorize');
const errorHandler = require('../../src/middlewares/errorHandler');
const { NOMBRE_COOKIE } = require('../../src/utils/cookieSesion');

const RUTA_LOGIN = '/api/auth/login';
const RUTA_PERFIL = '/api/auth/me';
const SECRETO = process.env.JWT_SECRET;
const [ADMIN] = USUARIOS_SEED;

const credenciales = ({ username, password }) => ({ username, password });
const cookieDe = (respuesta) =>
  (respuesta.headers['set-cookie'] ?? []).find((c) => c.startsWith(`${NOMBRE_COOKIE}=`));
const comoCookie = (token) => `${NOMBRE_COOKIE}=${token}`;
const buscarUsuario = async (username) =>
  await conexion.una('SELECT * FROM usuarios WHERE username = $1', [username]);

describe('módulo de login', () => {
  let app;

  beforeEach(async () => {
    await reiniciarDatos();
    app = createApp();
  });

  afterAll(async () => await limpiarEntornoPrueba());

  test('usa la BD de prueba (…_test), no la de desarrollo', async () => {
    const { nombre } = await conexion.una('SELECT current_database() AS nombre');
    expect(nombre).toBe(BD_PRUEBA);
    expect(nombre).toMatch(/_test$/);
  });

  describe('TC-01: login con credenciales válidas', () => {
    test.each(USUARIOS_SEED)('$username entra con el rol $rol', async (usuario) => {
      const respuesta = await request(app).post(RUTA_LOGIN).send(credenciales(usuario));

      expect(respuesta.status).toBe(200);
      expect(respuesta.body.usuario).toEqual({
        id: expect.any(Number),
        username: usuario.username,
        rol: usuario.rol,
      });
    });

    test('crea la sesión en una cookie protegida y no expone datos sensibles', async () => {
      const respuesta = await request(app).post(RUTA_LOGIN).send(credenciales(ADMIN));
      const cookie = cookieDe(respuesta);

      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
      expect(cookie).toMatch(/Expires=/i);
      expect(cookie).not.toMatch(/Secure/i);
      expect(JSON.stringify(respuesta.body)).not.toMatch(/password|hash|token/i);
    });

    test('marca la cookie como Secure en producción', async () => {
      const entornoAnterior = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const respuesta = await request(createApp()).post(RUTA_LOGIN).send(credenciales(ADMIN));
        expect(cookieDe(respuesta)).toMatch(/Secure/i);
      } finally {
        process.env.NODE_ENV = entornoAnterior;
      }
    });

    test('la sesión expira según JWT_EXPIRES_IN', async () => {
      const respuesta = await request(app).post(RUTA_LOGIN).send(credenciales(ADMIN));
      const token = cookieDe(respuesta).split(';')[0].split('=')[1];
      const { iat, exp, sub, rol } = jwt.verify(token, SECRETO);

      expect(exp - iat).toBe(30 * 60);
      expect(Number(sub)).toBe(respuesta.body.usuario.id);
      expect(rol).toBe(ADMIN.rol);
    });
  });

  describe('TC-02: login con credenciales inválidas', () => {
    const esperarRechazoGenerico = (respuesta) => {
      expect(respuesta.status).toBe(401);
      expect(respuesta.body).toEqual({
        error: { code: 'CREDENCIALES_INVALIDAS', message: 'Credenciales inválidas' },
      });
      expect(cookieDe(respuesta)).toBeUndefined();
    };

    test('contraseña incorrecta', async () => {
      esperarRechazoGenerico(
        await request(app).post(RUTA_LOGIN).send({ username: ADMIN.username, password: 'Incorrecta1*' })
      );
    });

    test('usuario inexistente recibe la misma respuesta', async () => {
      esperarRechazoGenerico(
        await request(app).post(RUTA_LOGIN).send({ username: 'noexiste', password: ADMIN.password })
      );
    });

    test('usuario inactivo recibe la misma respuesta aunque la contraseña sea correcta', async () => {
      await conexion.consulta('UPDATE usuarios SET activo = FALSE WHERE username = $1', [ADMIN.username]);
      esperarRechazoGenerico(await request(app).post(RUTA_LOGIN).send(credenciales(ADMIN)));
    });

    test('un intento de inyección SQL no autentica', async () => {
      esperarRechazoGenerico(
        await request(app).post(RUTA_LOGIN).send({ username: "admin' OR '1'='1", password: "' OR '1'='1" })
      );
    });

    test.each([
      ['sin campos', {}],
      ['sin contraseña', { username: 'admin' }],
      ['sin usuario', { password: 'x' }],
      ['usuario vacío', { username: '   ', password: 'x' }],
      ['usuario que no es texto', { username: { $ne: null }, password: 'x' }],
    ])('rechaza con 422 una petición %s', async (_caso, cuerpo) => {
      const respuesta = await request(app).post(RUTA_LOGIN).send(cuerpo);

      expect(respuesta.status).toBe(422);
      expect(respuesta.body.error.code).toBe('VALIDACION');
      expect(respuesta.body.error.details.length).toBeGreaterThan(0);
    });

    test('rechaza con 400 un JSON mal formado', async () => {
      const respuesta = await request(app)
        .post(RUTA_LOGIN)
        .set('Content-Type', 'application/json')
        .send('{"username":');

      expect(respuesta.status).toBe(400);
      expect(respuesta.body.error.code).toBe('SOLICITUD_INVALIDA');
    });
  });

  describe('TC-03: contraseñas almacenadas con hash', () => {
    test.each(USUARIOS_SEED)('$username no guarda texto plano', async ({ username, password }) => {
      const { password_hash: hash } = await buscarUsuario(username);

      expect(hash).not.toBe(password);
      expect(hash).toMatch(/^\$2/);
      expect(bcrypt.compareSync(password, hash)).toBe(true);
    });
  });

  describe('límite de intentos', () => {
    const fallar = (destino, username = ADMIN.username) =>
      request(destino).post(RUTA_LOGIN).send({ username, password: 'Incorrecta1*' });

    test('el sexto intento fallido responde 429, incluso con la contraseña correcta', async () => {
      for (let i = 0; i < 5; i += 1) {
        expect((await fallar(app)).status).toBe(401);
      }

      const respuesta = await request(app).post(RUTA_LOGIN).send(credenciales(ADMIN));
      expect(respuesta.status).toBe(429);
      expect(respuesta.body.error.code).toBe('DEMASIADOS_INTENTOS');
    });

    test('no bloquea a otro usuario ni cuenta los inicios de sesión exitosos', async () => {
      for (let i = 0; i < 5; i += 1) await fallar(app);
      const [, otro] = USUARIOS_SEED;
      expect((await request(app).post(RUTA_LOGIN).send(credenciales(otro))).status).toBe(200);

      const appNueva = createApp();
      for (let i = 0; i < 6; i += 1) {
        expect((await request(appNueva).post(RUTA_LOGIN).send(credenciales(ADMIN))).status).toBe(200);
      }
    });

    test('no se puede evadir cambiando mayúsculas en el usuario', async () => {
      for (let i = 0; i < 5; i += 1) await fallar(app);
      expect((await fallar(app, ADMIN.username.toUpperCase())).status).toBe(429);
    });
  });

  describe('sesión', () => {
    const tokenDe = async (username, opciones = {}) => {
      const { id, rol } = await buscarUsuario(username);
      return jwt.sign({ username, rol }, SECRETO, {
        subject: String(id),
        expiresIn: '30m',
        ...opciones,
      });
    };
    const pedirPerfil = (token) => request(app).get(RUTA_PERFIL).set('Cookie', comoCookie(token));

    test.each(USUARIOS_SEED)('/me devuelve a $username su rol $rol', async (usuario) => {
      const agente = request.agent(app);
      await agente.post(RUTA_LOGIN).send(credenciales(usuario));

      const respuesta = await agente.get(RUTA_PERFIL);

      expect(respuesta.status).toBe(200);
      expect(respuesta.body.usuario.username).toBe(usuario.username);
      expect(respuesta.body.usuario.rol).toBe(usuario.rol);
      expect(JSON.stringify(respuesta.body)).not.toMatch(/password|hash/i);
      expect(respuesta.headers['cache-control']).toBe('no-store');
    });

    test('cada petición válida renueva la sesión por inactividad', async () => {
      const respuesta = await pedirPerfil(await tokenDe(ADMIN.username, { expiresIn: '1m' }));
      const { iat, exp } = jwt.decode(cookieDe(respuesta).split(';')[0].split('=')[1]);

      expect(exp - iat).toBe(30 * 60);
    });

    test('sin cookie responde 401', async () => {
      const respuesta = await request(app).get(RUTA_PERFIL);
      expect(respuesta.status).toBe(401);
      expect(respuesta.body.error.code).toBe('NO_AUTENTICADO');
    });

    test('un token expirado responde 401', async () => {
      const respuesta = await pedirPerfil(await tokenDe(ADMIN.username, { expiresIn: -10 }));
      expect(respuesta.status).toBe(401);
      expect(respuesta.body.error.code).toBe('SESION_INVALIDA');
      expect(cookieDe(respuesta)).toBeUndefined();
    });

    test('un token firmado con otra clave responde 401', async () => {
      const token = jwt.sign({ rol: 'ADMINISTRADOR' }, 'otra-clave-distinta-de-mas-de-32-caracteres', {
        subject: '1',
      });
      expect((await pedirPerfil(token)).status).toBe(401);
    });

    test('un token manipulado responde 401', async () => {
      const [cabecera, , firma] = (await tokenDe('caja')).split('.');
      const datos = Buffer.from(JSON.stringify({ sub: '1', rol: 'ADMINISTRADOR' })).toString('base64url');
      expect((await pedirPerfil(`${cabecera}.${datos}.${firma}`)).status).toBe(401);
    });

    test('un token sin firma (alg none) responde 401', async () => {
      const b64 = (valor) => Buffer.from(JSON.stringify(valor)).toString('base64url');
      const token = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: '1' })}.`;
      expect((await pedirPerfil(token)).status).toBe(401);
    });

    test('un usuario desactivado pierde el acceso de inmediato', async () => {
      const token = await tokenDe(ADMIN.username);
      await conexion.consulta('UPDATE usuarios SET activo = FALSE WHERE username = $1', [ADMIN.username]);
      expect((await pedirPerfil(token)).status).toBe(401);
    });

    test('un usuario eliminado pierde el acceso', async () => {
      const token = await tokenDe(ADMIN.username);
      await conexion.consulta('DELETE FROM usuarios WHERE username = $1', [ADMIN.username]);
      expect((await pedirPerfil(token)).status).toBe(401);
    });

    test('logout borra la cookie y es idempotente', async () => {
      const agente = request.agent(app);
      await agente.post(RUTA_LOGIN).send(credenciales(ADMIN));

      const salida = await agente.post('/api/auth/logout');
      expect(salida.status).toBe(204);
      expect(cookieDe(salida)).toMatch(/Expires=Thu, 01 Jan 1970/);
      expect((await agente.get(RUTA_PERFIL)).status).toBe(401);

      expect((await agente.post('/api/auth/logout')).status).toBe(204);
    });
  });

  describe('permisos por rol', () => {
    const ROLES_PERMITIDOS = ['ADMINISTRADOR', 'BODEGUERO'];
    let appRoles;

    const iniciarSesionComo = async (usuario) => {
      const agente = request.agent(app);
      await agente.post(RUTA_LOGIN).send(credenciales(usuario));
      const cookie = cookieDe(await agente.get(RUTA_PERFIL)).split(';')[0];
      return request(appRoles).get('/solo-algunos-roles').set('Cookie', cookie);
    };

    beforeEach(() => {
      appRoles = express();
      appRoles.use(cookieParser());
      appRoles.get('/solo-algunos-roles', authenticate, authorize(...ROLES_PERMITIDOS), (req, res) =>
        res.json({ ok: true })
      );
      appRoles.get('/sin-authenticate', authorize('ADMINISTRADOR'), (req, res) => res.json({ ok: true }));
      appRoles.use(errorHandler);
    });

    test.each(USUARIOS_SEED)('$rol recibe la respuesta que le corresponde', async (usuario) => {
      const respuesta = await iniciarSesionComo(usuario);

      if (ROLES_PERMITIDOS.includes(usuario.rol)) {
        expect(respuesta.status).toBe(200);
      } else {
        expect(respuesta.status).toBe(403);
        expect(respuesta.body.error.code).toBe('SIN_PERMISO');
      }
    });

    test('un cambio de rol en la BD aplica aunque el token diga otra cosa', async () => {
      const { id, username } = await buscarUsuario('caja');
      const tokenConRolAntiguo = jwt.sign({ username, rol: 'ADMINISTRADOR' }, SECRETO, {
        subject: String(id),
        expiresIn: '30m',
      });

      const respuesta = await request(appRoles)
        .get('/solo-algunos-roles')
        .set('Cookie', comoCookie(tokenConRolAntiguo));

      expect(respuesta.status).toBe(403);
    });

    test('authorize sin authenticate responde 401, no deja pasar', async () => {
      expect((await request(appRoles).get('/sin-authenticate')).status).toBe(401);
    });

    test('las rutas de /api no declaradas exigen sesión', async () => {
      expect((await request(app).get('/api/ruta-futura')).status).toBe(401);
    });

    test('con sesión, una ruta de /api inexistente responde 404', async () => {
      const agente = request.agent(app);
      await agente.post(RUTA_LOGIN).send(credenciales(ADMIN));
      const respuesta = await agente.get('/api/ruta-futura');

      expect(respuesta.status).toBe(404);
      expect(respuesta.body.error.code).toBe('NO_ENCONTRADO');
    });
  });

  describe('aplicación', () => {
    test('/api/health sigue público', async () => {
      const respuesta = await request(app).get('/api/health');
      expect(respuesta.status).toBe(200);
      expect(respuesta.body).toEqual({ ok: true });
    });

    test('sirve la pantalla de login con cabeceras de seguridad', async () => {
      const respuesta = await request(app).get('/');

      expect(respuesta.status).toBe(200);
      expect(respuesta.text).toContain('id="form-login"');
      expect(respuesta.headers['content-security-policy']).toContain("default-src 'self'");
      expect(respuesta.headers['x-powered-by']).toBeUndefined();
    });

    test.each([
      ['ausente', undefined],
      ['demasiado corta', 'corta'],
    ])('no arranca con JWT_SECRET %s', (_caso, valor) => {
      const secretoAnterior = process.env.JWT_SECRET;
      if (valor === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = valor;
      try {
        expect(() => createApp()).toThrow(/JWT_SECRET/);
      } finally {
        process.env.JWT_SECRET = secretoAnterior;
      }
    });

    test('un error inesperado responde 500 sin filtrar detalles', async () => {
      const consola = jest.spyOn(console, 'error').mockImplementation(() => {});
      await conexion.consulta('ALTER TABLE usuarios RENAME TO usuarios_temporal');
      try {
        const respuesta = await request(app).post(RUTA_LOGIN).send(credenciales(ADMIN));

        expect(respuesta.status).toBe(500);
        expect(respuesta.body).toEqual({
          error: { code: 'ERROR_INTERNO', message: 'Ocurrió un error interno' },
        });
      } finally {
        await conexion.consulta('ALTER TABLE usuarios_temporal RENAME TO usuarios');
        consola.mockRestore();
      }
    });
  });
});
