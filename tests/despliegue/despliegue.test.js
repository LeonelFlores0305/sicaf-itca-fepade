// Ajustes de despliegue (Sprint 5, RNF-07): proxy delante de la app y health check con la BD.
const { configurarEntornoPrueba, reiniciarDatos, limpiarEntornoPrueba } = require('../helpers/bdPrueba');

configurarEntornoPrueba();

const request = require('supertest');
const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');
const { confianzaProxy } = require('../../src/app');

describe('despliegue', () => {
  const entornoOriginal = { NODE_ENV: process.env.NODE_ENV, TRUST_PROXY: process.env.TRUST_PROXY };

  beforeAll(() => reiniciarDatos());
  afterEach(() => {
    for (const [clave, valor] of Object.entries(entornoOriginal)) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
  });
  afterAll(() => limpiarEntornoPrueba());

  describe('trust proxy', () => {
    test.each([
      ['local, sin variable', {}, false],
      ['producción, sin variable: un proxy (Northflank)', { NODE_ENV: 'production' }, 1],
      ['número de saltos', { TRUST_PROXY: '2' }, 2],
      ['desactivado a mano en producción', { NODE_ENV: 'production', TRUST_PROXY: 'false' }, false],
      ['lista de subredes', { TRUST_PROXY: 'loopback, 10.0.0.0/8' }, 'loopback, 10.0.0.0/8'],
    ])('%s', (caso, entorno, esperado) => {
      delete process.env.TRUST_PROXY;
      delete process.env.NODE_ENV;
      Object.assign(process.env, entorno);
      expect(confianzaProxy()).toEqual(esperado);
    });

    test('TRUST_PROXY=true se rechaza: permitiría falsificar la IP', () => {
      process.env.TRUST_PROXY = 'true';
      expect(() => confianzaProxy()).toThrow(/no es seguro/);
    });

    // Detrás del proxy todas las peticiones llegan desde la IP del proxy. Con trust proxy, el límite
    // de login usa la IP real del cliente (X-Forwarded-For): bloquear a uno no bloquea a los demás.
    test('con un proxy, el límite de intentos de login es por cliente, no global', async () => {
      process.env.TRUST_PROXY = '1';
      const app = createApp();
      const intento = (ip) =>
        request(app).post('/api/auth/login').set('X-Forwarded-For', ip).send({ username: 'admin', password: 'incorrecta' });

      for (let i = 0; i < 5; i += 1) expect((await intento('203.0.113.10')).status).toBe(401);
      expect((await intento('203.0.113.10')).status).toBe(429);
      expect((await intento('198.51.100.20')).status).toBe(401);
    });
  });

  describe('/api/health/bd', () => {
    test('responde 200 cuando la BD contesta', async () => {
      const respuesta = await request(createApp()).get('/api/health/bd');
      expect(respuesta.status).toBe(200);
      expect(respuesta.body).toEqual({ ok: true, bd: true });
    });

    test('responde 503 sin detalles cuando la BD falla', async () => {
      jest.spyOn(conexion, 'consulta').mockRejectedValueOnce(new Error('connection refused 10.0.0.5'));
      const respuesta = await request(createApp()).get('/api/health/bd');
      jest.restoreAllMocks();
      expect(respuesta.status).toBe(503);
      expect(respuesta.body).toEqual({ ok: false, bd: false });
    });

    test('no requiere sesión (lo usa el health check de la plataforma)', async () => {
      expect((await request(createApp()).get('/api/health/bd')).status).toBe(200);
    });
  });
});
