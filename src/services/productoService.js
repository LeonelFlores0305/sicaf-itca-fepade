const { enTransaccion: transaccion } = require('../db/transaccion');
const productoModel = require('../models/productoModel');
const inventarioService = require('./inventarioService');
const { compararNombres, normalizarNombre, redondear } = require('../utils/formato');
const { ConflictError, NotFoundError } = require('../utils/errores');

const MENSAJE_NOMBRE_DUPLICADO = 'Ya existe un insumo con ese nombre';

const errorNombreDuplicado = () =>
  new ConflictError(MENSAJE_NOMBRE_DUPLICADO, [{ campo: 'nombre', mensaje: MENSAJE_NOMBRE_DUPLICADO }]);

function asegurarNombreDisponible(nombre, idPropio) {
  const buscado = normalizarNombre(nombre);
  const ocupado = productoModel
    .listarNombres()
    .some((p) => p.id !== idPropio && normalizarNombre(p.nombre) === buscado);
  if (ocupado) throw errorNombreDuplicado();
}

function enTransaccion(operacion) {
  try {
    return transaccion(operacion);
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') throw errorNombreDuplicado();
    throw error;
  }
}

function listar() {
  return productoModel.listarActivos().toSorted((a, b) => compararNombres(a.nombre, b.nombre));
}

function obtener(id) {
  const producto = productoModel.buscarActivoPorId(id);
  if (!producto) throw new NotFoundError('Insumo no encontrado');
  return producto;
}

// El stock inicial entra al kardex como la primera ENTRADA del insumo, en la misma transacción.
function crear(datos, usuarioId = null) {
  return enTransaccion(() => {
    asegurarNombreDisponible(datos.nombre);
    const id = productoModel.crear(datos);
    if (datos.stock_inicial > 0) {
      inventarioService.aplicarMovimiento({
        productoId: id,
        tipo: 'ENTRADA',
        cantidad: datos.stock_inicial,
        usuarioId,
        referenciaTipo: 'SALDO_INICIAL',
        observacion: 'Saldo inicial',
      });
    }
    return productoModel.buscarActivoPorId(id);
  });
}

// Corregir el stock inicial desplaza el actual en la misma diferencia (lo ya movido se conserva)
// y queda en el kardex como un AJUSTE, para que stock_actual siga siendo la suma de movimientos.
function ajustePorStockInicial(producto, stockInicial) {
  if (stockInicial === undefined) return 0;

  const diferencia = redondear(stockInicial - producto.stock_inicial);
  const stockActual = redondear(producto.stock_actual + diferencia);
  if (stockActual < 0) {
    const mensaje = `Con ese stock inicial el stock actual quedaría en ${stockActual}: no puede ser negativo`;
    throw new ConflictError(mensaje, [{ campo: 'stock_inicial', mensaje }]);
  }
  return diferencia;
}

function actualizar(id, datos, usuarioId = null) {
  return enTransaccion(() => {
    const producto = obtener(id);
    asegurarNombreDisponible(datos.nombre, id);
    const diferencia = ajustePorStockInicial(producto, datos.stock_inicial);

    productoModel.actualizar(id, { ...datos, stock_inicial: datos.stock_inicial ?? producto.stock_inicial });
    if (diferencia !== 0) {
      inventarioService.aplicarMovimiento({
        productoId: id,
        tipo: 'AJUSTE',
        sentido: Math.sign(diferencia),
        cantidad: Math.abs(diferencia),
        usuarioId,
        referenciaTipo: 'CORRECCION_STOCK_INICIAL',
        observacion: `Stock inicial corregido de ${producto.stock_inicial} a ${datos.stock_inicial}`,
      });
    }
    return productoModel.buscarActivoPorId(id);
  });
}

function eliminar(id) {
  if (productoModel.desactivar(id) === 0) throw new NotFoundError('Insumo no encontrado');
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
