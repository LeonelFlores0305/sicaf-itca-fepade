const { una, todas } = require('../db/connection');

const COLUMNAS = 'id, nombre, creado_en';

function listarActivos() {
  return todas(`SELECT ${COLUMNAS} FROM proveedores WHERE activo ORDER BY nombre`);
}

function buscarActivoPorId(id) {
  return una(`SELECT ${COLUMNAS} FROM proveedores WHERE id = $1 AND activo`, [id]);
}

// Incluye los inactivos: su nombre sigue ocupando el índice único.
function listarNombres() {
  return todas('SELECT id, nombre FROM proveedores');
}

async function crear({ nombre }) {
  const { id } = await una('INSERT INTO proveedores (nombre) VALUES ($1) RETURNING id', [nombre]);
  return id;
}

module.exports = { listarActivos, buscarActivoPorId, listarNombres, crear };
