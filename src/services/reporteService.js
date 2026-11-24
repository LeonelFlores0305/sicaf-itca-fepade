// Reportes por período (RF-11): inventario, kardex, producción y mermas.
// Todos devuelven la misma forma, para que un solo exportador PDF y uno Excel sirvan a los cuatro:
//   { tipo, titulo, subtitulo, desde, hasta, generado_en, generado_por, resumen[], secciones[] }
//   sección: { id, titulo, columnas: [{ clave, titulo, formato }], filas: [], vacio }
// formato de columna: texto | cantidad | entero | porcentaje | fechaHora
// Los valores van crudos (números, fechas UTC); cada salida (JSON, PDF, Excel) los presenta.
const movimientoModel = require('../models/movimientoModel');
const mermaModel = require('../models/mermaModel');
const produccionModel = require('../models/produccionModel');
const productoModel = require('../models/productoModel');
const { compararNombres, redondear } = require('../utils/formato');
const { diaLegible, rangoUtcEntre } = require('../utils/fechas');
const { NotFoundError, ValidationError } = require('../utils/errores');
const { TIPOS: TIPOS_MERMA, SIN_REGISTROS } = require('./mermaService');
const TIPOS_MOVIMIENTO = { ENTRADA: 'Entrada', SALIDA: 'Salida', PRODUCCION: 'Producción', MERMA: 'Merma', AJUSTE: 'Ajuste' };
const REFERENCIAS = { SALDO_INICIAL: 'Saldo inicial', CORRECCION_STOCK_INICIAL: 'Corrección del stock inicial' };

const columna = (clave, titulo, formato = 'texto') => ({ clave, titulo, formato });
const porNombre = (clave) => (a, b) => compararNombres(a[clave], b[clave]);
const sumar = (filas, clave) => filas.reduce((total, fila) => redondear(total + fila[clave]), 0);

function encabezado(tipo, titulo, { desde, hasta }, usuario, subtitulo = null) {
  return {
    tipo,
    titulo,
    subtitulo,
    desde,
    hasta,
    periodo: desde === hasta ? diaLegible(desde) : `${diaLegible(desde)} – ${diaLegible(hasta)}`,
    generado_en: new Date().toISOString().slice(0, 19).replace('T', ' '),
    generado_por: usuario?.username ?? null,
  };
}

// Existencias al cierre del período, con lo que entró y salió en él.
async function inventario(filtro, usuario) {
  const { inicio, fin } = rangoUtcEntre(filtro.desde, filtro.hasta);
  const filas = (await movimientoModel.resumenPorProductoEntre(inicio, fin))
    .map((fila) => ({ ...fila, estado: fila.saldo_final <= fila.stock_minimo ? 'Bajo mínimo' : 'Suficiente' }))
    .toSorted(porNombre('insumo'));

  return {
    ...encabezado('inventario', 'Reporte de inventario', filtro, usuario),
    resumen: [
      { etiqueta: 'Insumos', valor: filas.length },
      { etiqueta: 'Bajo el mínimo al cierre', valor: filas.filter((f) => f.estado === 'Bajo mínimo').length },
    ],
    secciones: [
      {
        id: 'existencias',
        titulo: 'Existencias',
        columnas: [
          columna('insumo', 'Insumo'),
          columna('unidad', 'Unidad'),
          columna('saldo_inicial', 'Saldo inicial', 'cantidad'),
          columna('entradas', 'Entradas', 'cantidad'),
          columna('salidas', 'Salidas', 'cantidad'),
          columna('saldo_final', 'Saldo final', 'cantidad'),
          columna('stock_minimo', 'Stock mínimo', 'cantidad'),
          columna('estado', 'Estado'),
        ],
        filas,
        vacio: SIN_REGISTROS,
      },
    ],
  };
}

