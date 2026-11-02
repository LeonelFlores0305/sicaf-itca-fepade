const express = require('express');
const { z } = require('zod');
const PERMISOS = require('../config/permisos');
const reporteController = require('../controllers/reporteController');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const { TIPOS_REPORTE } = require('../services/reporteService');
const { esquemaRango } = require('../utils/esquemas');

const FORMATOS = ['json', 'pdf', 'xlsx'];

const esquemaTipo = z.object({
  tipo: z.enum(TIPOS_REPORTE, { error: `El reporte debe ser uno de: ${TIPOS_REPORTE.join(', ')}` }),
});

// Filtro desde–hasta en todos los reportes (TC-24); el kardex además pide el insumo.
const esquemaFiltro = esquemaRango({
  formato: z.enum(FORMATOS, { error: `El formato debe ser uno de: ${FORMATOS.join(', ')}` }).default('json'),
  producto_id: z
    .string()
    .regex(/^[1-9]\d{0,14}$/, 'El insumo no es válido')
    .transform(Number)
    .optional(),
});

const router = express.Router();

router.get(
  '/:tipo',
  authorize(...PERMISOS.reportes.lectura),
  validate(esquemaTipo, 'params'),
  validate(esquemaFiltro, 'query'),
  reporteController.generar
);

module.exports = router;
