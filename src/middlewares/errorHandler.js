const { AppError } = require('../utils/errores');

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
  }

  // Errores de express.json (JSON mal formado, cuerpo muy grande). Su cuerpo puede traer contraseñas: no se registra.
  if (err.expose && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({
      error: { code: 'SOLICITUD_INVALIDA', message: 'La solicitud no es válida' },
    });
  }

  console.error(err);
  return res.status(500).json({
    error: { code: 'ERROR_INTERNO', message: 'Ocurrió un error interno' },
  });
}

module.exports = errorHandler;
