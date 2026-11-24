// Recetas (RF-06). No mueven stock: solo describen cuánto de cada insumo lleva una porción.
const { esViolacionUnica } = require('../db/connection');
const { enTransaccion } = require('../db/transaccion');
const productoModel = require('../models/productoModel');
const recetaModel = require('../models/recetaModel');
const { compararNombres, normalizarNombre } = require('../utils/formato');
const { ConflictError, NotFoundError, ValidationError } = require('../utils/errores');

const MENSAJE_NOMBRE_DUPLICADO = 'Ya existe una receta con ese nombre';

const errorNombreDuplicado = () =>
  new ConflictError(MENSAJE_NOMBRE_DUPLICADO, [{ campo: 'nombre', mensaje: MENSAJE_NOMBRE_DUPLICADO }]);

async function asegurarNombreDisponible(nombre, idPropio) {
  const buscado = normalizarNombre(nombre);
  const ocupado = (await recetaModel.listarNombres()).some(
    (r) => r.id !== idPropio && normalizarNombre(r.nombre) === buscado
  );
  if (ocupado) throw errorNombreDuplicado();
}

// Cada ingrediente debe ser un insumo existente y activo. Se informan todos los fallos juntos.
async function asegurarInsumosExistentes(ingredientes) {
  const errores = [];
  for (const [indice, { producto_id }] of ingredientes.entries()) {
    if (!(await productoModel.buscarActivoPorId(producto_id))) {
      errores.push({ campo: `ingredientes.${indice}.producto_id`, mensaje: 'El insumo no existe' });
    }
  }
  if (errores.length) throw new ValidationError(errores);
}

async function guardar(operacion) {
  try {
    return await enTransaccion(operacion);
  } catch (error) {
    if (esViolacionUnica(error)) throw errorNombreDuplicado();
    throw error;
  }
}

async function obtener(id) {
  const receta = await recetaModel.buscarActivaPorId(id);
  if (!receta) throw new NotFoundError('Receta no encontrada');
  return { ...receta, ingredientes: await recetaModel.listarIngredientes(id) };
}

const listar = async () => (await recetaModel.listarActivas()).toSorted((a, b) => compararNombres(a.nombre, b.nombre));

function crear({ nombre, ingredientes }) {
  return guardar(async () => {
    await asegurarNombreDisponible(nombre);
    await asegurarInsumosExistentes(ingredientes);
    const id = await recetaModel.crear(nombre);
    await recetaModel.reemplazarIngredientes(id, ingredientes);
    return obtener(id);
  });
}

function actualizar(id, { nombre, ingredientes }) {
  return guardar(async () => {
    await obtener(id);
    await asegurarNombreDisponible(nombre, id);
    await asegurarInsumosExistentes(ingredientes);
    await recetaModel.renombrar(id, nombre);
    await recetaModel.reemplazarIngredientes(id, ingredientes);
    return obtener(id);
  });
}

// Eliminación lógica: las producciones ya registradas siguen apuntando a la receta.
async function eliminar(id) {
  if ((await recetaModel.desactivar(id)) === 0) throw new NotFoundError('Receta no encontrada');
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
