// Recetas (RF-06). No mueven stock: solo describen cuánto de cada insumo lleva una porción.
const { enTransaccion } = require('../db/transaccion');
const productoModel = require('../models/productoModel');
const recetaModel = require('../models/recetaModel');
const { compararNombres, normalizarNombre } = require('../utils/formato');
const { ConflictError, NotFoundError, ValidationError } = require('../utils/errores');

const MENSAJE_NOMBRE_DUPLICADO = 'Ya existe una receta con ese nombre';

const errorNombreDuplicado = () =>
  new ConflictError(MENSAJE_NOMBRE_DUPLICADO, [{ campo: 'nombre', mensaje: MENSAJE_NOMBRE_DUPLICADO }]);

function asegurarNombreDisponible(nombre, idPropio) {
  const buscado = normalizarNombre(nombre);
  const ocupado = recetaModel
    .listarNombres()
    .some((r) => r.id !== idPropio && normalizarNombre(r.nombre) === buscado);
  if (ocupado) throw errorNombreDuplicado();
}

// Cada ingrediente debe ser un insumo existente y activo. Se informan todos los fallos juntos.
function asegurarInsumosExistentes(ingredientes) {
  const errores = ingredientes
    .map(({ producto_id }, indice) =>
      productoModel.buscarActivoPorId(producto_id)
        ? null
        : { campo: `ingredientes.${indice}.producto_id`, mensaje: 'El insumo no existe' }
    )
    .filter(Boolean);
  if (errores.length) throw new ValidationError(errores);
}

function guardar(operacion) {
  try {
    return enTransaccion(operacion);
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') throw errorNombreDuplicado();
    throw error;
  }
}

function obtener(id) {
  const receta = recetaModel.buscarActivaPorId(id);
  if (!receta) throw new NotFoundError('Receta no encontrada');
  return { ...receta, ingredientes: recetaModel.listarIngredientes(id) };
}

const listar = () => recetaModel.listarActivas().toSorted((a, b) => compararNombres(a.nombre, b.nombre));

function crear({ nombre, ingredientes }) {
  return guardar(() => {
    asegurarNombreDisponible(nombre);
    asegurarInsumosExistentes(ingredientes);
    const id = recetaModel.crear(nombre);
    recetaModel.reemplazarIngredientes(id, ingredientes);
    return obtener(id);
  });
}

function actualizar(id, { nombre, ingredientes }) {
  return guardar(() => {
    obtener(id);
    asegurarNombreDisponible(nombre, id);
    asegurarInsumosExistentes(ingredientes);
    recetaModel.renombrar(id, nombre);
    recetaModel.reemplazarIngredientes(id, ingredientes);
    return obtener(id);
  });
}

// Eliminación lógica: las producciones ya registradas siguen apuntando a la receta.
function eliminar(id) {
  if (recetaModel.desactivar(id) === 0) throw new NotFoundError('Receta no encontrada');
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
