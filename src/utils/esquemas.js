// Piezas de validación (Zod 4) compartidas por las rutas, para que todos los módulos
// respondan con los mismos mensajes y las mismas reglas de redondeo.
const { z } = require('zod');
const { redondear, textoLimpio } = require('./formato');
const { diaLocal, diasEntre, esDiaValido } = require('./fechas');

const CANTIDAD_MAXIMA = 1_000_000;

// positiva: exige > 0 (movimientos, ingredientes). Si no, admite 0 (stock mínimo, inicial).
const cantidad = (etiqueta, { positiva = false } = {}) => {
  const numero = z.number({
    error: ({ input }) =>
      input === undefined ? `${etiqueta} es obligatorio` : `${etiqueta} debe ser un número`,
  });
  const conMinimo = positiva
    ? numero.positive(`${etiqueta} debe ser mayor que 0`)
    : numero.min(0, `${etiqueta} no puede ser negativo`);
  return conMinimo
    .max(CANTIDAD_MAXIMA, `${etiqueta} no puede ser mayor que ${CANTIDAD_MAXIMA}`)
    .transform(redondear)
    // Un valor como 0.00001 redondea a 0: tampoco es una cantidad válida.
    .refine((valor) => !positiva || valor > 0, `${etiqueta} debe ser mayor que 0`);
};

const textoObligatorio = (etiqueta, maximo) =>
  z
    .string({ error: `${etiqueta} es obligatorio` })
    .transform(textoLimpio)
    .pipe(
      z
        .string()
        .min(1, `${etiqueta} es obligatorio`)
        .max(maximo, `${etiqueta} admite hasta ${maximo} caracteres`)
    );

// Vacío o ausente se guarda como null.
const textoOpcional = (etiqueta, maximo) =>
  z
    .string({ error: `${etiqueta} debe ser texto` })
    .transform(textoLimpio)
    .pipe(z.string().max(maximo, `${etiqueta} admite hasta ${maximo} caracteres`))
    .nullish()
    .transform((valor) => valor || null);

const idEntero = (etiqueta) =>
  z
    .number({ error: `${etiqueta} es obligatorio` })
    .int(`${etiqueta} no es válido`)
    .positive(`${etiqueta} no es válido`)
    .max(Number.MAX_SAFE_INTEGER, `${etiqueta} no es válido`);

const opcionesObjeto = {
  error: ({ code, keys }) =>
    code === 'unrecognized_keys'
      ? `Campos no permitidos: ${keys.join(', ')}`
      : 'El cuerpo debe ser un objeto JSON',
};

// Parámetro :id de la URL.
const esquemaId = z.object({
  id: z
    .string()
    .regex(/^[1-9]\d{0,14}$/, 'El identificador no es válido')
    .transform(Number),
});

const DIAS_MAXIMOS_RANGO = 366;

const dia = (etiqueta) =>
  z
    .string({ error: `${etiqueta} debe tener el formato AAAA-MM-DD` })
    .refine(esDiaValido, `${etiqueta} debe ser un día válido con el formato AAAA-MM-DD`);

// Filtro desde–hasta (RF-10, RF-11), inclusivo. Sin fechas: hoy. Con una sola: ese día.
const camposRango = {
  desde: dia('La fecha desde').optional(),
  hasta: dia('La fecha hasta').optional(),
};

// desdePorDefecto: el inicio del rango cuando no llega ninguna fecha (hoy, o el 1 del mes en el panel).
function completarRango(filtro, ctx, desdePorDefecto = diaLocal) {
  const desde = filtro.desde ?? filtro.hasta ?? desdePorDefecto();
  const hasta = filtro.hasta ?? filtro.desde ?? diaLocal();
  if (desde > hasta) {
    ctx.addIssue({ code: 'custom', path: ['hasta'], message: 'La fecha hasta no puede ser anterior a la fecha desde' });
    return z.NEVER;
  }
  if (diasEntre(desde, hasta) >= DIAS_MAXIMOS_RANGO) {
    ctx.addIssue({ code: 'custom', path: ['hasta'], message: `El rango admite hasta ${DIAS_MAXIMOS_RANGO} días` });
    return z.NEVER;
  }
  return { ...filtro, desde, hasta };
}

// Para usar con validate(esquema, 'query'); extra añade otros parámetros al filtro.
const esquemaRango = (extra = {}, { desdePorDefecto } = {}) =>
  z.object({ ...camposRango, ...extra }).transform((filtro, ctx) => completarRango(filtro, ctx, desdePorDefecto));

module.exports = {
  esquemaRango,
  CANTIDAD_MAXIMA,
  cantidad,
  textoObligatorio,
  textoOpcional,
  idEntero,
  opcionesObjeto,
  esquemaId,
};
