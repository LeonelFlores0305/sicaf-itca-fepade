# Plan de 5 Semanas — Sprint 1 a Sprint 5

**Periodo:** lunes 26 de octubre → viernes 27 de noviembre de 2026 **Enfoque:** Scrum ligero, MVP incremental. Cada sprint cierra con evidencias de pruebas y demo funcional. **Regla de tiempo:** reservar **20 %** de cada semana exclusivamente para pruebas.

Relacionado: [[Requerimientos_Funcionales]] · [[Matriz_Trazabilidad]] · [[Registro_Defectos]]

## Calendario

|Sprint|Fechas|Enfoque|TC|
|---|---|---|---|
|1|26 – 30 oct 2026|Cimientos y seguridad|TC-01…08|
|2|2 – 6 nov 2026|Inventario y producción|TC-09…18|
|3|9 – 13 nov 2026|Mermas y reportes|TC-19…26|
|4|16 – 20 nov 2026|Compras y dashboard|TC-27…33|
|5|23 – 27 nov 2026|Despliegue, regresión y UAT|TC-34…40|

> [!note] Estado al 30-oct-2026 Hoy es el cierre del Sprint 1: corresponde entregar `Evidencias_Semana1.pdf` con 0 defectos críticos abiertos.

## Stack y librerías

|Capa|Tecnología|
|---|---|
|Runtime / API|Node.js + Express|
|BD desarrollo|SQLite (`better-sqlite3` recomendado por sus transacciones síncronas; alternativa `sqlite3`)|
|BD despliegue|PostgreSQL (Supabase/Neon)|
|Seguridad|`bcrypt`, `jsonwebtoken` (o `express-session`), `helmet`, `express-rate-limit`, `dotenv`|
|Validación|`zod` o `express-validator`|
|Reportes|`pdfkit` (PDF), `exceljs` (Excel), `csv-stringify` (CSV)|
|Pruebas|`jest`, `supertest`, Postman/Thunder Client|
|Despliegue|Northflank (backend), Supabase/Neon (BD), GitHub (`main`, `develop`, `test`)|

> [!tip] SQLite → PostgreSQL Mantén las consultas en SQL estándar y centraliza el acceso a datos en un módulo (`db/`) para facilitar la migración. Evita funciones específicas de SQLite fuera de ese módulo.

---

## Sprint 1 — Cimientos y seguridad (26–30 oct)

**Módulos:** Autenticación, Roles, CRUD de Productos/Insumos **RF:** RF-01, RF-02, RF-03 · **RNF:** RNF-04

**Tareas**

- [x]  Inicializar repo Git (ramas `main`, `develop`, `test`), `.gitignore`, `.env.example`
- [x]  Estructura Express: `src/{routes,controllers,middlewares,services,db,utils}`
- [x]  Esquema SQLite: `usuarios`, `productos` + migración inicial
- [x]  Seed de usuarios (hash bcrypt) e insumos ([[Reglas_de_Calculo]])
- [x]  `POST /api/auth/login`, middleware `authenticate` y `authorize(...roles)`
- [x]  CRUD `/api/productos` con validación
- [x]  Frontend mínimo: login + listado/formulario de insumos
- [x]  Ejecutar TC-01…TC-08 y documentar evidencias
- [x]  Script `reset-db.sh` → implementado como `npm run db:reset` (`scripts/reset-db.js`)

**Entregables:** `Evidencias_Semana1.pdf` · Matriz de casos y trazabilidad inicial · seed-data funcional · 0 críticos abiertos

---

## Sprint 2 — Inventario y producción (2–6 nov) ⚠️ módulo crítico

**Módulos:** Kardex, Entradas/Salidas, Recetas, Producción **RF:** RF-04, RF-05, RF-06, RF-07, RF-08 · **RNF:** RNF-03

**Tareas**

- [x]  Tablas `movimientos_inventario`, `recetas`, `receta_ingredientes`, `producciones`, `produccion_detalle`
- [x]  Servicio de inventario con **transacciones** (`BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK`) y `CHECK (stock_actual >= 0)`
- [x]  Endpoints de entradas/salidas y kardex por producto
- [x]  Alerta de stock mínimo
- [x]  CRUD de recetas
- [x]  Producción con descuento automático (todo o nada) + consumo real vs. teórico
- [x]  Pruebas unitarias del cálculo y de integración (Jest + supertest)
- [x]  Ejecutar TC-09…TC-18; capturas **antes/después** de TC-15
- [x]  Regresión de Sprint 1

**Entregables:** `Evidencias_Semana2.pdf` · demo documentada del descuento automático (20 porciones)

---

## Sprint 3 — Mermas y reportes (9–13 nov)

