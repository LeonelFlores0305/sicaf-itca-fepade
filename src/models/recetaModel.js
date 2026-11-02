const conexion = require('../db/connection');

function listarActivas(db = conexion.db) {
  return db
    .prepare(
      `SELECT r.id, r.nombre, r.creado_en, COUNT(ri.id) AS total_ingredientes
       FROM recetas r
       LEFT JOIN receta_ingredientes ri ON ri.receta_id = r.id
       WHERE r.activa = 1
       GROUP BY r.id`
    )
    .all();
}

function buscarActivaPorId(id, db = conexion.db) {
  return db.prepare('SELECT id, nombre, creado_en FROM recetas WHERE id = ? AND activa = 1').get(id);
}

function listarIngredientes(recetaId, db = conexion.db) {
  return db
    .prepare(
      `SELECT ri.producto_id, p.nombre AS insumo, p.unidad, ri.cantidad_por_porcion
       FROM receta_ingredientes ri
       JOIN productos p ON p.id = ri.producto_id
       WHERE ri.receta_id = ?
       ORDER BY ri.id`
    )
    .all(recetaId);
}

// Incluye las inactivas: su nombre sigue ocupando la restricción UNIQUE.
function listarNombres(db = conexion.db) {
  return db.prepare('SELECT id, nombre FROM recetas').all();
}

function crear(nombre, db = conexion.db) {
  return Number(db.prepare('INSERT INTO recetas (nombre) VALUES (?)').run(nombre).lastInsertRowid);
}

function renombrar(id, nombre, db = conexion.db) {
  return db.prepare('UPDATE recetas SET nombre = ? WHERE id = ? AND activa = 1').run(nombre, id).changes;
}

// Reemplaza la lista completa: PUT describe la receta entera.
function reemplazarIngredientes(recetaId, ingredientes, db = conexion.db) {
  db.prepare('DELETE FROM receta_ingredientes WHERE receta_id = ?').run(recetaId);
  const insertar = db.prepare(
    'INSERT INTO receta_ingredientes (receta_id, producto_id, cantidad_por_porcion) VALUES (?, ?, ?)'
  );
  ingredientes.forEach(({ producto_id, cantidad_por_porcion }) =>
    insertar.run(recetaId, producto_id, cantidad_por_porcion)
  );
}

function desactivar(id, db = conexion.db) {
  return db.prepare('UPDATE recetas SET activa = 0 WHERE id = ? AND activa = 1').run(id).changes;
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
