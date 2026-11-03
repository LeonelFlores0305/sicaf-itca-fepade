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
const { NotFoundError } = require('./utils/errores');

function createApp() {
  // La app no arranca con una configuración de sesión inválida.
  obtenerConfigJwt();

  const app = express();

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
