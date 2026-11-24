// La regla del kardex vive en src/db/verificacionKardex.js: la comparten las pruebas y el script
// de migración SQLite → PostgreSQL.
const { erroresDeKardex } = require('../../src/db/verificacionKardex');

async function esperarKardexConsistente() {
  expect(await erroresDeKardex()).toEqual([]);
}

module.exports = { erroresDeKardex, esperarKardexConsistente };
