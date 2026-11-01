const express = require('express');
const { z } = require('zod');
const PERMISOS = require('../config/permisos');
const recetaController = require('../controllers/recetaController');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const { cantidad, idEntero, textoObligatorio, opcionesObjeto, esquemaId } = require('../utils/esquemas');

const MAXIMO_INGREDIENTES = 50;

const esquemaIngrediente = z.strictObject(
  {
    producto_id: idEntero('El insumo'),
    // Admite decimales pequeños (0.02 L), redondeados a 4 cifras.
    cantidad_por_porcion: cantidad('La cantidad por porción', { positiva: true }),
  },
  opcionesObjeto
);

// RF-06: nombre, al menos un ingrediente y ningún insumo repetido.
const esquemaReceta = z.strictObject(
  {
    nombre: textoObligatorio('El nombre', 100),
    ingredientes: z
      .array(esquemaIngrediente, { error: 'Los ingredientes son obligatorios' })
      .min(1, 'La receta necesita al menos un ingrediente')
      .max(MAXIMO_INGREDIENTES, `La receta admite hasta ${MAXIMO_INGREDIENTES} ingredientes`)
      .superRefine((ingredientes, ctx) => {
        const vistos = new Set();
        ingredientes.forEach(({ producto_id }, indice) => {
          if (vistos.has(producto_id)) {
            ctx.addIssue({
              code: 'custom',
              path: [indice, 'producto_id'],
              message: 'El insumo está repetido en la receta',
            });
          }
          vistos.add(producto_id);
        });
      }),
  },
  opcionesObjeto
);

const puedeLeer = authorize(...PERMISOS.recetas.lectura);
const puedeEscribir = authorize(...PERMISOS.recetas.escritura);
const validarId = validate(esquemaId, 'params');

const router = express.Router();

router.get('/', puedeLeer, recetaController.listar);
router.post('/', puedeEscribir, validate(esquemaReceta), recetaController.crear);
router.get('/:id', puedeLeer, validarId, recetaController.obtener);
router.put('/:id', puedeEscribir, validarId, validate(esquemaReceta), recetaController.actualizar);
router.delete('/:id', puedeEscribir, validarId, recetaController.eliminar);

module.exports = router;
