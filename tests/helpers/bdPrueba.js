const fs = require('fs');
const os = require('os');
const path = require('path');

// Debe llamarse antes del primer uso de conexion.db: la conexión se abre con DB_PATH.
function configurarEntornoPrueba() {
  const dirTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'sicaf-test-'));
  process.env.DB_PATH = path.join(dirTemporal, 'test.db');
  process.env.JWT_SECRET = 'secreto-de-pruebas-con-mas-de-32-caracteres';
  process.env.JWT_EXPIRES_IN = '30m';
  process.env.BCRYPT_ROUNDS = '4';
  return dirTemporal;
}

function reiniciarDatos(db) {
  const { ejecutarMigraciones } = require('../../src/db/migrate');
  const { ejecutarSeed } = require('../../src/db/seed');
  ejecutarMigraciones(db);
  // Hijas antes que padres: las llaves foráneas impiden borrar en otro orden.
  db.exec(`
    DELETE FROM requisicion_detalle; DELETE FROM requisiciones; DELETE FROM proveedores;
    DELETE FROM mermas;
    DELETE FROM produccion_detalle; DELETE FROM producciones;
    DELETE FROM receta_ingredientes; DELETE FROM recetas;
    DELETE FROM movimientos_inventario; DELETE FROM productos; DELETE FROM usuarios;
  `);
  ejecutarSeed(db);
}

function limpiarEntornoPrueba(db, dirTemporal) {
  db.close();
  fs.rmSync(dirTemporal, { recursive: true, force: true });
}

async function iniciarSesionComo(app, username) {
  const request = require('supertest');
  const { USUARIOS_SEED } = require('../../src/db/seed');
  const { password } = USUARIOS_SEED.find((u) => u.username === username);
  const agente = request.agent(app);
  await agente.post('/api/auth/login').send({ username, password }).expect(200);
  return agente;
}

module.exports = { configurarEntornoPrueba, reiniciarDatos, limpiarEntornoPrueba, iniciarSesionComo };
