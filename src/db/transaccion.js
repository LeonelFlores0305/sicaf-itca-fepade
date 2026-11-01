const conexion = require('./connection');

// Ejecuta la operación con BEGIN IMMEDIATE: toma el bloqueo de escritura desde el inicio, así
// ninguna otra conexión puede cambiar el stock entre la lectura y la escritura. Si la operación
// lanza un error, better-sqlite3 hace ROLLBACK; si termina, COMMIT. La operación debe ser
// síncrona: un await dentro saldría de la transacción antes de tiempo.
function enTransaccion(operacion, db = conexion.db) {
  // Anidada (p. ej. un servicio que llama a otro): better-sqlite3 usa un SAVEPOINT.
  return db.transaction(operacion).immediate();
}

module.exports = { enTransaccion };
