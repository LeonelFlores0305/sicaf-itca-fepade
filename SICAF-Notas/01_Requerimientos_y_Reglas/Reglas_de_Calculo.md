Relacionado: [[Requerimientos_Funcionales]] · [[Matriz_Trazabilidad]]

> Implementación en el repositorio: el seed está en `src/db/seed.js` (contraseñas con hash bcrypt) y se recarga con `npm run db:reset` (`scripts/reset-db.js`). El SQL de la sección siguiente es la referencia de diseño.

---

## 1. Seed Data inicial

### Usuarios de prueba

|Usuario|Contraseña|Rol|
|---|---|---|
|`admin`|`Admin123*`|Administrador|
|`bodega`|`Bodega123*`|Bodeguero|
|`cocina`|`Cocina123*`|Cocinero|
|`caja`|`Caja123*`|Cajero|

> [!warning] Hash obligatorio En el seed **no** se insertan contraseñas en texto plano. Se genera el hash con bcrypt (`saltRounds = 10`) mediante un script Node (`seed.js`) y se inserta el resultado. Verifica con TC-03.

### Insumos de prueba

|Insumo|Unidad|Stock inicial|Stock mínimo|Familia (propuesta)|
|---|---|---|---|---|
|Pollo|Libra|50|15|Carnes|
|Arroz|Libra|100|30|Granos|
|Tomate|Libra|40|10|Verduras|
|Aceite|Litro|20|5|Abarrotes|
|Sal|Libra|10|3|Abarrotes|

### Recetas de prueba (cantidades por porción)

**Arroz con pollo**

|Ingrediente|Cantidad por porción|Unidad|
|---|---|---|
|Pollo|0.50|lb|
|Arroz|0.25|lb|
|Tomate|0.10|lb|
|Aceite|0.02|L|
|Sal|0.01|lb|

**Ensalada**

|Ingrediente|Cantidad por porción|Unidad|
|---|---|---|
|Tomate|0.15|lb|
|Sal|0.05|lb|

### Script SQL de referencia (`seed-data.sql`)

sql

```sql
-- Limpieza (orden respetando llaves foráneas)
DELETE FROM movimientos_inventario;
DELETE FROM produccion_detalle;
DELETE FROM producciones;
DELETE FROM mermas;
DELETE FROM receta_ingredientes;
DELETE FROM recetas;
DELETE FROM productos;
DELETE FROM usuarios;

-- Usuarios: password_hash se genera con bcrypt desde seed.js (no texto plano)
-- INSERT INTO usuarios (username, password_hash, rol, activo) VALUES (...);

-- Productos / insumos
INSERT INTO productos (id, nombre, unidad, stock_actual, stock_minimo, familia) VALUES
 (1, 'Pollo',  'Libra', 50,  15, 'Carnes'),
 (2, 'Arroz',  'Libra', 100, 30, 'Granos'),
 (3, 'Tomate', 'Libra', 40,  10, 'Verduras'),
 (4, 'Aceite', 'Litro', 20,  5,  'Abarrotes'),
 (5, 'Sal',    'Libra', 10,  3,  'Abarrotes');

-- Recetas
INSERT INTO recetas (id, nombre) VALUES (1, 'Arroz con pollo'), (2, 'Ensalada');

INSERT INTO receta_ingredientes (receta_id, producto_id, cantidad_por_porcion) VALUES
 (1, 1, 0.50),  -- pollo
 (1, 2, 0.25),  -- arroz
 (1, 3, 0.10),  -- tomate
 (1, 4, 0.02),  -- aceite
 (1, 5, 0.01),  -- sal
 (2, 3, 0.15),  -- ensalada: tomate
 (2, 5, 0.05);  -- ensalada: sal

-- Movimientos iniciales (saldo inicial en kardex)
INSERT INTO movimientos_inventario (producto_id, tipo, cantidad, saldo_resultante, referencia)
SELECT id, 'ENTRADA', stock_actual, stock_actual, 'SALDO_INICIAL' FROM productos;
```

---

## 2. Fórmula general de consumo teórico

```
consumo_teorico(ingrediente) = cantidad_por_porcion(ingrediente) × numero_de_porciones
stock_nuevo(ingrediente)     = stock_actual − consumo (teórico o real)
```

**Invariantes (RNF-03):**

1. `stock_nuevo >= 0` para **todos** los ingredientes; si alguno incumple, se aborta **toda** la producción (`ROLLBACK`).
2. `stock_actual` = suma de movimientos del kardex.
3. Toda variación de stock genera un movimiento en el kardex dentro de la **misma transacción**.

> [!tip] Precisión decimal JavaScript usa punto flotante (`0.1 × 20 = 2.0000000000000004` es posible en otros casos). Redondea a 4 decimales con `Math.round(x * 10000) / 10000`, o almacena en milésimas (enteros). Las comparaciones en las pruebas deben usar tolerancia (`toBeCloseTo`).

