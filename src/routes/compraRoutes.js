const express = require('express');
const { z } = require('zod');
const PERMISOS = require('../config/permisos');
const compraController = require('../controllers/compraController');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const { cantidad, esquemaId, idEntero, opcionesObjeto, textoObligatorio } = require('../utils/esquemas');

const FORMATOS = ['csv', 'xlsx'];

const esquemaProveedor = z.strictObject({ nombre: textoObligatorio('El nombre', 100) }, opcionesObjeto);

// RF-13: por familia (TC-27) o de un solo insumo (TC-28). La cantidad solo se indica en la específica.
const esquemaRequisicion = z.discriminatedUnion(
  'tipo',
  [
    z.strictObject(
      { tipo: z.literal('FAMILIA'), familia: textoObligatorio('La familia', 50), proveedor_id: idEntero('El proveedor') },
      opcionesObjeto
    ),
    z.strictObject(
      {
        tipo: z.literal('ESPECIFICA'),
        producto_id: idEntero('El insumo'),
        cantidad: cantidad('La cantidad', { positiva: true }).optional(),
        proveedor_id: idEntero('El proveedor'),
      },
      opcionesObjeto
    ),
  ],
  { error: 'El tipo debe ser FAMILIA o ESPECIFICA' }
);

const esquemaExportar = z.object({
  formato: z.enum(FORMATOS, { error: `El formato debe ser uno de: ${FORMATOS.join(', ')}` }),
});

// TC-33: todo el módulo es solo de Administrador; el permiso se revisa antes de validar datos.
const puedeLeer = authorize(...PERMISOS.compras.lectura);
const puedeEscribir = authorize(...PERMISOS.compras.escritura);
const validarId = validate(esquemaId, 'params');

const router = express.Router();

router.get('/proveedores', puedeLeer, compraController.listarProveedores);
router.post('/proveedores', puedeEscribir, validate(esquemaProveedor), compraController.crearProveedor);
router.get('/familias', puedeLeer, compraController.listarFamilias);
router.get('/requisiciones', puedeLeer, compraController.listarRequisiciones);
router.post('/requisiciones', puedeEscribir, validate(esquemaRequisicion), compraController.crearRequisicion);
router.get('/requisiciones/:id', puedeLeer, validarId, compraController.obtenerRequisicion);
router.get(
  '/requisiciones/:id/exportar',
  puedeLeer,
  validarId,
  validate(esquemaExportar, 'query'),
  compraController.exportarRequisicion
);

module.exports = router;
