const { configurarEntornoPrueba, reiniciarDatos, limpiarEntornoPrueba } = require('../helpers/bdPrueba');

const dirTemporal = configurarEntornoPrueba();

const request = require('supertest');
const createApp = require('../../src/app');
const conexion = require('../../src/db/connection');
const { USUARIOS_SEED } = require('../../src/db/seed');

// La pantalla previa al login se sirve a cualquiera: no debe revelar nada del sistema.
describe('pantalla pública de inicio de sesión', () => {
  let app;

  beforeEach(() => {
    reiniciarDatos(conexion.db);
    app = createApp();
  });

  afterAll(() => limpiarEntornoPrueba(conexion.db, dirTemporal));

  test('no contiene insumos ni cantidades de la base de datos', async () => {
    const { text } = await request(app).get('/');
    const nombres = conexion.db.prepare('SELECT nombre FROM productos').all().map(({ nombre }) => nombre);

    expect(nombres.length).toBeGreaterThan(0);
    nombres.forEach((nombre) => {
      expect(text).not.toMatch(new RegExp(`\\b${nombre}\\b`));
    });
    expect(text).not.toMatch(/\d\s?(lb|L)\b/);
    expect(text).not.toMatch(/kardex/i);
  });

  test('no contiene usuarios del seed', async () => {
    const { text } = await request(app).get('/');
    USUARIOS_SEED.forEach(({ username, password }) => {
      expect(text).not.toMatch(new RegExp(`\\b${username}\\b`));
      expect(text).not.toContain(password);
    });
  });

  test('no carga recursos externos', async () => {
    const { text } = await request(app).get('/');
    expect(text).not.toMatch(/(src|href)="(https?:)?\/\//);
  });

  test('la política de seguridad solo admite estilos y fuentes propios', async () => {
    const { headers } = await request(app).get('/');
    const directivas = headers['content-security-policy'].split(';');

    expect(directivas).toContain("style-src 'self'");
    expect(directivas).toContain("font-src 'self'");
    expect(directivas.join(';')).not.toContain('https:');
  });

  test('muestra el logo institucional con texto alternativo', async () => {
    const { text } = await request(app).get('/');
    expect(text).toContain('alt="ITCA FEPADE"');

    const logo = await request(app).get('/img/logo-itca-fepade.png');
    expect(logo.status).toBe(200);
    expect(logo.headers['content-type']).toBe('image/png');
  });

  test.each(['400', '500', '600'])('sirve la fuente propia de peso %s', async (peso) => {
    const respuesta = await request(app).get(`/fuentes/ibm-plex-sans-latin-${peso}-normal.woff2`);
    expect(respuesta.status).toBe(200);
  });
});
