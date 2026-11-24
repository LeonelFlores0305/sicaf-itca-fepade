// Panel (RF-14): producción del día (TC-30), stock crítico (TC-31) y mermas del período (TC-32).
// No consulta la BD por su cuenta: reutiliza los servicios de cada módulo, así el panel dice
// exactamente lo mismo que el historial de producción, el kardex y el historial de mermas.
const PERMISOS = require('../config/permisos');
const inventarioService = require('./inventarioService');
const mermaService = require('./mermaService');
const produccionService = require('./produccionService');
const movimientoModel = require('../models/movimientoModel');
const produccionModel = require('../models/produccionModel');
const mermaModel = require('../models/mermaModel');
const { redondear } = require('../utils/formato');
const { diaLocal, rangoUtcEntre, sumarDias, diaLocalDeTexto, horaLocalDeTexto } = require('../utils/fechas');

// Períodos del panel: días de calendario que terminan hoy. "Hoy" se agrupa por hora.
const PERIODOS = { hoy: 1, '14d': 14, '1m': 30, '2m': 60, '3m': 90 };
const PERIODO_POR_DEFECTO = '14d';
const HORAS = 24;
// El saldo inicial y su corrección no son operaciones del día: no cuentan como entradas ni como consumo.
const NO_OPERATIVOS = new Set(['SALDO_INICIAL', 'CORRECCION_STOCK_INICIAL']);

const puedeVer = (seccion, rol) => PERMISOS.dashboard.secciones[seccion].includes(rol);

// El más crítico primero: el que está más lejos de su mínimo en proporción (0 de 15 antes que 9 de 10).
const proporcion = (p) => (p.stock_minimo > 0 ? p.stock_actual / p.stock_minimo : 0);

async function stockCritico() {
  const insumos = (await inventarioService.listarAlertas())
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

async function mermasDelPeriodo(rango) {
  const { desde, hasta, mermas, total, totales_por_insumo: porInsumo, mensaje } = await mermaService.historial(rango);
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

/** Rango de días locales del período ('hoy', '14d', '1m', '2m', '3m'), que siempre termina hoy. */
function rangoDelPeriodo(periodo) {
  const hasta = diaLocal();
  return { desde: sumarDias(hasta, -(PERIODOS[periodo] - 1)), hasta };
}

/**
 * Tendencias del período (días locales de la cafetería):
 * - serie: entradas y salidas (cuántos movimientos, no cantidades: libras y litros no se suman),
 *   porciones producidas y mermas registradas. Un punto por día, o por hora si el período es "hoy".
 * - por_receta: porciones por receta en el período.
 * - cobertura: días que dura el stock al ritmo de consumo del período (salidas, producción y mermas).
 *   Sin consumo no hay ritmo: dias_cobertura es null, no infinito.
 */
async function tendencias(periodo = PERIODO_POR_DEFECTO) {
  const dias = PERIODOS[periodo];
  const { desde, hasta } = rangoDelPeriodo(periodo);
  const { inicio, fin } = rangoUtcEntre(desde, hasta);
  const porHora = periodo === 'hoy';

  const vacio = (clave, extra) => ({ clave, ...extra, entradas: 0, salidas: 0, porciones: 0, mermas: 0 });
  const serie = new Map(
    porHora
      ? Array.from({ length: HORAS }, (_, hora) => [hora, vacio(String(hora), { fecha: hasta, hora })])
      : Array.from({ length: dias }, (_, i) => sumarDias(desde, i)).map((fecha) => [fecha, vacio(fecha, { fecha })])
  );
  const puntoDe = (textoUtc) => serie.get(porHora ? horaLocalDeTexto(textoUtc) : diaLocalDeTexto(textoUtc));
  const consumo = new Map();

  (await movimientoModel.listarEntre(inicio, fin)).forEach((m) => {
    if (NO_OPERATIVOS.has(m.referencia_tipo)) return;
    const punto = puntoDe(m.fecha);
    if (!punto) return;
    if (m.sentido === 1) {
      punto.entradas += 1;
    } else {
      punto.salidas += 1;
      consumo.set(m.producto_id, (consumo.get(m.producto_id) ?? 0) + m.cantidad);
    }
  });

  const porReceta = new Map();
  (await produccionModel.listarEntre(inicio, fin)).forEach((p) => {
    const punto = puntoDe(p.fecha);
    if (punto) punto.porciones += p.porciones;
    const actual = porReceta.get(p.receta_id) ?? { receta_id: p.receta_id, receta: p.receta, porciones: 0, producciones: 0 };
    actual.porciones += p.porciones;
    actual.producciones += 1;
    porReceta.set(p.receta_id, actual);
  });

  (await mermaModel.listarEntre(inicio, fin)).forEach((m) => {
    const punto = puntoDe(m.fecha);
    if (punto) punto.mermas += 1;
  });

  const cobertura = (await inventarioService.listarExistencias())
    .map(({ id, nombre, unidad, familia, stock_actual, stock_minimo, en_alerta }) => {
      const consumoDiario = redondear((consumo.get(id) ?? 0) / dias);
      return {
        id,
        nombre,
        unidad,
        familia,
        stock_actual,
        stock_minimo,
        en_alerta,
        consumo_diario: consumoDiario,
        dias_cobertura: consumoDiario > 0 ? Math.round((stock_actual / consumoDiario) * 10) / 10 : null,
      };
    })
    // Lo que se acaba primero arriba; lo que no se consume, al final.
    .toSorted((a, b) => (a.dias_cobertura ?? Infinity) - (b.dias_cobertura ?? Infinity) || a.nombre.localeCompare(b.nombre, 'es'));

  return {
    periodo,
    dias,
    desde,
    hasta,
    granularidad: porHora ? 'hora' : 'dia',
    serie: [...serie.values()],
    por_receta: [...porReceta.values()].toSorted((a, b) => b.porciones - a.porciones),
    cobertura,
  };
}

/**
 * Solo devuelve las secciones del rol: lo que no puede ver no sale del servidor.
 * Con periodo, las mermas y las tendencias usan ese mismo rango (el filtro del panel);
 * sin él, las mermas siguen el desde–hasta y las tendencias, los últimos 14 días.
 * La producción del día y el stock crítico no dependen del período: son de hoy y de ahora.
 */
async function resumen({ periodo, ...rango }, rol) {
  const hoy = diaLocal();
  const panel = { fecha: hoy, parcial: PERMISOS.dashboard.parcial.includes(rol), secciones: [] };
  if (periodo) {
    panel.periodo = periodo;
    Object.assign(rango, rangoDelPeriodo(periodo));
  }

  if (puedeVer('produccion', rol)) {
    panel.produccion = await produccionService.listarDelDia(hoy);
    panel.secciones.push('produccion');
  }
  if (puedeVer('stock_critico', rol)) {
    panel.stock_critico = await stockCritico();
    panel.secciones.push('stock_critico');
  }
  if (puedeVer('mermas', rol)) {
    panel.mermas = await mermasDelPeriodo(rango);
    panel.secciones.push('mermas');
  }
  if (puedeVer('tendencias', rol)) {
    panel.tendencias = await tendencias(periodo);
    panel.secciones.push('tendencias');
  }
  return panel;
}

module.exports = { resumen, PERIODOS };
