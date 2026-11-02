-- Reversión:
--   DROP TABLE produccion_detalle; DROP TABLE producciones;
--   DROP TABLE receta_ingredientes; DROP TABLE recetas;
--   DROP INDEX idx_movimientos_producto; DROP TABLE movimientos_inventario;
--
-- Kardex (RF-04): cada variación de stock queda como un movimiento. La cantidad siempre es
-- positiva y "sentido" dice si suma (+1) o resta (-1), así stock_actual = SUM(sentido * cantidad).
-- AJUSTE es el único tipo que puede ir en ambos sentidos (corrección del stock inicial).

CREATE TABLE movimientos_inventario (
  id INTEGER PRIMARY KEY,
  producto_id INTEGER NOT NULL REFERENCES productos (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('ENTRADA', 'SALIDA', 'PRODUCCION', 'MERMA', 'AJUSTE')),
  sentido INTEGER NOT NULL CHECK (sentido IN (1, -1)),
  cantidad REAL NOT NULL CHECK (cantidad > 0),
  saldo_resultante REAL NOT NULL CHECK (saldo_resultante >= 0),
  referencia_tipo TEXT,
  referencia_id INTEGER,
  observacion TEXT,
  usuario_id INTEGER REFERENCES usuarios (id),
  fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    (tipo = 'ENTRADA' AND sentido = 1)
    OR (tipo IN ('SALIDA', 'PRODUCCION', 'MERMA') AND sentido = -1)
    OR tipo = 'AJUSTE'
  )
);

-- El id es creciente: ordenar por él da el orden cronológico exacto aunque dos movimientos
-- compartan el mismo segundo en "fecha".
CREATE INDEX idx_movimientos_producto ON movimientos_inventario (producto_id, id);

-- Antes de esta migración el stock no tenía movimientos: el saldo existente se registra como
-- saldo inicial para que el kardex cuadre con stock_actual desde el primer día.
INSERT INTO movimientos_inventario (producto_id, tipo, sentido, cantidad, saldo_resultante, referencia_tipo, observacion)
SELECT id, 'ENTRADA', 1, stock_actual, stock_actual, 'SALDO_INICIAL', 'Saldo inicial'
FROM productos
WHERE stock_actual > 0
ORDER BY id;

-- Recetas (RF-06). COLLATE NOCASE: ver la nota de 002_productos.sql para PostgreSQL.
CREATE TABLE recetas (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE COLLATE NOCASE,
  activa INTEGER NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE receta_ingredientes (
  id INTEGER PRIMARY KEY,
  receta_id INTEGER NOT NULL REFERENCES recetas (id) ON DELETE CASCADE,
  producto_id INTEGER NOT NULL REFERENCES productos (id),
  cantidad_por_porcion REAL NOT NULL CHECK (cantidad_por_porcion > 0),
  UNIQUE (receta_id, producto_id)
);

-- Producción (RF-07, RF-08). Solo el esquema: la lógica de descuento llega en su propia tarea.
CREATE TABLE producciones (
  id INTEGER PRIMARY KEY,
  receta_id INTEGER NOT NULL REFERENCES recetas (id),
  porciones INTEGER NOT NULL CHECK (porciones > 0),
  usuario_id INTEGER REFERENCES usuarios (id),
  fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE produccion_detalle (
  id INTEGER PRIMARY KEY,
  produccion_id INTEGER NOT NULL REFERENCES producciones (id) ON DELETE CASCADE,
  producto_id INTEGER NOT NULL REFERENCES productos (id),
  cantidad_teorica REAL NOT NULL CHECK (cantidad_teorica >= 0),
  cantidad_real REAL NOT NULL CHECK (cantidad_real >= 0),
  diferencia REAL NOT NULL,
  UNIQUE (produccion_id, producto_id)
);
