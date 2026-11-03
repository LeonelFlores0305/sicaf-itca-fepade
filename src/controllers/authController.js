const { construirMenu } = require('../config/menu');
const authService = require('../services/authService');
const { establecerCookieSesion, limpiarCookieSesion } = require('../utils/cookieSesion');

async function login(req, res) {
  const { username, password } = req.body;
  const { usuario, token } = await authService.iniciarSesion(username, password);
  establecerCookieSesion(res, token);
  res.json({ usuario, menu: construirMenu(usuario.rol) });
}

function logout(req, res) {
  limpiarCookieSesion(res);
  res.status(204).end();
}

function perfil(req, res) {
  res.json({ usuario: req.user, menu: construirMenu(req.user.rol) });
}

module.exports = { login, logout, perfil };