---

## 3. Regla exacta: "Arroz con pollo" por porción

|Ingrediente|Por 1 porción|
|---|---|
|Pollo|0.50 lb|
|Arroz|0.25 lb|
|Tomate|0.10 lb|
|Aceite|0.02 L|
|Sal|0.01 lb|

## 4. Prueba de integración: 20 porciones (TC-15)

**Precondición:** seed recién cargado (`reset-db.sh`). Usuario `cocina`. **Entrada:** receta "Arroz con pollo", **20 porciones**.

|Ingrediente|Cálculo|Descuento esperado|Stock antes|Stock esperado después|¿Alerta (≤ mín)?|
|---|---|---|---|---|---|
|Pollo|0.50 × 20|**10 lb**|50|**40**|No (mín. 15)|
|Arroz|0.25 × 20|**5 lb**|100|**95**|No (mín. 30)|
|Tomate|0.10 × 20|**2 lb**|40|**38**|No (mín. 10)|
|Aceite|0.02 × 20|**0.4 L**|20|**19.6**|No (mín. 5)|
|Sal|0.01 × 20|**0.2 lb**|10|**9.8**|No (mín. 3)|

**Resultado esperado**

- Producción registrada (receta, 20 porciones, fecha, usuario).
- 5 movimientos de kardex tipo `PRODUCCION` con saldos de la tabla anterior.
- Evidencia: capturas **antes y después** (entregable Semana 2).

**Aserciones automatizables (Jest)**

js

```js
expect(stock('Pollo')).toBeCloseTo(40, 4);
expect(stock('Arroz')).toBeCloseTo(95, 4);
expect(stock('Tomate')).toBeCloseTo(38, 4);
expect(stock('Aceite')).toBeCloseTo(19.6, 4);
expect(stock('Sal')).toBeCloseTo(9.8, 4);
```

---

## 5. Casos relacionados de integridad y variaciones

### TC-17 — Insumo insuficiente (todo o nada)

Con el seed limpio, el máximo de porciones de "Arroz con pollo" por insumo es:

|Insumo|Stock|Por porción|Máx. porciones|
|---|---|---|---|
|Pollo|50|0.50|100|
|Arroz|100|0.25|400|
|Tomate|40|0.10|400|
|Aceite|20|0.02|1000|
|Sal|10|0.01|1000|

→ **Limitante: Pollo (100 porciones)**. Registrar **101 porciones** (necesita 50.5 lb de pollo) debe fallar con mensaje claro y **dejar todos los stocks intactos** (sin descuentos parciales).

### TC-16 — Consumo real distinto al teórico

`diferencia = consumo_real − consumo_teorico`; `desviación % = diferencia / teorico × 100`.

Ejemplo del plan: consumo real de **22 lb de pollo** vs. teórico **10 lb** (20 porciones):

|Concepto|Valor|
|---|---|
|Teórico|10 lb|
|Real|22 lb|
|Diferencia|+12 lb|
|Desviación|+120 %|
|Stock pollo final (desde 50)|28 lb|

> [!note] Observación Una desviación de +120 % es extrema; sirve como caso de prueba para verificar que el sistema **registra y resalta** la diferencia. Considera añadir un caso con desviación realista (p. ej. 11 lb, +10 %).

### Ensalada (caso adicional sugerido)

10 porciones → Tomate: 0.15 × 10 = **1.5 lb**; Sal: 0.05 × 10 = **0.5 lb**.

### Efecto de otras operaciones del plan sobre el seed

|Caso|Operación|Resultado esperado|
|---|---|---|
|TC-09|Entrada +20 lb pollo (50 → 70)|Kardex con saldo 70|
|TC-10|Salida −5 lb arroz (100 → 95)|Stock arroz 95|
|TC-12|Salida de 200 lb de arroz|Rechazada; stock sin cambios|
|TC-13|Salida que deje Sal ≤ 3 lb (p. ej. −7 lb → 3)|Alerta activa (3 ≤ 3)|

## 6. Regla de requisición (propuesta, RF-13)

```
cantidad_a_comprar = max(0, (stock_minimo × factor_reposicion) − stock_actual)
```

Con `factor_reposicion = 3` (ajustable): Pollo con stock 10 lb → `max(0, 15×3 − 10) = 35 lb`. _Validar la fórmula real con la encargada de la cafetería._

## 7. Reset de datos entre ciclos

> [!note] Implementado como `npm run db:reset` (`scripts/reset-db.js`), en Node y con PostgreSQL. El script de abajo es el diseño original para SQLite.

bash

`#!/usr/bin/env bash # reset-db.sh — recarga el seed antes de cada ciclo de pruebas set -e rm -f ./data/sicaf.db node ./src/db/migrate.js     # crea esquema node ./src/db/seed.js        # inserta seed (con hashes bcrypt) echo "BD reiniciada con seed-data"`