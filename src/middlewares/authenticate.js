const authService = require('../services/authService');
const { NOMBRE_COOKIE, establecerCookieSesion } = require('../utils/cookieSesion');
const { UnauthorizedError } = require('../utils/errores');

async function authenticate(req, res, next) {
  const token = req.cookies?.[NOMBRE_COOKIE];
  if (!token) throw new UnauthorizedError();

  req.user = await authService.validarSesion(token);
  // Renovar en cada petición válida convierte la expiración en timeout por inactividad.
  establecerCookieSesion(res, authService.emitirToken(req.user));
  next();
}

module.exports = authenticate;
