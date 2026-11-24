const express = require('express');
const { z } = require('zod');
const PERMISOS = require('../config/permisos');
const dashboardController = require('../controllers/dashboardController');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const { esquemaRango } = require('../utils/esquemas');
const { inicioDeMesLocal } = require('../utils/fechas');
const { PERIODOS } = require('../services/dashboardService');

const router = express.Router();

// periodo (hoy, 14d, 1m, 2m, 3m): el filtro del panel; fija el rango de las mermas y de las tendencias.
// Sin periodo, desde–hasta solo afecta a las mermas del período (TC-32); sin fechas: del 1 del mes a hoy.
const periodo = z
  .enum(Object.keys(PERIODOS), { error: `El período debe ser uno de: ${Object.keys(PERIODOS).join(', ')}` })
  .optional();

router.get(
  '/',
  authorize(...PERMISOS.dashboard.lectura),
  validate(esquemaRango({ periodo }, { desdePorDefecto: inicioDeMesLocal }), 'query'),
  dashboardController.resumen
);

module.exports = router;
