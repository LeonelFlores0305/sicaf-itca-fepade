Matriz de Trazabilidad (RF ↔ TC)

Relacionado: [[Requerimientos_Funcionales]] · [[Reglas_de_Calculo]] · [[Plan_Semanas]] · [[Registro_Defectos]]

**Objetivo:** garantizar que cada requerimiento funcional esté cubierto por al menos un caso de prueba y que los 40 casos (TC-01 a TC-40) tengan un requerimiento que los justifique.

---

## 1. Catálogo de casos por sprint

### Semana 1 — Cimientos y seguridad

_Módulos: Login, Roles, CRUD de Productos · Entregable: `Evidencias_Semana1.pdf`, 0 defectos críticos abiertos_

| TC    | Caso de prueba                                      | Tipo            | RF             | Estado |
| ----- | --------------------------------------------------- | --------------- | -------------- | ------ |
| TC-01 | Login con credenciales válidas → acceso concedido   | Funcional       | RF-01          | ✅      |
| TC-02 | Login con credenciales inválidas → mensaje de error | Funcional       | RF-01          | ✅      |
| TC-03 | Contraseña almacenada con hash (no texto plano)     | Seguridad       | RF-01 (RNF-04) | ✅      |
| TC-04 | Administrador accede a todos los módulos            | Seguridad/Roles | RF-02          | ✅      |
| TC-05 | Bodeguero no accede al módulo de usuarios           | Seguridad/Roles | RF-02          | ✅      |
| TC-06 | Crear insumo con datos válidos → aparece en lista   | Funcional       | RF-03          | ✅      |
| TC-07 | Crear insumo sin nombre → validación impide guardar | Funcional       | RF-03          | ✅      |
| TC-08 | Editar insumo existente → cambio reflejado          | Funcional       | RF-03          | ✅      |
### Semana 2 — Inventario y producción (módulo crítico)

_Módulos: Kardex, Entradas/Salidas, Recetas, Producción · Entregable: `Evidencias_Semana2.pdf` + demo del descuento automático (TC-15) con capturas antes/después_

|TC|Caso de prueba|Tipo|RF|Estado|
|---|---|---|---|---|
|TC-09|Entrada de inventario (+20 lb pollo) → kardex actualizado|Integración|RF-04|✅|
|TC-10|Salida de inventario (−5 lb arroz) → stock disminuido|Integración|RF-04|✅|
|TC-11|Kardex muestra todos los movimientos con saldo correcto|Funcional|RF-04|✅|
|TC-12|Sistema impide salida mayor al stock disponible|Integridad|RF-04 (RNF-03)|✅|
|TC-13|Alerta activa cuando stock ≤ stock mínimo|Funcional|RF-05|✅|
|TC-14|Crear receta "Arroz con pollo" con 5 ingredientes|Funcional|RF-06|✅|
|TC-15|Producción de 20 porciones → descuenta 10 lb pollo, 5 lb arroz, etc.|Integración|RF-07|✅|
|TC-16|Consumo real distinto al teórico (22 lb pollo) → registra diferencia|Integración|RF-08|✅|
|TC-17|Producción con insumo insuficiente → error y sin descuento|Integridad|RF-07 (RNF-03)|✅|
|TC-18|Historial de producción lista las producciones del día|Funcional|RF-07|✅|
### Semana 3 — Mermas y reportes

_Módulos: Mermas, Reportes PDF/Excel · Entregable: `Evidencias_Semana3.pdf` + PDF y Excel reales adjuntos_

|TC|Caso de prueba|Tipo|RF|Estado|
|---|---|---|---|---|
|TC-19|Merma técnica (cáscaras) → descuenta inventario|Integración|RF-09|✅|
|TC-20|Merma por factor humano (derrame) → descuenta inventario|Integración|RF-09|✅|
|TC-21|Historial de mermas por rango de fechas → filtra bien|Funcional|RF-10|✅|
|TC-22|Reporte de kardex → PDF descargable y legible|Funcional|RF-11, RF-12|✅|
|TC-23|Reporte de producción → Excel descargable con datos correctos|Funcional|RF-11, RF-12|✅|
|TC-24|Filtro "desde–hasta" funciona en todos los reportes|Funcional|RF-11|✅|
|TC-25|Reporte con rango sin datos → "sin registros", sin fallar|Robustez|RF-10, RF-11|✅|
|TC-26|Suma total de mermas del reporte coincide con la BD|Integridad|RF-10, RF-11|✅|
### Semana 4 — Compras y dashboard

