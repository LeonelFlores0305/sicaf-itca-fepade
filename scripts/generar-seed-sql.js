// Genera 06_seed_data/seed-data.sql a partir de los mismos datos de src/db/seed.js (plan, §6.3).
// El SQL deja la base igual que «npm run db:seed»: usuarios con contraseña en hash bcrypt, insumos
// con su saldo inicial en el kardex, la receta Ensalada y los proveedores de demostración.
// Uso: npm run db:seed-sql   (las contraseñas se vuelven a hashear: el archivo cambia en cada corrida)
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const { USUARIOS_SEED, PRODUCTOS_SEED, RECETAS_SEED, PROVEEDORES_SEED } = require('../src/db/seed');

const DESTINO = path.resolve(__dirname, '..', '06_seed_data', 'seed-data.sql');
const RONDAS = 10;

// Literal SQL: comillas simples duplicadas. Los números van tal cual.
const texto = (valor) => `'${String(valor).replace(/'/g, "''")}'`;

// La receta del plan que el caso TC-14 crea por la API: se deja comentada para no chocar con él.
const ARROZ_CON_POLLO = [
  ['Pollo', 0.5],
  ['Arroz', 0.25],
  ['Tomate', 0.1],
  ['Aceite', 0.02],
  ['Sal', 0.01],
];

function generar() {
  const usuarios = USUARIOS_SEED.map(
    ({ username, password, rol }) => `  (${texto(username)}, ${texto(bcrypt.hashSync(password, RONDAS))}, ${texto(rol)})`
  ).join(',\n');

  // Un INSERT por insumo: el movimiento de saldo inicial solo se crea si el insumo es nuevo.
  const productos = PRODUCTOS_SEED.map(
    ({ nombre, unidad, familia, stock_actual: stock, stock_minimo: minimo }) => `WITH nuevo AS (
  INSERT INTO productos (nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo)
  VALUES (${texto(nombre)}, ${texto(unidad)}, ${texto(familia)}, ${stock}, ${stock}, ${minimo})
  ON CONFLICT DO NOTHING
  RETURNING id
)
INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, observacion)
SELECT id, 'ENTRADA', 1, ${stock}, ${stock}, 'SALDO_INICIAL', 'Saldo inicial' FROM nuevo;`
  ).join('\n\n');

  const receta = (nombre, ingredientes) => `WITH nueva AS (
  INSERT INTO recetas (nombre) VALUES (${texto(nombre)}) ON CONFLICT DO NOTHING RETURNING id
)
INSERT INTO receta_ingredientes (receta_id, producto_id, cantidad_por_porcion)
SELECT nueva.id, p.id, i.cantidad
FROM nueva
CROSS JOIN (VALUES
${ingredientes.map(([insumo, cantidad]) => `  (${texto(insumo)}, ${cantidad})`).join(',\n')}
) AS i (insumo, cantidad)
JOIN productos p ON p.nombre = i.insumo;`;

  const recetas = RECETAS_SEED.map(({ nombre, ingredientes }) =>
    receta(nombre, ingredientes.map((i) => [i.insumo, i.cantidad_por_porcion]))
  ).join('\n\n');

  const proveedores = PROVEEDORES_SEED.map((nombre) => `  (${texto(nombre)})`).join(',\n');

  const arrozConPollo = receta('Arroz con pollo', ARROZ_CON_POLLO)
    .split('\n')
    .map((linea) => `-- ${linea}`)
    .join('\n');

  return `-- =============================================================================
--  SICAF · Datos de prueba (seed data) · Plan de pruebas, sección 6.3
-- =============================================================================
--  Deja la base igual que «npm run db:seed» (src/db/seed.js), de donde se genera
--  este archivo con «npm run db:seed-sql».
--
--  Uso, sobre una base PostgreSQL con el esquema ya creado (npm run db:migrate):
--      psql -d sicaf -f 06_seed_data/seed-data.sql
--
--  - Se puede ejecutar varias veces: ON CONFLICT DO NOTHING conserva lo que ya existe.
--  - Todo va en una transacción: si algo falla, no queda nada a medias.
--  - Para volver a cero (borrar todo y cargar de nuevo) use «npm run db:reset».
--
--  Usuarios: admin (Administrador), bodega (Bodeguero), cocina (Cocinero) y caja
--  (Cajero). Las contraseñas son las del plan (§6.3) y se guardan solo como hash
--  bcrypt (RF-01, RNF-04). Cámbielas antes de un uso real.
-- =============================================================================

BEGIN;

-- Usuarios de prueba ----------------------------------------------------------
INSERT INTO usuarios (username, password_hash, rol) VALUES
${usuarios}
ON CONFLICT DO NOTHING;

-- Insumos de prueba con su saldo inicial en el kardex --------------------------
-- El stock siempre es la suma de los movimientos: cada insumo entra con una
-- ENTRADA «Saldo inicial» por su stock.
${productos}

-- Recetas de prueba -------------------------------------------------------------
${recetas}

-- «Arroz con pollo» (5 ingredientes por porción) la crea el caso TC-14 por la API.
-- Para tenerla cargada sin ejecutar TC-14, quite los comentarios de este bloque:
${arrozConPollo}
-- Regla esperada (plan, §6.3): 20 porciones descuentan 10 lb de pollo, 5 lb de
-- arroz, 2 lb de tomate, 0.4 L de aceite y 0.2 lb de sal.

-- Proveedores de demostración (requisiciones, RF-13) -----------------------------
INSERT INTO proveedores (nombre) VALUES
${proveedores}
ON CONFLICT DO NOTHING;

COMMIT;
`;
}

module.exports = { generar, DESTINO };

if (require.main === module) {
  fs.mkdirSync(path.dirname(DESTINO), { recursive: true });
  fs.writeFileSync(DESTINO, generar());
  console.log(`Generado: ${path.relative(process.cwd(), DESTINO)}`);
}
