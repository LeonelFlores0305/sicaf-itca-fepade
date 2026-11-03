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

// Solo Ensalada: "Arroz con pollo" se crea en TC-14 por la API, como pide el caso de prueba.
const RECETAS_SEED = [
  {
    nombre: 'Ensalada',
    ingredientes: [
      { insumo: 'Tomate', cantidad_por_porcion: 0.15 },
      { insumo: 'Sal', cantidad_por_porcion: 0.05 },
    ],
  },
];

// Proveedores de demostración para las requisiciones (RF-13). Nombres genéricos: reemplazarlos por
// los reales de la cafetería antes de la UAT.
const PROVEEDORES_SEED = ['Proveedor de carnes (demo)', 'Proveedor de abarrotes (demo)'];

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
    INSERT INTO productos (nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo)
    VALUES (@nombre, @unidad, @familia, @stock_actual, @stock_actual, @stock_minimo)
    ON CONFLICT (nombre) DO NOTHING
  `);

  // Kardex: el stock de cada insumo nuevo entra como su saldo inicial (stock = suma de movimientos).
  const insertarSaldoInicial = db.prepare(`
    INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, observacion)
    VALUES (?, 'ENTRADA', 1, ?, ?, 'SALDO_INICIAL', 'Saldo inicial')
  `);
  const insertarReceta = db.prepare('INSERT INTO recetas (nombre) VALUES (?) ON CONFLICT (nombre) DO NOTHING');
  const insertarIngrediente = db.prepare(`
    INSERT INTO receta_ingredientes (receta_id, producto_id, cantidad_por_porcion)
    SELECT ?, id, ? FROM productos WHERE nombre = ?
  `);

  function sembrarProducto(producto) {
    const { changes, lastInsertRowid } = insertarProducto.run(producto);
    if (changes && producto.stock_actual > 0) {
      insertarSaldoInicial.run(lastInsertRowid, producto.stock_actual, producto.stock_actual);
    }
    return changes;
  }

  function sembrarReceta({ nombre, ingredientes }) {
    const { changes, lastInsertRowid } = insertarReceta.run(nombre);
    if (changes) {
      ingredientes.forEach(({ insumo, cantidad_por_porcion }) =>
        insertarIngrediente.run(lastInsertRowid, cantidad_por_porcion, insumo)
      );
    }
    return changes;
  }

  const insertarProveedor = db.prepare('INSERT INTO proveedores (nombre) VALUES (?) ON CONFLICT (nombre) DO NOTHING');

  return db.transaction(() => ({
    usuarios: usuarios.reduce((total, u) => total + insertarUsuario.run(u).changes, 0),
    productos: PRODUCTOS_SEED.reduce((total, p) => total + sembrarProducto(p), 0),
    recetas: RECETAS_SEED.reduce((total, r) => total + sembrarReceta(r), 0),
    proveedores: PROVEEDORES_SEED.reduce((total, nombre) => total + insertarProveedor.run(nombre).changes, 0),
  }))();
}

module.exports = { ejecutarSeed, USUARIOS_SEED, PRODUCTOS_SEED, RECETAS_SEED, PROVEEDORES_SEED };

if (require.main === module) {
  const { db } = require('./connection');
  try {
    const { usuarios, productos, recetas, proveedores } = ejecutarSeed(db);
    console.log(`Seed aplicado: ${usuarios} usuarios, ${productos} productos, ${recetas} recetas y ${proveedores} proveedores nuevos`);
  } finally {
    db.close();
  }
}
