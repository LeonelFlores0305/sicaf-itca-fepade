const { ValidationError } = require('../utils/errores');

function validate(esquema, fuente = 'body') {
  return (req, res, next) => {
    const resultado = esquema.safeParse(req[fuente] ?? {});
    if (!resultado.success) {
      throw new ValidationError(
        resultado.error.issues.map(({ path, message }) => ({
          campo: path.join('.'),
          mensaje: message,
        }))
      );
    }
    req[fuente] = resultado.data;
    next();
  };
}

module.exports = validate;
