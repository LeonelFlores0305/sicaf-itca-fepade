-- Reversión: ALTER TABLE productos DROP COLUMN stock_inicial;
-- Guarda el stock inicial para poder corregirlo después. Mientras no exista el kardex
-- (Sprint 2) ningún movimiento ha alterado el saldo, así que el inicial es el actual.

ALTER TABLE productos ADD COLUMN stock_inicial REAL NOT NULL DEFAULT 0 CHECK (stock_inicial >= 0);

UPDATE productos SET stock_inicial = stock_actual;
