// Reglas de cálculo §2 (RF-07, RF-08). Funciones puras: sin BD, para probarlas por unidad.
//   consumo_teorico = cantidad_por_porcion × porciones          (redondeo a 4 decimales)
//   a_descontar     = consumo_real ?? consumo_teorico
//   diferencia      = real − teórica;  desviación % = diferencia / teórica × 100
//   stock_nuevo     = stock_actual − a_descontar  ≥ 0 en TODOS los ingredientes, o no se produce.
const { redondear } = require('./formato');

const redondearPorcentaje = (valor) => Math.round(valor * 100) / 100 + 0;

/**
 * @param ingredientes [{ producto_id, insumo, unidad, cantidad_por_porcion }]
 * @param porciones entero > 0
 * @param consumoReal Map producto_id → cantidad real declarada (opcional por ingrediente)
 */
function calcularConsumo(ingredientes, porciones, consumoReal = new Map()) {
  return ingredientes.map((ingrediente) => {
    const teorica = redondear(ingrediente.cantidad_por_porcion * porciones);
    const declarada = consumoReal.get(ingrediente.producto_id);
    const real = declarada === undefined ? teorica : redondear(declarada);
    const diferencia = redondear(real - teorica);
    return {
      producto_id: ingrediente.producto_id,
      insumo: ingrediente.insumo,
      unidad: ingrediente.unidad,
      cantidad_teorica: teorica,
      cantidad_real: real,
      diferencia,
      desviacion_pct: redondearPorcentaje((diferencia / teorica) * 100),
    };
  });
}

/**
 * Todos los ingredientes que no alcanzan, no solo el primero: la persona corrige todo de una vez.
 * @param consumo resultado de calcularConsumo
 * @param stockPorProducto Map producto_id → stock_actual
 */
function faltantes(consumo, stockPorProducto) {
  return consumo
    .filter(({ producto_id, cantidad_real }) => cantidad_real > (stockPorProducto.get(producto_id) ?? 0))
    .map(({ producto_id, insumo, unidad, cantidad_real }) => ({
      producto_id,
      insumo,
      unidad,
      requerido: cantidad_real,
      disponible: stockPorProducto.get(producto_id) ?? 0,
    }));
}

module.exports = { calcularConsumo, faltantes, redondearPorcentaje };
