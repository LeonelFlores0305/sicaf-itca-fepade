const { contextoTransaccion, obtenerPool } = require('./connection');

/**
 * Ejecuta `operacion` (async) en una transacción de PostgreSQL: COMMIT si termina, ROLLBACK si
 * lanza un error. Todas las consultas de los modelos dentro de la operación usan el mismo cliente
 * (AsyncLocalStorage), así que el descuento de stock, su movimiento de kardex y lo que lo origina
 * (producción, merma) se confirman o se deshacen juntos.
 *
 * Aislamiento READ COMMITTED (el de PostgreSQL por defecto). Las lecturas que deciden una escritura
 * bloquean sus filas: los insumos con SELECT … FOR UPDATE (productoModel) y el correlativo de las
 * requisiciones con un advisory lock (requisicionModel).
 *
 * Anidada (un servicio que llama a otro): usa un SAVEPOINT dentro de la transacción en curso.
 */
async function enTransaccion(operacion) {
  const actual = contextoTransaccion.getStore();
  if (actual) return enSavepoint(actual, operacion);

  const cliente = await obtenerPool().connect();
  let errorDeConexion;
  try {
    await cliente.query('BEGIN');
    const resultado = await contextoTransaccion.run({ cliente, savepoints: 0 }, operacion);
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    try {
      await cliente.query('ROLLBACK');
    } catch (errorRollback) {
      errorDeConexion = errorRollback; // el cliente quedó inservible: se descarta del pool
    }
    throw error;
  } finally {
    cliente.release(errorDeConexion);
  }
}

async function enSavepoint(contexto, operacion) {
  contexto.savepoints += 1;
  const nombre = `sp_${contexto.savepoints}`;
  await contexto.cliente.query(`SAVEPOINT ${nombre}`);
  try {
    const resultado = await operacion();
    await contexto.cliente.query(`RELEASE SAVEPOINT ${nombre}`);
    return resultado;
  } catch (error) {
    await contexto.cliente.query(`ROLLBACK TO SAVEPOINT ${nombre}`);
    throw error;
  } finally {
    contexto.savepoints -= 1;
  }
}

module.exports = { enTransaccion };
