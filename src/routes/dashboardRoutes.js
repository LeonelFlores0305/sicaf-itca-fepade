const express = require('express');
const PERMISOS = require('../config/permisos');
const dashboardController = require('../controllers/dashboardController');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const { esquemaRango } = require('../utils/esquemas');
const { inicioDeMesLocal } = require('../utils/fechas');

const router = express.Router();

// desde–hasta solo afecta a las mermas del período (TC-32); sin fechas: del 1 del mes a hoy.
router.get(
  '/',
  authorize(...PERMISOS.dashboard.lectura),
  validate(esquemaRango({}, { desdePorDefecto: inicioDeMesLocal }), 'query'),
  dashboardController.resumen
);

module.exports = router;