_Módulos: Requisición/Orden de Compra, Dashboard · Entregable: `Evidencias_Semana4.pdf` + CSV de requisición real_

|TC|Caso de prueba|Tipo|RF|Estado|
|---|---|---|---|---|
|TC-27|Requisición por familia (p. ej. carnes)|Funcional|RF-13|✅|
|TC-28|Requisición específica (producto individual)|Funcional|RF-13|✅|
|TC-29|Exportar requisición a CSV/Excel con proveedor y nº de orden|Funcional|RF-13|✅|
|TC-30|Dashboard muestra producción del día|Funcional|RF-14|✅|
|TC-31|Dashboard marca en rojo insumos bajo stock mínimo|Funcional|RF-14, RF-05|✅|
|TC-32|Dashboard muestra total de mermas del período|Funcional|RF-14|✅|
|TC-33|Usuario sin rol admin no ve opciones de compras|Seguridad/Roles|RF-02, RF-13|✅|
### Semana 5 — Despliegue, regresión y UAT

_Módulos: todos (regresión) + producción · Entregable: `Evidencias_Semana5.pdf` con acta UAT firmada, lecciones aprendidas, tag `v1.0-mvp`, manual de despliegue_

|TC|Caso de prueba|Tipo|RF / RNF|Estado|
|---|---|---|---|---|
|TC-34|Smoke test: todos los módulos accesibles en URL desplegada|Despliegue|RF-01…RF-14, RNF-06, RNF-07|✅|
|TC-35|Login funciona en producción con BD Supabase/Neon|Despliegue|RF-01|✅|
|TC-36|Flujo completo: compra → inventario → producción → merma → reporte|End-to-End|RF-04, RF-07, RF-09, RF-11, RF-13|✅|
|TC-37|Regresión: re-ejecutar TC-01, TC-15, TC-22, TC-30|Regresión|RF-01, RF-07, RF-11/12, RF-14|✅|
|TC-38|Listado de inventario responde ≤ 2 s|Rendimiento|RF-03, RNF-02|✅|
|TC-39|Generación de PDF ≤ 5 s|Rendimiento|RF-12, RNF-02|✅|
|TC-40|UAT: la encargada realiza una operación real guiada y valida|Aceptación|RF-01…RF-14, RNF-01|☐|

