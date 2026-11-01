require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const RAIZ_PROYECTO = path.resolve(__dirname, '..', '..');
const RUTA_POR_DEFECTO = './data/sicaf.db';
const EN_MEMORIA = ':memory:';

// Las rutas relativas se resuelven desde la raíz para no depender del directorio actual.
function resolverRutaBd(ruta = process.env.DB_PATH || RUTA_POR_DEFECTO) {
  return ruta === EN_MEMORIA ? ruta : path.resolve(RAIZ_PROYECTO, ruta);
}

function abrirConexion(ruta) {
  const rutaBd = resolverRutaBd(ruta);
  if (rutaBd !== EN_MEMORIA) {
    fs.mkdirSync(path.dirname(rutaBd), { recursive: true });
  }

  const conexion = new Database(rutaBd);
  conexion.pragma('foreign_keys = ON');
  conexion.pragma('journal_mode = WAL');
  return conexion;
}

let db;

module.exports = {
  abrirConexion,
  resolverRutaBd,
  // Se abre al primer uso: importar este módulo no crea ni bloquea el archivo de la BD.
  get db() {
    if (!db) db = abrirConexion();
    return db;
  },
};
