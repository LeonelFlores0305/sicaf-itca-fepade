const jwt = require('jsonwebtoken');

const NOMBRE_COOKIE = 'sicaf_sesion';

const opcionesCookie = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
});

function establecerCookieSesion(res, token) {
  // La cookie expira junto con el token para que ambos tengan la misma duración.
  const { exp } = jwt.decode(token);
  res.cookie(NOMBRE_COOKIE, token, { ...opcionesCookie(), expires: new Date(exp * 1000) });
}

function limpiarCookieSesion(res) {
  res.clearCookie(NOMBRE_COOKIE, opcionesCookie());
}

module.exports = { NOMBRE_COOKIE, establecerCookieSesion, limpiarCookieSesion };
