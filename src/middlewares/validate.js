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
    // En Express 5 req.query es un getter: asignarlo se ignora sin error y el controlador recibiría
    // los textos sin validar. Se redefine en la propia petición para que llegue lo ya transformado.
    Object.defineProperty(req, fuente, { value: resultado.data, writable: true, configurable: true, enumerable: true });
    next();
  };
}

module.exports = validate;
