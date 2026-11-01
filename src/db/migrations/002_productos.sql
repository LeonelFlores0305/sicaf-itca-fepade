-- Reversión: DROP TABLE productos;
-- COLLATE NOCASE es propio de SQLite y solo ignora mayúsculas en ASCII.
-- En PostgreSQL se debe reemplazar por un índice único sobre LOWER(nombre).

CREATE TABLE productos (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE COLLATE NOCASE,
  unidad TEXT NOT NULL,
  familia TEXT,
  stock_actual REAL NOT NULL DEFAULT 0 CHECK (stock_actual >= 0),
  stock_minimo REAL NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
  activo INTEGER NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
