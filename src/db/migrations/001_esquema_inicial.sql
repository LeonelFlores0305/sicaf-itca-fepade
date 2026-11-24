-- Esquema inicial de SICAF en PostgreSQL: estado final de las migraciones SQLite 001–007
-- (legacy/sqlite/migrations). Reemplaza ese historial: una BD PostgreSQL nueva parte de aquí.
--
-- Traducción desde SQLite:
--   INTEGER PRIMARY KEY            → BIGINT GENERATED ALWAYS AS IDENTITY (las rutas aceptan ids
--                                    de hasta 15 dígitos; con INTEGER un id grande daría error 500)
--   activo/activa INTEGER 0/1      → BOOLEAN
--   REAL                           → DOUBLE PRECISION (mismo comportamiento; la app redondea a 4 decimales)
--   TIMESTAMP DEFAULT CURRENT_TIMESTAMP (texto UTC) → TIMESTAMPTZ al segundo, en UTC
--   UNIQUE COLLATE NOCASE          → índice único sobre LOWER(nombre)
--   PRAGMA foreign_keys            → innecesario: PostgreSQL siempre aplica las llaves foráneas
--
-- Reversión:
--   DROP TABLE requisicion_detalle, requisiciones, proveedores, mermas, produccion_detalle,
--     producciones, receta_ingredientes, recetas, movimientos_inventario, productos, usuarios;

CREATE TABLE usuarios (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('ADMINISTRADOR', 'BODEGUERO', 'COCINERO', 'CAJERO')),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT date_trunc('second', now())
);

-- Insumos (RF-03). stock_inicial se guarda para poder corregirlo después (AJUSTE en el kardex).
CREATE TABLE productos (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre TEXT NOT NULL,
  unidad TEXT NOT NULL,
  familia TEXT,
  stock_actual DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (stock_actual >= 0),
  stock_minimo DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT date_trunc('second', now()),
  stock_inicial DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (stock_inicial >= 0)
);

-- Nombre único sin distinguir mayúsculas (antes COLLATE NOCASE). Los servicios además comparan
-- sin tildes con normalizarNombre; este índice es la garantía ante dos altas simultáneas.
CREATE UNIQUE INDEX uq_productos_nombre ON productos (LOWER(nombre));
-- Requisición por familia (TC-27).
CREATE INDEX idx_productos_familia ON productos (LOWER(familia));

-- Kardex (RF-04): cada variación de stock queda como un movimiento. La cantidad siempre es
-- positiva y "sentido" dice si suma (+1) o resta (-1), así stock_actual = SUM(sentido * cantidad).
-- AJUSTE es el único tipo que puede ir en ambos sentidos (corrección del stock inicial).
CREATE TABLE movimientos_inventario (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  producto_id BIGINT NOT NULL REFERENCES productos (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('ENTRADA', 'SALIDA', 'PRODUCCION', 'MERMA', 'AJUSTE')),
  sentido SMALLINT NOT NULL CHECK (sentido IN (1, -1)),
  cantidad DOUBLE PRECISION NOT NULL CHECK (cantidad > 0),
  saldo_resultante DOUBLE PRECISION NOT NULL CHECK (saldo_resultante >= 0),
  referencia_tipo TEXT,
  referencia_id BIGINT,
  observacion TEXT,
  usuario_id BIGINT REFERENCES usuarios (id),
  fecha TIMESTAMPTZ NOT NULL DEFAULT date_trunc('second', now()),
  CHECK (
    (tipo = 'ENTRADA' AND sentido = 1)
    OR (tipo IN ('SALIDA', 'PRODUCCION', 'MERMA') AND sentido = -1)
    OR tipo = 'AJUSTE'
  )
);

-- El id es creciente: ordenar por él da el orden cronológico exacto aunque dos movimientos
-- compartan el mismo segundo en "fecha".
CREATE INDEX idx_movimientos_producto ON movimientos_inventario (producto_id, id);
-- Reportes y panel por período (RF-11, RF-14).
CREATE INDEX idx_movimientos_fecha ON movimientos_inventario (fecha);

-- Recetas (RF-06).
CREATE TABLE recetas (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre TEXT NOT NULL,
  activa BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT date_trunc('second', now())
);

CREATE UNIQUE INDEX uq_recetas_nombre ON recetas (LOWER(nombre));