> [!info] Demostración grabada (06-dic-2026): [video](https://liveitcaedu-my.sharepoint.com/:v:/g/personal/leonel_flores21_itca_edu_sv/IQCAl6VBAnYgTL3vaE6VSOcmAQ4Yy4yjCLeuxX8hq5H_BoE?nav=eyJyZWZlcnJhbEluZm8iOnsicmVmZXJyYWxBcHAiOiJPbmVEcml2ZUZvckJ1c2luZXNzIiwicmVmZXJyYWxBcHBQbGF0Zm9ybSI6IldlYiIsInJlZmVycmFsTW9kZSI6InZpZXciLCJyZWZlcnJhbFZpZXciOiJNeUZpbGVzTGlua0NvcHkifX0&e=EogSjW). Recorre TC-36 completo con los cuatro roles. TC-40 queda pendiente de la aprobación final.

---

## 2. Matriz RF → TC (cobertura)

|Requerimiento|Descripción corta|Casos de prueba que lo cubren|Sprint(s)|Cobertura|
|---|---|---|---|---|
|**RF-01**|Login + rol + hash|TC-01, TC-02, TC-03, TC-35, TC-37|1, 5|✅|
|**RF-02**|Acceso por rol|TC-04, TC-05, TC-33|1, 4|✅|
|**RF-03**|CRUD productos/insumos|TC-06, TC-07, TC-08, TC-38|1, 5|✅|
|**RF-04**|Entradas/salidas y kardex|TC-09, TC-10, TC-11, TC-12, TC-36|2, 5|✅|
|**RF-05**|Alerta stock mínimo|TC-13, TC-31|2, 4|✅|
|**RF-06**|Recetas|TC-14|2|⚠️ 1 caso|
|**RF-07**|Producción + descuento|TC-15, TC-17, TC-18, TC-36, TC-37|2, 5|✅|
|**RF-08**|Consumo real vs. teórico|TC-16|2|⚠️ 1 caso|
|**RF-09**|Mermas técnica/humana|TC-19, TC-20, TC-36|3, 5|✅|
|**RF-10**|Historial de mermas|TC-21, TC-25, TC-26|3|✅|
|**RF-11**|Reportes filtrados|TC-22, TC-23, TC-24, TC-25, TC-26, TC-36, TC-37|3, 5|✅|
|**RF-12**|Exportar PDF/Excel|TC-22, TC-23, TC-39|3, 5|✅|
|**RF-13**|Requisiciones|TC-27, TC-28, TC-29, TC-33, TC-36|4, 5|✅|
|**RF-14**|Dashboard|TC-30, TC-31, TC-32, TC-37|4, 5|✅|
|**Transversal**|Despliegue/UAT/Rendimiento|TC-34, TC-38, TC-39, TC-40|5|✅|

> [!tip] Reforzar cobertura RF-06 y RF-08 tienen un único caso. Sugerencias (casos extra opcionales fuera de los 40 oficiales): receta con ingrediente duplicado/cantidad ≤ 0 (RF-06) y consumo real menor al teórico (RF-08).

## 3. Matriz inversa TC → RF (resumen por tipo)

|Tipo de prueba|Casos|Cantidad|
|---|---|---|
|Funcional|TC-01, 02, 06, 07, 08, 11, 13, 14, 18, 21, 22, 23, 24, 27, 28, 29, 30, 31, 32|19|
|Seguridad / Roles|TC-03, 04, 05, 33|4|
|Integración|TC-09, 10, 15, 16, 19, 20|6|
|Integridad|TC-12, 17, 26|3|
|Robustez|TC-25|1|
|Despliegue|TC-34, 35|2|
|End-to-End|TC-36|1|
|Regresión|TC-37|1|
|Rendimiento|TC-38, 39|2|
|Aceptación (UAT)|TC-40|1|
|**Total**||**40**|

## 4. Cobertura de RNF

|RNF|Verificado por|
|---|---|
|RNF-01 Usabilidad|TC-40 (cronometrar operación ≤ 3 min)|
|RNF-02 Rendimiento|TC-38, TC-39|
|RNF-03 Integridad|TC-12, TC-17, TC-26|
|RNF-04 Seguridad|TC-03, TC-04, TC-05 (+ verificación de timeout de sesión)|
|RNF-05 Compatibilidad|Smoke manual en Chrome/Firefox/Edge durante TC-34|
|RNF-06 Disponibilidad|TC-34, TC-40|
|RNF-07 Portabilidad|Manual de despliegue + TC-34/35|

## 5. Criterios de aprobación (cierre Semana 5)

|#|Criterio|Umbral|
|---|---|---|
|1|Casos ejecutados|40 de 40|
|2|Tasa de éxito|≥ 90 % (36 de 40)|
|3|Defectos críticos abiertos|0|
|4|Defectos altos abiertos|≤ 2 (con plan de mitigación)|
|5|Módulos funcionales en producción|100 % del MVP|
|6|UAT con la encargada|Aprobado (acta firmada)|
|7|Evidencias|Completas en las 5 semanas|

## 6. Tablero de avance (completar durante la ejecución)

| Semana    | Casos  | Ejecutados | Pasaron | Fallaron | Bloqueados | % éxito |
| --------- | ------ | ---------- | ------- | -------- | ---------- | ------- |
| 1         | 8      |            |         |          |            |         |
| 2         | 10     |            |         |          |            |         |
| 3         | 8      |            |         |          |            |         |
| 4         | 7      |            |         |          |            |         |
| 5         | 7      |            |         |          |            |         |
| **Total** | **40** |            |         |          |            |         |