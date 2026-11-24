const bcrypt = require('bcryptjs');
const { obtenerRondasBcrypt } = require('../config/auth');
const { consulta, cerrar } = require('./connection');
const { enTransaccion } = require('./transaccion');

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

// ON CONFLICT DO NOTHING conserva los datos existentes al volver a ejecutar el seed. Sin columna
// de conflicto: cubre tanto UNIQUE(username) como los índices únicos sobre LOWER(nombre).
// RETURNING id solo devuelve fila si de verdad insertó.
async function sembrarUsuario({ username, password, rol }, rondas) {
  const { rowCount } = await consulta(
    `INSERT INTO usuarios (username, password_hash, rol) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [username, await bcrypt.hash(password, rondas), rol]
  );
  return rowCount;
}

// Kardex: el stock de cada insumo nuevo entra como su saldo inicial (stock = suma de movimientos).
async function sembrarProducto({ nombre, unidad, familia, stock_actual, stock_minimo }) {
  const { rows } = await consulta(
    `INSERT INTO productos (nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo)
     VALUES ($1, $2, $3, $4, $4, $5)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [nombre, unidad, familia, stock_actual, stock_minimo]
  );
  if (rows.length && stock_actual > 0) {
    await consulta(
      `INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, observacion)
       VALUES ($1, 'ENTRADA', 1, $2, $2, 'SALDO_INICIAL', 'Saldo inicial')`,
      [rows[0].id, stock_actual]
    );
  }
  return rows.length;
}

async function sembrarReceta({ nombre, ingredientes }) {
  const { rows } = await consulta('INSERT INTO recetas (nombre) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id', [nombre]);
  if (rows.length) {
    for (const { insumo, cantidad_por_porcion } of ingredientes) {
      await consulta(
        `INSERT INTO receta_ingredientes (receta_id, producto_id, cantidad_por_porcion)
         SELECT $1, id, $2 FROM productos WHERE nombre = $3`,
        [rows[0].id, cantidad_por_porcion, insumo]
      );
    }
  }
  return rows.length;
}

async function sembrarProveedor(nombre) {
  const { rowCount } = await consulta('INSERT INTO proveedores (nombre) VALUES ($1) ON CONFLICT DO NOTHING', [nombre]);
  return rowCount;
}

async function sumar(lista, sembrar) {
  let total = 0;
  for (const elemento of lista) total += await sembrar(elemento);
  return total;
}

async function ejecutarSeed() {
  const rondas = obtenerRondasBcrypt();
  return enTransaccion(async () => ({
    usuarios: await sumar(USUARIOS_SEED, (u) => sembrarUsuario(u, rondas)),
    productos: await sumar(PRODUCTOS_SEED, sembrarProducto),
    recetas: await sumar(RECETAS_SEED, sembrarReceta),
    proveedores: await sumar(PROVEEDORES_SEED, sembrarProveedor),
  }));
}

module.exports = { ejecutarSeed, USUARIOS_SEED, PRODUCTOS_SEED, RECETAS_SEED, PROVEEDORES_SEED };

if (require.main === module) {
  ejecutarSeed()
    .then(({ usuarios, productos, recetas, proveedores }) =>
      console.log(`Seed aplicado: ${usuarios} usuarios, ${productos} productos, ${recetas} recetas y ${proveedores} proveedores nuevos`)
    )
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(cerrar);
}
