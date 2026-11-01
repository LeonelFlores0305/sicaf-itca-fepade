const express = require('express');
const PERMISOS = require('../config/permisos');
const usuarioController = require('../controllers/usuarioController');
const authorize = require('../middlewares/authorize');

const router = express.Router();

router.get('/', authorize(...PERMISOS.usuarios.lectura), usuarioController.listar);

module.exports = router;