CREATE TABLE receta_ingredientes (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  receta_id BIGINT NOT NULL REFERENCES recetas (id) ON DELETE CASCADE,
  producto_id BIGINT NOT NULL REFERENCES productos (id),
  cantidad_por_porcion DOUBLE PRECISION NOT NULL CHECK (cantidad_por_porcion > 0),
  UNIQUE (receta_id, producto_id)
);

-- Producción (RF-07, RF-08).
CREATE TABLE producciones (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  receta_id BIGINT NOT NULL REFERENCES recetas (id),
  porciones INTEGER NOT NULL CHECK (porciones > 0),
  usuario_id BIGINT REFERENCES usuarios (id),
  fecha TIMESTAMPTZ NOT NULL DEFAULT date_trunc('second', now())
);

-- El historial se consulta por día (TC-18).
CREATE INDEX idx_producciones_fecha ON producciones (fecha);

-- desviacion_pct (RF-08): (real − teórica) / teórica × 100. La teórica siempre es > 0.
CREATE TABLE produccion_detalle (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  produccion_id BIGINT NOT NULL REFERENCES producciones (id) ON DELETE CASCADE,
  producto_id BIGINT NOT NULL REFERENCES productos (id),
  cantidad_teorica DOUBLE PRECISION NOT NULL CHECK (cantidad_teorica >= 0),
  cantidad_real DOUBLE PRECISION NOT NULL CHECK (cantidad_real >= 0),
  diferencia DOUBLE PRECISION NOT NULL,
  desviacion_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  UNIQUE (produccion_id, producto_id)
);

-- Mermas (RF-09): técnicas (cáscaras, recortes) o por factor humano (derrames, errores).
-- El descuento de stock lo registra el kardex como movimiento MERMA con referencia a esta fila.
CREATE TABLE mermas (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  producto_id BIGINT NOT NULL REFERENCES productos (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('TECNICA', 'FACTOR_HUMANO')),
  cantidad DOUBLE PRECISION NOT NULL CHECK (cantidad > 0),
  motivo TEXT NOT NULL CHECK (length(trim(motivo)) > 0),
  usuario_id BIGINT REFERENCES usuarios (id),
  fecha TIMESTAMPTZ NOT NULL DEFAULT date_trunc('second', now())
);

-- El historial y los reportes filtran por rango de fechas (RF-10, RF-11).
CREATE INDEX idx_mermas_fecha ON mermas (fecha);
CREATE INDEX idx_mermas_producto ON mermas (producto_id);

-- Compras (RF-13). Una requisición es una solicitud de compra: NO toca stock. Lo comprado entra
-- después como ENTRADA de inventario, con su movimiento de kardex (RF-04).
CREATE TABLE proveedores (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) > 0),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT date_trunc('second', now())
);

CREATE UNIQUE INDEX uq_proveedores_nombre ON proveedores (LOWER(nombre));

-- correlativo: 1, 2, 3… sin huecos ni repetidos (UNIQUE); numero_orden es su forma impresa (OC-0001).
-- factor_reposicion se guarda con la requisición: si se ajusta después, las órdenes viejas no cambian.
CREATE TABLE requisiciones (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  correlativo INTEGER NOT NULL UNIQUE CHECK (correlativo > 0),
  numero_orden TEXT NOT NULL UNIQUE,
  proveedor_id BIGINT NOT NULL REFERENCES proveedores (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('FAMILIA', 'ESPECIFICA')),
  familia TEXT,
  factor_reposicion DOUBLE PRECISION NOT NULL CHECK (factor_reposicion > 0),
  usuario_id BIGINT REFERENCES usuarios (id),
  fecha TIMESTAMPTZ NOT NULL DEFAULT date_trunc('second', now()),
  CHECK (tipo <> 'FAMILIA' OR (familia IS NOT NULL AND length(trim(familia)) > 0))
);

CREATE INDEX idx_requisiciones_fecha ON requisiciones (fecha);

-- stock_actual y stock_minimo: foto del momento en que se pidió, para que la orden se explique sola.
CREATE TABLE requisicion_detalle (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  requisicion_id BIGINT NOT NULL REFERENCES requisiciones (id) ON DELETE CASCADE,
  producto_id BIGINT NOT NULL REFERENCES productos (id),
  stock_actual DOUBLE PRECISION NOT NULL CHECK (stock_actual >= 0),
  stock_minimo DOUBLE PRECISION NOT NULL CHECK (stock_minimo >= 0),
  cantidad_sugerida DOUBLE PRECISION NOT NULL CHECK (cantidad_sugerida > 0),
  UNIQUE (requisicion_id, producto_id)
);
