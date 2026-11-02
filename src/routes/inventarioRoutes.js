const express = require('express');
const { z } = require('zod');
const PERMISOS = require('../config/permisos');
const inventarioController = require('../controllers/inventarioController');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const { cantidad, idEntero, textoOpcional, opcionesObjeto, esquemaId } = require('../utils/esquemas');

// Entradas y salidas comparten forma; el tipo lo decide la ruta.
const esquemaMovimiento = z.strictObject(
  {
    producto_id: idEntero('El insumo'),
    cantidad: cantidad('La cantidad', { positiva: true }),
    observacion: textoOpcional('La observación', 200),
  },
  opcionesObjeto
);

const puedeLeer = authorize(...PERMISOS.inventario.lectura);
const puedeEscribir = authorize(...PERMISOS.inventario.escritura);

const router = express.Router();

router.get('/', puedeLeer, inventarioController.listar);
router.get('/alertas', puedeLeer, inventarioController.alertas);
router.post('/entradas', puedeEscribir, validate(esquemaMovimiento), inventarioController.registrarEntrada);
router.post('/salidas', puedeEscribir, validate(esquemaMovimiento), inventarioController.registrarSalida);
router.get('/kardex/:id', puedeLeer, validate(esquemaId, 'params'), inventarioController.kardex);

module.exports = router;