// Kardex de un insumo (RF-04) en el período, con su saldo anterior y final.
async function kardex(filtro, usuario) {
  if (!filtro.producto_id) {
    throw new ValidationError([{ campo: 'producto_id', mensaje: 'Elige el insumo del kardex' }]);
  }
  const producto = await productoModel.buscarActivoPorId(filtro.producto_id);
  if (!producto) throw new NotFoundError('Insumo no encontrado');

  const { inicio, fin } = rangoUtcEntre(filtro.desde, filtro.hasta);
  const saldoInicial = await movimientoModel.saldoAntesDe(producto.id, inicio);
  const filas = (await movimientoModel.listarPorProductoEntre(producto.id, inicio, fin)).map((m) => ({
    fecha: m.fecha,
    movimiento: TIPOS_MOVIMIENTO[m.tipo] ?? m.tipo,
    entrada: m.sentido === 1 ? m.cantidad : null,
    salida: m.sentido === -1 ? m.cantidad : null,
    saldo: m.saldo_resultante,
    usuario: m.usuario ?? 'Sistema',
    detalle: m.observacion ?? REFERENCIAS[m.referencia_tipo] ?? '',
  }));
  const entradas = redondear(filas.reduce((t, f) => t + (f.entrada ?? 0), 0));
  const salidas = redondear(filas.reduce((t, f) => t + (f.salida ?? 0), 0));

  return {
    ...encabezado('kardex', `Kardex de ${producto.nombre}`, filtro, usuario, `Unidad: ${producto.unidad}`),
    producto: { id: producto.id, nombre: producto.nombre, unidad: producto.unidad },
    resumen: [
      { etiqueta: 'Saldo inicial', valor: saldoInicial, formato: 'cantidad', unidad: producto.unidad },
      { etiqueta: 'Entradas', valor: entradas, formato: 'cantidad', unidad: producto.unidad },
      { etiqueta: 'Salidas', valor: salidas, formato: 'cantidad', unidad: producto.unidad },
      { etiqueta: 'Saldo final', valor: redondear(saldoInicial + entradas - salidas), formato: 'cantidad', unidad: producto.unidad },
    ],
    secciones: [
      {
        id: 'movimientos',
        titulo: 'Movimientos',
        columnas: [
          columna('fecha', 'Fecha', 'fechaHora'),
          columna('movimiento', 'Movimiento'),
          columna('entrada', 'Entrada', 'cantidad'),
          columna('salida', 'Salida', 'cantidad'),
          columna('saldo', 'Saldo', 'cantidad'),
          columna('usuario', 'Usuario'),
          columna('detalle', 'Detalle'),
        ],
        filas,
        vacio: SIN_REGISTROS,
      },
    ],
  };
}

// Producciones del período y el consumo total de cada insumo, teórico contra real (RF-07, RF-08).
async function produccion(filtro, usuario) {
  const { inicio, fin } = rangoUtcEntre(filtro.desde, filtro.hasta);
  const producciones = (await produccionModel.listarEntre(inicio, fin))
    .toReversed()
    .map((p) => ({
      fecha: p.fecha,
      receta: p.receta,
      porciones: p.porciones,
      usuario: p.usuario ?? 'Sistema',
      ingredientes_con_diferencia: p.ingredientes_con_diferencia,
    }));
  const consumo = (await produccionModel.consumoPorInsumoEntre(inicio, fin))
    .map((c) => ({ ...c, desviacion_pct: c.cantidad_teorica ? Math.round((c.diferencia / c.cantidad_teorica) * 10000) / 100 + 0 : 0 }))
    .toSorted(porNombre('insumo'));

  return {
    ...encabezado('produccion', 'Reporte de producción', filtro, usuario),
    resumen: [
      { etiqueta: 'Producciones', valor: producciones.length },
      { etiqueta: 'Porciones', valor: producciones.reduce((t, p) => t + p.porciones, 0) },
    ],
    secciones: [
      {
        id: 'producciones',
        titulo: 'Producciones',
        columnas: [
          columna('fecha', 'Fecha', 'fechaHora'),
          columna('receta', 'Receta'),
          columna('porciones', 'Porciones', 'entero'),
          columna('usuario', 'Registró'),
          columna('ingredientes_con_diferencia', 'Ingredientes con diferencia', 'entero'),
        ],
        filas: producciones,
        vacio: SIN_REGISTROS,
      },
      {
        id: 'consumo',
        titulo: 'Consumo por insumo',
        columnas: [
          columna('insumo', 'Insumo'),
          columna('unidad', 'Unidad'),
          columna('cantidad_teorica', 'Teórico', 'cantidad'),
          columna('cantidad_real', 'Real', 'cantidad'),
          columna('diferencia', 'Diferencia', 'cantidad'),
          columna('desviacion_pct', 'Desviación %', 'porcentaje'),
        ],
        filas: consumo,
        vacio: SIN_REGISTROS,
      },
    ],
  };
}

