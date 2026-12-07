const express = require('express');
const { z } = require('zod');
const PERMISOS = require('../config/permisos');
const inventarioController = require('../controllers/inventarioController');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const { cantidad, idEntero, textoOpcional, opcionesObjeto, esquemaId, esquemaRango } = require('../utils/esquemas');
const { diaLocal, sumarDias } = require('../utils/fechas');
const { textoLimpio } = require('../utils/formato');

// Entradas y salidas comparten forma; el tipo lo decide la ruta.
const esquemaMovimiento = z.strictObject(
  {
    producto_id: idEntero('El insumo'),
    cantidad: cantidad('La cantidad', { positiva: true }),
    observacion: textoOpcional('La observación', 200),
  },
  opcionesObjeto
);

// Historial general. Sin fechas: los últimos 7 días. Un filtro vacío ("") cuenta como no enviado,
// así el formulario puede mandar todos sus campos.
const TIPOS_MOVIMIENTO = ['ENTRADA', 'SALIDA', 'PRODUCCION', 'MERMA', 'AJUSTE'];
const opcional = (esquema) => z.preprocess((valor) => (valor === '' ? undefined : valor), esquema.optional());

const esquemaHistorial = esquemaRango(
  {
    tipo: opcional(z.enum(TIPOS_MOVIMIENTO, { error: 'El tipo de movimiento no es válido' })),
    producto_id: opcional(z.string().regex(/^[1-9]d{0,14}$/, 'El insumo no es válido').transform(Number)),
    usuario: opcional(z.string().max(64, 'El usuario admite hasta 64 caracteres')),
    buscar: opcional(
      z
        .string()
        .transform(textoLimpio)
        .pipe(z.string().max(100, 'La búsqueda admite hasta 100 caracteres'))
        .transform((texto) => texto || undefined)
    ),
  },
  { desdePorDefecto: () => sumarDias(diaLocal(), -6) }
);

const puedeLeer = authorize(...PERMISOS.inventario.lectura);
const puedeEscribir = authorize(...PERMISOS.inventario.escritura);

const router = express.Router();

router.get('/', puedeLeer, inventarioController.listar);
router.get('/alertas', puedeLeer, inventarioController.alertas);
router.get('/movimientos', puedeLeer, validate(esquemaHistorial, 'query'), inventarioController.historial);
router.post('/entradas', puedeEscribir, validate(esquemaMovimiento), inventarioController.registrarEntrada);
router.post('/salidas', puedeEscribir, validate(esquemaMovimiento), inventarioController.registrarSalida);
router.get('/kardex/:id', puedeLeer, validate(esquemaId, 'params'), inventarioController.kardex);

module.exports = router;
