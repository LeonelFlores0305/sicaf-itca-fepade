const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { AppError } = require('../utils/errores');

const VENTANA_MS = 15 * 60 * 1000;
const INTENTOS_FALLIDOS = 5;

// Debe ir después de validate: la clave usa el username ya validado.
function crearLimiteLogin() {
  return rateLimit({
    windowMs: VENTANA_MS,
    limit: INTENTOS_FALLIDOS,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${req.body.username.toLowerCase()}`,
    handler: (req, res, next) =>
      next(new AppError(429, 'DEMASIADOS_INTENTOS', 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo')),
  });
}

module.exports = crearLimiteLogin;
