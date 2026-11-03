-- Reversión: DROP INDEX idx_requisiciones_fecha; DROP INDEX idx_productos_familia;
--   DROP TABLE requisicion_detalle; DROP TABLE requisiciones; DROP TABLE proveedores;
-- Compras (RF-13). La familia de los insumos ya existe desde 002_productos.sql (texto libre).
-- Una requisición es una solicitud de compra: NO toca stock. Lo comprado entra después como
-- ENTRADA de inventario, con su movimiento de kardex (RF-04).

CREATE TABLE proveedores (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(nombre)) > 0),
  activo INTEGER NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- correlativo: 1, 2, 3… sin huecos ni repetidos (UNIQUE); numero_orden es su forma impresa (OC-0001).
-- factor_reposicion se guarda con la requisición: si se ajusta después, las órdenes viejas no cambian.
CREATE TABLE requisiciones (
  id INTEGER PRIMARY KEY,
  correlativo INTEGER NOT NULL UNIQUE CHECK (correlativo > 0),
  numero_orden TEXT NOT NULL UNIQUE,
  proveedor_id INTEGER NOT NULL REFERENCES proveedores (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('FAMILIA', 'ESPECIFICA')),
  familia TEXT,
  factor_reposicion REAL NOT NULL CHECK (factor_reposicion > 0),
  usuario_id INTEGER REFERENCES usuarios (id),
  fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (tipo <> 'FAMILIA' OR (familia IS NOT NULL AND length(trim(familia)) > 0))
);

-- stock_actual y stock_minimo: foto del momento en que se pidió, para que la orden se explique sola.
CREATE TABLE requisicion_detalle (
  id INTEGER PRIMARY KEY,
  requisicion_id INTEGER NOT NULL REFERENCES requisiciones (id) ON DELETE CASCADE,
  producto_id INTEGER NOT NULL REFERENCES productos (id),
  stock_actual REAL NOT NULL CHECK (stock_actual >= 0),
  stock_minimo REAL NOT NULL CHECK (stock_minimo >= 0),
  cantidad_sugerida REAL NOT NULL CHECK (cantidad_sugerida > 0),
  UNIQUE (requisicion_id, producto_id)
);

-- Requisición por familia (TC-27) y listado de órdenes más recientes.
CREATE INDEX idx_productos_familia ON productos (familia COLLATE NOCASE);
CREATE INDEX idx_requisiciones_fecha ON requisiciones (fecha);
