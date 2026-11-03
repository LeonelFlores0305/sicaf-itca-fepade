const express = require('express');
const { z } = require('zod');
const PERMISOS = require('../config/permisos');
const productoController = require('../controllers/productoController');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const { cantidad, textoObligatorio, textoOpcional, opcionesObjeto, esquemaId } = require('../utils/esquemas');

const UNIDADES = ['Libra', 'Litro', 'Kilogramo', 'Unidad'];

const camposEditables = {
  nombre: textoObligatorio('El nombre', 100),
  unidad: z.enum(UNIDADES, { error: `La unidad debe ser una de: ${UNIDADES.join(', ')}` }),
  familia: textoOpcional('La familia', 50),
  stock_minimo: cantidad('El stock mínimo'),
};

const esquemaCrear = z.strictObject(
  { ...camposEditables, stock_inicial: cantidad('El stock inicial').default(0) },
  opcionesObjeto
);

// El stock actual nunca se edita directamente. El inicial sí: si se omite, queda como estaba.
const esquemaActualizar = z.strictObject(
  { ...camposEditables, stock_inicial: cantidad('El stock inicial').optional() },
  opcionesObjeto
);

const puedeLeer = authorize(...PERMISOS.productos.lectura);
const puedeEscribir = authorize(...PERMISOS.productos.escritura);
const validarId = validate(esquemaId, 'params');

const router = express.Router();

router.get('/', puedeLeer, productoController.listar);
router.post('/', puedeEscribir, validate(esquemaCrear), productoController.crear);
router.get('/:id', puedeLeer, validarId, productoController.obtener);
router.put('/:id', puedeEscribir, validarId, validate(esquemaActualizar), productoController.actualizar);
router.delete('/:id', puedeEscribir, validarId, productoController.eliminar);

module.exports = router;
