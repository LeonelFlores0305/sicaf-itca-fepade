// Panel (RF-14): producción del día (TC-30), stock crítico (TC-31) y mermas del período (TC-32).
// No consulta la BD por su cuenta: reutiliza los servicios de cada módulo, así el panel dice
// exactamente lo mismo que el historial de producción, el kardex y el historial de mermas.
const PERMISOS = require('../config/permisos');
const inventarioService = require('./inventarioService');
const mermaService = require('./mermaService');
const produccionService = require('./produccionService');
const { redondear } = require('../utils/formato');
const { diaLocal } = require('../utils/fechas');

const puedeVer = (seccion, rol) => PERMISOS.dashboard.secciones[seccion].includes(rol);

// El más crítico primero: el que está más lejos de su mínimo en proporción (0 de 15 antes que 9 de 10).
const proporcion = (p) => (p.stock_minimo > 0 ? p.stock_actual / p.stock_minimo : 0);

function stockCritico() {
  const insumos = inventarioService
    .listarAlertas()
    .map(({ id, nombre, unidad, familia, stock_actual, stock_minimo }) => ({
      id,
      nombre,
      unidad,
      familia,
      stock_actual,
      stock_minimo,
      // Cuánto falta para volver al mínimo (0 si está justo en él: igual cuenta como alerta, TC-13).
      faltante: redondear(Math.max(0, stock_minimo - stock_actual)),
    }))
    .toSorted((a, b) => proporcion(a) - proporcion(b));
  return { insumos, total: insumos.length };
}

function mermasDelPeriodo(rango) {
  const { desde, hasta, mermas, total, totales_por_insumo: porInsumo, mensaje } = mermaService.historial(rango);
  return {
    desde,
    hasta,
    registros: total,
    tecnicas: mermas.filter((m) => m.tipo === 'TECNICA').length,
    factor_humano: mermas.filter((m) => m.tipo === 'FACTOR_HUMANO').length,
    // Las cantidades no se suman entre insumos: libras y litros no son la misma unidad.
    por_insumo: porInsumo,
    mensaje,
  };
}

/** Solo devuelve las secciones del rol: lo que no puede ver no sale del servidor. */
function resumen(rango, rol) {
  const hoy = diaLocal();
  const panel = { fecha: hoy, parcial: PERMISOS.dashboard.parcial.includes(rol), secciones: [] };

  if (puedeVer('produccion', rol)) {
    panel.produccion = produccionService.listarDelDia(hoy);
    panel.secciones.push('produccion');
  }
  if (puedeVer('stock_critico', rol)) {
    panel.stock_critico = stockCritico();
    panel.secciones.push('stock_critico');
  }
  if (puedeVer('mermas', rol)) {
    panel.mermas = mermasDelPeriodo(rango);
    panel.secciones.push('mermas');
  }
  return panel;
}

module.exports = { resumen };
