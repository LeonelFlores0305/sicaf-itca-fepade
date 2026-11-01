require('dotenv').config({ quiet: true });
const jwt = require('jsonwebtoken');

const LONGITUD_MINIMA_SECRETO = 32;

function obtenerRondasBcrypt() {
  const valor = process.env.BCRYPT_ROUNDS;
  if (!valor) return 10;

  const rondas = Number(valor);
  if (!Number.isInteger(rondas) || rondas < 4 || rondas > 31) {
    throw new Error('BCRYPT_ROUNDS debe ser un entero entre 4 y 31');
  }
  return rondas;
}

function obtenerConfigJwt() {
  const secreto = process.env.JWT_SECRET;
  if (!secreto || secreto.length < LONGITUD_MINIMA_SECRETO) {
    throw new Error(`JWT_SECRET es obligatoria y debe tener al menos ${LONGITUD_MINIMA_SECRETO} caracteres`);
  }

  const expiraEn = process.env.JWT_EXPIRES_IN || '30m';
  try {
    jwt.sign({}, secreto, { expiresIn: expiraEn });
  } catch {
    throw new Error('JWT_EXPIRES_IN no tiene un formato válido (ejemplos: 30m, 1h)');
  }

  return { secreto, expiraEn };
}

module.exports = { obtenerConfigJwt, obtenerRondasBcrypt };
