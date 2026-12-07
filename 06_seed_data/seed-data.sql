-- =============================================================================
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
  ('admin', '$2b$10$YUyZo5OUVO2CsRpNW6wfM.m7BaB27vidJ3esw/IkWvwdI78Kd10li', 'ADMINISTRADOR'),
  ('bodega', '$2b$10$Y29c18glEHoXiKMlZfCcXOvunSHNhuJd7Vco8Zw9BZrb0o6V627l2', 'BODEGUERO'),
  ('cocina', '$2b$10$1yROncefa6ThkaBeEgFDbO0Qela3fA3/thGAVDLt.xq82spcdL22m', 'COCINERO'),
  ('caja', '$2b$10$z.QDTvURiWCBe5oEpJOUcO3CmuJhiQKAL4qU2qozq3pjvYrblK5pK', 'CAJERO')
ON CONFLICT DO NOTHING;

-- Insumos de prueba con su saldo inicial en el kardex --------------------------
-- El stock siempre es la suma de los movimientos: cada insumo entra con una
-- ENTRADA «Saldo inicial» por su stock.
WITH nuevo AS (
  INSERT INTO productos (nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo)
  VALUES ('Pollo', 'Libra', 'Carnes', 50, 50, 15)
  ON CONFLICT DO NOTHING
  RETURNING id
)
INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, observacion)
SELECT id, 'ENTRADA', 1, 50, 50, 'SALDO_INICIAL', 'Saldo inicial' FROM nuevo;

WITH nuevo AS (
  INSERT INTO productos (nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo)
  VALUES ('Arroz', 'Libra', 'Granos', 100, 100, 30)
  ON CONFLICT DO NOTHING
  RETURNING id
)
INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, observacion)
SELECT id, 'ENTRADA', 1, 100, 100, 'SALDO_INICIAL', 'Saldo inicial' FROM nuevo;

WITH nuevo AS (
  INSERT INTO productos (nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo)
  VALUES ('Tomate', 'Libra', 'Verduras', 40, 40, 10)
  ON CONFLICT DO NOTHING
  RETURNING id
)
INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, observacion)
SELECT id, 'ENTRADA', 1, 40, 40, 'SALDO_INICIAL', 'Saldo inicial' FROM nuevo;

WITH nuevo AS (
  INSERT INTO productos (nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo)
  VALUES ('Aceite', 'Litro', 'Abarrotes', 20, 20, 5)
  ON CONFLICT DO NOTHING
  RETURNING id
)
INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, observacion)
SELECT id, 'ENTRADA', 1, 20, 20, 'SALDO_INICIAL', 'Saldo inicial' FROM nuevo;

WITH nuevo AS (
  INSERT INTO productos (nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo)
  VALUES ('Sal', 'Libra', 'Abarrotes', 10, 10, 3)
  ON CONFLICT DO NOTHING
  RETURNING id
)
INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, observacion)
SELECT id, 'ENTRADA', 1, 10, 10, 'SALDO_INICIAL', 'Saldo inicial' FROM nuevo;

-- Recetas de prueba -------------------------------------------------------------
WITH nueva AS (
  INSERT INTO recetas (nombre) VALUES ('Ensalada') ON CONFLICT DO NOTHING RETURNING id
)
INSERT INTO receta_ingredientes (receta_id, producto_id, cantidad_por_porcion)
SELECT nueva.id, p.id, i.cantidad
FROM nueva
CROSS JOIN (VALUES
  ('Tomate', 0.15),
  ('Sal', 0.05)
) AS i (insumo, cantidad)
JOIN productos p ON p.nombre = i.insumo;

-- «Arroz con pollo» (5 ingredientes por porción) la crea el caso TC-14 por la API.
-- Para tenerla cargada sin ejecutar TC-14, quite los comentarios de este bloque:
-- WITH nueva AS (
--   INSERT INTO recetas (nombre) VALUES ('Arroz con pollo') ON CONFLICT DO NOTHING RETURNING id
-- )
-- INSERT INTO receta_ingredientes (receta_id, producto_id, cantidad_por_porcion)
-- SELECT nueva.id, p.id, i.cantidad
-- FROM nueva
-- CROSS JOIN (VALUES
--   ('Pollo', 0.5),
--   ('Arroz', 0.25),
--   ('Tomate', 0.1),
--   ('Aceite', 0.02),
--   ('Sal', 0.01)
-- ) AS i (insumo, cantidad)
-- JOIN productos p ON p.nombre = i.insumo;
-- Regla esperada (plan, §6.3): 20 porciones descuentan 10 lb de pollo, 5 lb de
-- arroz, 2 lb de tomate, 0.4 L de aceite y 0.2 lb de sal.

-- Proveedores de demostración (requisiciones, RF-13) -----------------------------
INSERT INTO proveedores (nombre) VALUES
  ('Proveedor de carnes (demo)'),
  ('Proveedor de abarrotes (demo)')
ON CONFLICT DO NOTHING;

COMMIT;
