-- Reversión: DROP INDEX idx_mermas_producto; DROP INDEX idx_mermas_fecha; DROP TABLE mermas;
-- Mermas (RF-09): técnicas (cáscaras, recortes) o por factor humano (derrames, errores).
-- El descuento de stock lo registra el kardex como movimiento MERMA con referencia a esta fila.

CREATE TABLE mermas (
  id INTEGER PRIMARY KEY,
  producto_id INTEGER NOT NULL REFERENCES productos (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('TECNICA', 'FACTOR_HUMANO')),
  cantidad REAL NOT NULL CHECK (cantidad > 0),
  motivo TEXT NOT NULL CHECK (length(trim(motivo)) > 0),
  usuario_id INTEGER REFERENCES usuarios (id),
  fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- El historial y los reportes filtran por rango de fechas (RF-10, RF-11).
CREATE INDEX idx_mermas_fecha ON mermas (fecha);
CREATE INDEX idx_mermas_producto ON mermas (producto_id);
