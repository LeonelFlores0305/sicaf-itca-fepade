// Mermas (RF-09, RF-10). La merma y su descuento de inventario son una sola transacción:
// si el stock no alcanza, aplicarMovimiento lanza el error y el ROLLBACK borra también la merma.
const { enTransaccion } = require('../db/transaccion');
const mermaModel = require('../models/mermaModel');
const productoModel = require('../models/productoModel');
const inventarioService = require('./inventarioService');
const { compararNombres } = require('../utils/formato');
const { rangoUtcEntre } = require('../utils/fechas');
const { NotFoundError } = require('../utils/errores');

const TIPOS = { TECNICA: 'Técnica', FACTOR_HUMANO: 'Factor humano' };
// Aviso de período vacío (TC-25), el mismo en el historial y en los reportes.
const SIN_REGISTROS = 'Sin registros en el período';

function registrar({ producto_id, tipo, cantidad, motivo }, usuarioId) {
  return enTransaccion(async () => {
    // Antes de insertar: con un insumo inexistente la llave foránea fallaría como error interno.
    if (!(await productoModel.buscarActivoPorId(producto_id))) throw new NotFoundError('Insumo no encontrado');
    const id = await mermaModel.crear({ producto_id, tipo, cantidad, motivo, usuario_id: usuarioId });
    const { producto, movimiento } = await inventarioService.aplicarMovimiento({
      productoId: producto_id,
      tipo: 'MERMA',
      cantidad,
      usuarioId,
      referenciaTipo: 'MERMA',
      referenciaId: id,
      observacion: `${TIPOS[tipo]}: ${motivo}`,
    });
    return { merma: await mermaModel.buscarPorId(id), movimiento, producto };
  });
}

// Historial desde–hasta, ambos días incluidos (TC-21). Un rango vacío no es un error (TC-25).
async function historial({ desde, hasta }) {
  const { inicio, fin } = rangoUtcEntre(desde, hasta);
  const mermas = await mermaModel.listarEntre(inicio, fin);
  const porInsumo = (await mermaModel.totalesEntre(inicio, fin)).toSorted((a, b) => compararNombres(a.insumo, b.insumo));
  return {
    desde,
    hasta,
    mermas,
    total: mermas.length,
    totales_por_insumo: porInsumo,
    mensaje: mermas.length ? null : SIN_REGISTROS,
  };
}

module.exports = { registrar, historial, TIPOS, SIN_REGISTROS };