// Mermas del período (RF-10) con totales por insumo, calculados en SQL (TC-26).
async function mermas(filtro, usuario) {
  const { inicio, fin } = rangoUtcEntre(filtro.desde, filtro.hasta);
  const filas = (await mermaModel.listarEntre(inicio, fin)).map((m) => ({
    fecha: m.fecha,
    tipo: TIPOS_MERMA[m.tipo],
    insumo: m.insumo,
    unidad: m.unidad,
    cantidad: m.cantidad,
    motivo: m.motivo,
    usuario: m.usuario ?? 'Sistema',
  }));
  const totales = (await mermaModel.totalesEntre(inicio, fin)).toSorted(porNombre('insumo'));

  return {
    ...encabezado('mermas', 'Reporte de mermas', filtro, usuario),
    resumen: [
      { etiqueta: 'Registros', valor: filas.length },
      { etiqueta: 'Técnicas', valor: filas.filter((f) => f.tipo === TIPOS_MERMA.TECNICA).length },
      { etiqueta: 'Por factor humano', valor: filas.filter((f) => f.tipo === TIPOS_MERMA.FACTOR_HUMANO).length },
    ],
    secciones: [
      {
        id: 'mermas',
        titulo: 'Mermas',
        columnas: [
          columna('fecha', 'Fecha', 'fechaHora'),
          columna('tipo', 'Tipo'),
          columna('insumo', 'Insumo'),
          columna('cantidad', 'Cantidad', 'cantidad'),
          columna('unidad', 'Unidad'),
          columna('motivo', 'Motivo'),
          columna('usuario', 'Registró'),
        ],
        filas,
        vacio: SIN_REGISTROS,
      },
      {
        id: 'totales',
        titulo: 'Total por insumo',
        columnas: [
          columna('insumo', 'Insumo'),
          columna('unidad', 'Unidad'),
          columna('tecnica', 'Técnica', 'cantidad'),
          columna('factor_humano', 'Factor humano', 'cantidad'),
          columna('total', 'Total', 'cantidad'),
          columna('registros', 'Registros', 'entero'),
        ],
        filas: totales,
        vacio: SIN_REGISTROS,
      },
    ],
  };
}

const REPORTES = { inventario, kardex, produccion, mermas };
const TIPOS_REPORTE = Object.keys(REPORTES);

// TC-25: un período sin datos no es un error. El reporte lo declara una sola vez, con el mismo
// mensaje que el historial de mermas, para que la API y la pantalla no tengan que deducirlo.
async function generar(tipo, filtro, usuario) {
  const armar = REPORTES[tipo];
  if (!armar) throw new NotFoundError('Reporte no encontrado');
  const reporte = await armar(filtro, usuario);
  const sinRegistros = reporte.secciones.every((s) => s.filas.length === 0);
  return { ...reporte, sin_registros: sinRegistros, mensaje: sinRegistros ? SIN_REGISTROS : null };
}

module.exports = { generar, TIPOS_REPORTE, SIN_REGISTROS, sumar };
