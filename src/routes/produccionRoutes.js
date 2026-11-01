const express = require('express');
const { z } = require('zod');
const PERMISOS = require('../config/permisos');
const produccionController = require('../controllers/produccionController');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const { cantidad, idEntero, opcionesObjeto, esquemaId } = require('../utils/esquemas');
const { esDiaValido } = require('../utils/fechas');

const PORCIONES_MAXIMAS = 10_000;

// RF-08: consumo real opcional por ingrediente (0 se admite: no se usó nada de ese insumo).
const esquemaConsumoReal = z.strictObject(
  {
    producto_id: idEntero('El insumo'),
    cantidad_real: cantidad('La cantidad real'),
  },
  opcionesObjeto
);

const esquemaProduccion = z.strictObject(
  {
    receta_id: idEntero('La receta'),
    porciones: z
      .number({ error: ({ input }) => (input === undefined ? 'Las porciones son obligatorias' : 'Las porciones deben ser un número') })
      .int('Las porciones deben ser un número entero')
      .positive('Las porciones deben ser mayores que 0')
      .max(PORCIONES_MAXIMAS, `Las porciones no pueden ser más de ${PORCIONES_MAXIMAS}`),
    consumo_real: z
      .array(esquemaConsumoReal, { error: 'El consumo real debe ser una lista' })
      .default([])
      .superRefine((lineas, ctx) => {
        const vistos = new Set();
        lineas.forEach(({ producto_id }, indice) => {
          if (vistos.has(producto_id)) {
            ctx.addIssue({ code: 'custom', path: [indice, 'producto_id'], message: 'El insumo está repetido en el consumo real' });
          }
          vistos.add(producto_id);
        });
      }),
  },
  opcionesObjeto
);

const esquemaFiltro = z.object({
  fecha: z
    .string({ error: 'La fecha debe tener el formato AAAA-MM-DD' })
    .refine(esDiaValido, 'La fecha debe ser un día válido con el formato AAAA-MM-DD')
    .optional(),
});

const puedeLeer = authorize(...PERMISOS.produccion.lectura);
const puedeEscribir = authorize(...PERMISOS.produccion.escritura);

const router = express.Router();

router.get('/', puedeLeer, validate(esquemaFiltro, 'query'), produccionController.listar);
router.post('/', puedeEscribir, validate(esquemaProduccion), produccionController.registrar);
router.get('/:id', puedeLeer, validate(esquemaId, 'params'), produccionController.obtener);

module.exports = router;
