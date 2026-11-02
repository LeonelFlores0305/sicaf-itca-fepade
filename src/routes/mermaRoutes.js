const express = require('express');
const { z } = require('zod');
const PERMISOS = require('../config/permisos');
const mermaController = require('../controllers/mermaController');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const { cantidad, esquemaRango, idEntero, opcionesObjeto, textoObligatorio } = require('../utils/esquemas');

const TIPOS = ['TECNICA', 'FACTOR_HUMANO'];

// RF-09: insumo, cantidad > 0, tipo y motivo. Fecha y usuario los pone el servidor.
const esquemaMerma = z.strictObject(
  {
    producto_id: idEntero('El insumo'),
    tipo: z.enum(TIPOS, { error: 'El tipo debe ser TECNICA o FACTOR_HUMANO' }),
    cantidad: cantidad('La cantidad', { positiva: true }),
    motivo: textoObligatorio('El motivo', 200),
  },
  opcionesObjeto
);

const puedeLeer = authorize(...PERMISOS.mermas.lectura);
const puedeEscribir = authorize(...PERMISOS.mermas.escritura);

const router = express.Router();

router.get('/', puedeLeer, validate(esquemaRango(), 'query'), mermaController.historial);
router.post('/', puedeEscribir, validate(esquemaMerma), mermaController.registrar);

module.exports = router;
