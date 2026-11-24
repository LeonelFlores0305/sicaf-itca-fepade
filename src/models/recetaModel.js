const { consulta, una, todas } = require('../db/connection');

function listarActivas() {
  return todas(
    `SELECT r.id, r.nombre, r.creado_en, COUNT(ri.id) AS total_ingredientes
     FROM recetas r
     LEFT JOIN receta_ingredientes ri ON ri.receta_id = r.id
     WHERE r.activa
     GROUP BY r.id
     ORDER BY r.id`
  );
}

function buscarActivaPorId(id) {
  return una('SELECT id, nombre, creado_en FROM recetas WHERE id = $1 AND activa', [id]);
}

function listarIngredientes(recetaId) {
  return todas(
    `SELECT ri.producto_id, p.nombre AS insumo, p.unidad, ri.cantidad_por_porcion
     FROM receta_ingredientes ri
     JOIN productos p ON p.id = ri.producto_id
     WHERE ri.receta_id = $1
     ORDER BY ri.id`,
    [recetaId]
  );
}

// Incluye las inactivas: su nombre sigue ocupando el índice único.
function listarNombres() {
  return todas('SELECT id, nombre FROM recetas');
}

async function crear(nombre) {
  const { id } = await una('INSERT INTO recetas (nombre) VALUES ($1) RETURNING id', [nombre]);
  return id;
}

async function renombrar(id, nombre) {
  const { rowCount } = await consulta('UPDATE recetas SET nombre = $1 WHERE id = $2 AND activa', [nombre, id]);
  return rowCount;
}

// Reemplaza la lista completa: PUT describe la receta entera. Debe ir dentro de una transacción.
async function reemplazarIngredientes(recetaId, ingredientes) {
  await consulta('DELETE FROM receta_ingredientes WHERE receta_id = $1', [recetaId]);
  for (const { producto_id, cantidad_por_porcion } of ingredientes) {
    await consulta('INSERT INTO receta_ingredientes (receta_id, producto_id, cantidad_por_porcion) VALUES ($1, $2, $3)', [
      recetaId,
      producto_id,
      cantidad_por_porcion,
    ]);
  }
}

async function desactivar(id) {
  const { rowCount } = await consulta('UPDATE recetas SET activa = FALSE WHERE id = $1 AND activa', [id]);
  return rowCount;
}

module.exports = {
  listarActivas,
  buscarActivaPorId,
  listarIngredientes,
  listarNombres,
  crear,
  renombrar,
  reemplazarIngredientes,
  desactivar,
};
