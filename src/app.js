const path = require('path');
const cookieParser = require('cookie-parser');
const express = require('express');
const helmet = require('helmet');
const { obtenerConfigJwt } = require('./config/auth');
const authenticate = require('./middlewares/authenticate');
const errorHandler = require('./middlewares/errorHandler');
const crearAuthRoutes = require('./routes/authRoutes');
const compraRoutes = require('./routes/compraRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const inventarioRoutes = require('./routes/inventarioRoutes');
const productoRoutes = require('./routes/productoRoutes');
const mermaRoutes = require('./routes/mermaRoutes');
const produccionRoutes = require('./routes/produccionRoutes');
const recetaRoutes = require('./routes/recetaRoutes');
const reporteRoutes = require('./routes/reporteRoutes');
const usuarioRoutes = require('./routes/usuarioRoutes');
const conexion = require('./db/connection');
const { NotFoundError } = require('./utils/errores');

/**
 * Cuántos proxies hay delante de la app (Express "trust proxy"). En despliegue (Northflank) un proxy
 * termina HTTPS: sin esto, req.ip sería la IP del proxy y el límite de intentos de login (por IP +
 * usuario) bloquearía a todos a la vez. TRUST_PROXY: número de saltos, false, o lista de IPs/subredes.
 * Por defecto 1 en producción y false en local. Nunca true: cualquiera podría falsificar su IP con
 * X-Forwarded-For (express-rate-limit lo rechaza).
 */
function confianzaProxy(valor = process.env.TRUST_PROXY) {
  if (valor === undefined || valor === '') return process.env.NODE_ENV === 'production' ? 1 : false;
  if (valor === 'false') return false;
  if (valor === 'true') throw new Error('TRUST_PROXY=true no es seguro: indica el número de proxies (p. ej. 1)');
  return /^\d+$/.test(valor) ? Number(valor) : valor;
}

function createApp() {
  // La app no arranca con una configuración de sesión inválida.
  obtenerConfigJwt();

  const app = express();
  app.set('trust proxy', confianzaProxy());

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // Estilos y fuentes salen solo del propio servidor; ninguna petición a terceros.
          styleSrc: ["'self'"],
          fontSrc: ["'self'"],
          // En desarrollo se sirve por HTTP: forzar HTTPS rompería los recursos locales.
          upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
        },
      },
    })
  );
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  // Comprueba también la BD (TC-35, health check del despliegue). Sin datos ni detalles del error.
  app.get('/api/health/bd', async (req, res) => {
    try {
      await conexion.consulta('SELECT 1');
      res.json({ ok: true, bd: true });
    } catch {
      res.status(503).json({ ok: false, bd: false });
    }
  });
  app.use('/api/auth', crearAuthRoutes());

  // Todo lo que se monte de aquí en adelante queda protegido por defecto.
  app.use('/api', authenticate);

  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/productos', productoRoutes);
  app.use('/api/inventario', inventarioRoutes);
  app.use('/api/recetas', recetaRoutes);
  app.use('/api/produccion', produccionRoutes);
  app.use('/api/mermas', mermaRoutes);
  app.use('/api/reportes', reporteRoutes);
  app.use('/api/compras', compraRoutes);
  app.use('/api/usuarios', usuarioRoutes);

  app.use('/api', () => {
    throw new NotFoundError();
  });

  app.use(errorHandler);

  return app;
}

module.exports = createApp;
module.exports.confianzaProxy = confianzaProxy;
