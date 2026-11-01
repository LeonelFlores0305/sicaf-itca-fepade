const express = require('express');
const { z } = require('zod');
const authController = require('../controllers/authController');
const authenticate = require('../middlewares/authenticate');
const crearLimiteLogin = require('../middlewares/limiteLogin');
const validate = require('../middlewares/validate');

const esquemaLogin = z.object({
  username: z.string({ error: 'El usuario es obligatorio' }).trim().min(1, 'El usuario es obligatorio').max(64),
  password: z.string({ error: 'La contraseña es obligatoria' }).min(1, 'La contraseña es obligatoria').max(128),
});

function crearAuthRoutes() {
  const router = express.Router();

  router.post('/login', validate(esquemaLogin), crearLimiteLogin(), authController.login);
  router.post('/logout', authController.logout);
  router.get('/me', authenticate, authController.perfil);

  return router;
}

module.exports = crearAuthRoutes;
