const bcrypt = require('bcryptjs');
const { obtenerRondasBcrypt } = require('../config/auth');

const USUARIOS_SEED = [
  { username: 'admin', password: 'Admin123*', rol: 'ADMINISTRADOR' },
  { username: 'bodega', password: 'Bodega123*', rol: 'BODEGUERO' },
  { username: 'cocina', password: 'Cocina123*', rol: 'COCINERO' },
  { username: 'caja', password: 'Caja123*', rol: 'CAJERO' },
];

const PRODUCTOS_SEED = [
  { nombre: 'Pollo', unidad: 'Libra', stock_actual: 50, stock_minimo: 15, familia: 'Carnes' },
  { nombre: 'Arroz', unidad: 'Libra', stock_actual: 100, stock_minimo: 30, familia: 'Granos' },
  { nombre: 'Tomate', unidad: 'Libra', stock_actual: 40, stock_minimo: 10, familia: 'Verduras' },
  { nombre: 'Aceite', unidad: 'Litro', stock_actual: 20, stock_minimo: 5, familia: 'Abarrotes' },
  { nombre: 'Sal', unidad: 'Libra', stock_actual: 10, stock_minimo: 3, familia: 'Abarrotes' },
];

// ON CONFLICT DO NOTHING conserva los datos existentes al volver a ejecutar el seed.
function ejecutarSeed(db) {
  const rondas = obtenerRondasBcrypt();
  const usuarios = USUARIOS_SEED.map(({ username, password, rol }) => ({
    username,
    rol,
    password_hash: bcrypt.hashSync(password, rondas),
  }));

  const insertarUsuario = db.prepare(`
    INSERT INTO usuarios (username, password_hash, rol)
    VALUES (@username, @password_hash, @rol)
    ON CONFLICT (username) DO NOTHING
  `);
  const insertarProducto = db.prepare(`
    INSERT INTO productos (nombre, unidad, familia, stock_actual, stock_minimo)
    VALUES (@nombre, @unidad, @familia, @stock_actual, @stock_minimo)
    ON CONFLICT (nombre) DO NOTHING
  `);

  return db.transaction(() => ({
    usuarios: usuarios.reduce((total, u) => total + insertarUsuario.run(u).changes, 0),
    productos: PRODUCTOS_SEED.reduce((total, p) => total + insertarProducto.run(p).changes, 0),
  }))();
}

module.exports = { ejecutarSeed, USUARIOS_SEED, PRODUCTOS_SEED };

if (require.main === module) {
  const { db } = require('./connection');
  try {
    const { usuarios, productos } = ejecutarSeed(db);
    console.log(`Seed aplicado: ${usuarios} usuarios y ${productos} productos nuevos`);
  } finally {
    db.close();
  }
}
