const conexion = require('../db/connection');
const productoModel = require('../models/productoModel');
const { ConflictError, NotFoundError } = require('../utils/errores');

const LOCALE = 'es';
const MENSAJE_NOMBRE_DUPLICADO = 'Ya existe un insumo con ese nombre';

const errorNombreDuplicado = () =>
  new ConflictError(MENSAJE_NOMBRE_DUPLICADO, [{ campo: 'nombre', mensaje: MENSAJE_NOMBRE_DUPLICADO }]);

const normalizarNombre = (nombre) => nombre.normalize('NFC').toLocaleLowerCase(LOCALE);

// COLLATE NOCASE solo cubre ASCII: la comparación con ñ y tildes se hace aquí.
function asegurarNombreDisponible(nombre, idPropio) {
  const buscado = normalizarNombre(nombre);
  const ocupado = productoModel
    .listarNombres()
    .some((p) => p.id !== idPropio && normalizarNombre(p.nombre) === buscado);
  if (ocupado) throw errorNombreDuplicado();
}

function enTransaccion(operacion) {
  try {
    return conexion.db.transaction(operacion).immediate();
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') throw errorNombreDuplicado();
    throw error;
  }
}

function listar() {
  return productoModel
    .listarActivos()
    .toSorted((a, b) => a.nombre.localeCompare(b.nombre, LOCALE));
}

function obtener(id) {
  const producto = productoModel.buscarActivoPorId(id);
  if (!producto) throw new NotFoundError('Insumo no encontrado');
  return producto;
}

function crear(datos) {
  return enTransaccion(() => {
    asegurarNombreDisponible(datos.nombre);
    return productoModel.buscarActivoPorId(productoModel.crear(datos));
  });
}

function actualizar(id, datos) {
  return enTransaccion(() => {
    obtener(id);
    asegurarNombreDisponible(datos.nombre, id);
    productoModel.actualizar(id, datos);
    return productoModel.buscarActivoPorId(id);
  });
}

function eliminar(id) {
  if (productoModel.desactivar(id) === 0) throw new NotFoundError('Insumo no encontrado');
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
