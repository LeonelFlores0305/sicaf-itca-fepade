const express = require('express');
const { z } = require('zod');
const PERMISOS = require('../config/permisos');
const productoController = require('../controllers/productoController');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');

const UNIDADES = ['Libra', 'Litro', 'Kilogramo', 'Unidad'];
const CANTIDAD_MAXIMA = 1_000_000;

const redondear = (valor) => Math.round(valor * 10000) / 10000 + 0;

const textoLimpio = (valor) => valor.normalize('NFC').trim().replace(/\s+/g, ' ');

const cantidad = (etiqueta) =>
  z
    .number({
      error: ({ input }) =>
        input === undefined ? `${etiqueta} es obligatorio` : `${etiqueta} debe ser un número`,
    })
    .min(0, `${etiqueta} no puede ser negativo`)
    .max(CANTIDAD_MAXIMA, `${etiqueta} no puede ser mayor que ${CANTIDAD_MAXIMA}`)
    .transform(redondear);

const camposEditables = {
  nombre: z
    .string({ error: 'El nombre es obligatorio' })
    .transform(textoLimpio)
    .pipe(z.string().min(1, 'El nombre es obligatorio').max(100, 'El nombre admite hasta 100 caracteres')),
  unidad: z.enum(UNIDADES, { error: `La unidad debe ser una de: ${UNIDADES.join(', ')}` }),
  familia: z
    .string({ error: 'La familia debe ser texto' })
    .transform(textoLimpio)
    .pipe(z.string().max(50, 'La familia admite hasta 50 caracteres'))
    .nullish()
    .transform((valor) => valor || null),
  stock_minimo: cantidad('El stock mínimo'),
};

const opcionesObjeto = {
  error: ({ code, keys }) =>
    code === 'unrecognized_keys'
      ? `Campos no permitidos: ${keys.join(', ')}`
      : 'El cuerpo debe ser un objeto JSON',
};

const esquemaCrear = z.strictObject(
  { ...camposEditables, stock_inicial: cantidad('El stock inicial').default(0) },
  opcionesObjeto
);

// El stock no se edita aquí: a partir del Sprint 2 solo cambiará mediante movimientos de kardex.
const esquemaActualizar = z.strictObject(camposEditables, opcionesObjeto);

const esquemaId = z.object({
  id: z
    .string()
    .regex(/^[1-9]\d{0,14}$/, 'El identificador no es válido')
    .transform(Number),
});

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
