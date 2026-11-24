const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { obtenerConfigJwt, obtenerRondasBcrypt } = require('../config/auth');
const usuarioModel = require('../models/usuarioModel');
const { UnauthorizedError } = require('../utils/errores');

const ALGORITMO_JWT = 'HS256';

let hashFicticio;

// Comparar contra este hash cuando el usuario no existe iguala el tiempo de respuesta.
function obtenerHashFicticio() {
  hashFicticio ??= bcrypt.hash('hash-ficticio-sin-usuario', obtenerRondasBcrypt());
  return hashFicticio;
}

const aUsuarioPublico = ({ id, username, rol }) => ({ id, username, rol });

function emitirToken({ id, username, rol }) {
  const { secreto, expiraEn } = obtenerConfigJwt();
  return jwt.sign({ username, rol }, secreto, {
    subject: String(id),
    expiresIn: expiraEn,
    algorithm: ALGORITMO_JWT,
  });
}

async function iniciarSesion(username, password) {
  const usuario = await usuarioModel.buscarPorUsername(username);
  const hash = usuario?.password_hash ?? (await obtenerHashFicticio());
  const coincide = await bcrypt.compare(password, hash);

  if (!usuario || !usuario.activo || !coincide) {
    throw new UnauthorizedError('CREDENCIALES_INVALIDAS', 'Credenciales inválidas');
  }

  return { usuario: aUsuarioPublico(usuario), token: emitirToken(usuario) };
}

// El rol y el estado se leen de la BD: un cambio aplica sin esperar a que expire el token.
async function validarSesion(token) {
  const { secreto } = obtenerConfigJwt();
  let datos;
  try {
    datos = jwt.verify(token, secreto, { algorithms: [ALGORITMO_JWT] });
  } catch {
    throw new UnauthorizedError('SESION_INVALIDA', 'La sesión no es válida o expiró');
  }

  const usuario = await usuarioModel.buscarPorId(Number(datos.sub));
  if (!usuario || !usuario.activo) {
    throw new UnauthorizedError('SESION_INVALIDA', 'La sesión no es válida o expiró');
  }
  return aUsuarioPublico(usuario);
}

module.exports = { iniciarSesion, validarSesion, emitirToken };
