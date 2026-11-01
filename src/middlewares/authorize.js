const { ForbiddenError, UnauthorizedError } = require('../utils/errores');

// Debe usarse siempre después de authenticate.
function authorize(...rolesPermitidos) {
  return (req, res, next) => {
    if (!req.user) throw new UnauthorizedError();
    if (!rolesPermitidos.includes(req.user.rol)) throw new ForbiddenError();
    next();
  };
}

module.exports = authorize;