**Módulos:** Mermas, Reportes PDF/Excel **RF:** RF-09, RF-10, RF-11, RF-12 · **RNF:** RNF-02

**Tareas**

- [x]  Tabla `mermas` (`TECNICA` / `FACTOR_HUMANO`) y descuento transaccional
- [x]  Historial de mermas con filtro `desde–hasta`
- [x]  Servicios de reporte: inventario, kardex, producción, mermas
- [x]  Exportación PDF (`pdfkit`) y Excel (`exceljs`) por streaming
- [x]  Manejo de rango vacío ("sin registros")
- [x]  Ejecutar TC-19…TC-26
- [x]  **Regresión desde esta semana** (TC-01, TC-15)

**Entregables:** `Evidencias_Semana3.pdf` · PDF y Excel reales generados por el sistema

---

## Sprint 4 — Compras y dashboard (16–20 nov)

**Módulos:** Requisición/Orden de Compra, Dashboard **RF:** RF-13, RF-14

**Tareas**

- [x]  Atributo `familia` en productos; tablas `proveedores`, `requisiciones`, `requisicion_detalle`
- [x]  Requisición por familia y específica; número de orden correlativo
- [x]  Exportación CSV/Excel con proveedor y nº de orden
- [x]  Endpoint y vista de dashboard: producción del día, stock crítico (rojo), mermas del período
- [x]  Ocultar/bloquear compras para roles no admin
- [x]  Ejecutar TC-27…TC-33 + regresión

**Entregables:** `Evidencias_Semana4.pdf` · CSV de requisición real

---

## Sprint 5 — Despliegue, regresión y UAT (23–27 nov)

**Módulos:** todos (regresión) + producción **RNF:** RNF-01, RNF-02, RNF-05, RNF-06, RNF-07

**Tareas**

- [x]  Migrar esquema a PostgreSQL (Supabase/Neon); variables de entorno documentadas
- [x]  Desplegar en Northflank; "calentar" el servicio 10 min antes de la demo
- [x]  Smoke test (TC-34), login en producción (TC-35)
- [x]  Flujo E2E (TC-36) y regresión (TC-37)
- [x]  Rendimiento (TC-38, TC-39)
- [x]  Grabar demo de respaldo → [video (06-dic-2026)](https://liveitcaedu-my.sharepoint.com/:v:/g/personal/leonel_flores21_itca_edu_sv/IQCAl6VBAnYgTL3vaE6VSOcmAQ4Yy4yjCLeuxX8hq5H_BoE?nav=eyJyZWZlcnJhbEluZm8iOnsicmVmZXJyYWxBcHAiOiJPbmVEcml2ZUZvckJ1c2luZXNzIiwicmVmZXJyYWxBcHBQbGF0Zm9ybSI6IldlYiIsInJlZmVycmFsTW9kZSI6InZpZXciLCJyZWZlcnJhbFZpZXciOiJNeUZpbGVzTGlua0NvcHkifX0&e=EogSjW)
- [ ]  **UAT con la encargada** (TC-40), agendado con 2 semanas de anticipación
- [x]  Pruebas manuales en Chrome, Firefox y Edge
- [ ]  Tag `v1.0-mvp` en `main`

**Entregables**

- [ ]  `Evidencias_Semana5.pdf` (con acta UAT firmada)
- [x]  Documento de lecciones aprendidas
- [ ]  Repositorio con `main` estable y tag `v1.0-mvp`
- [x]  Manual breve de despliegue
- [x]  Registro de defectos final

---

## Definition of Done (por sprint)

1. Casos del sprint ejecutados y documentados con evidencia.
2. 0 defectos críticos abiertos; altos con plan de mitigación.
3. Regresión de casos clave previos aprobada.
4. Código integrado en `develop` y probado en rama `test`.
5. Evidencias guardadas en `03_evidencias/semanaX/`.

## Riesgos clave

|Riesgo|Prob.|Impacto|Mitigación|
|---|---|---|---|
|Retraso de desarrollo reduce tiempo de pruebas|Alta|Alto|20 % del tiempo de cada semana para QA|
|Datos inconsistentes por no reiniciar BD|Media|Alto|`reset-db.sh` antes de cada ciclo|
|Free tier hiberna antes de la demo|Media|Alto|Northflank + calentar 10 min antes|
|Encargada no asiste al UAT|Media|Medio|Agendar con 2 semanas; grabar demo|
|Defectos críticos tardíos|Media|Alto|Regresión desde Semana 3|

## Bitácora diaria (plantilla)

markdown

`### YYYY-MM-DD - **Hecho:** - **Bloqueos:** - **Casos ejecutados:** TC-xx (PASÓ/FALLÓ) - **Bugs abiertos/cerrados:** BUG-xx - **Siguiente:**`