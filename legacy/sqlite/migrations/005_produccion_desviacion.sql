-- Reversión: DROP INDEX idx_producciones_fecha; ALTER TABLE produccion_detalle DROP COLUMN desviacion_pct;
-- RF-08 pide guardar el % de desviación por ingrediente: (real − teórica) / teórica × 100.
-- La teórica siempre es > 0 (cantidad por porción > 0 y porciones > 0), así que nunca divide por 0.

ALTER TABLE produccion_detalle ADD COLUMN desviacion_pct REAL NOT NULL DEFAULT 0;

-- El historial se consulta por día (TC-18).
CREATE INDEX idx_producciones_fecha ON producciones (fecha);
