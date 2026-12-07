# SICAF

Sistema Integral de Control Operativo y Administrativo de la Cafetería ITCA FEPADE, sede Santa Tecla. Proyecto académico para controlar inventario, producción, mermas, reportes y compras, con trazabilidad de cada movimiento de stock.

## Estado

Al 6 de diciembre de 2026, el MVP está completo y publicado; solo falta la aprobación final (UAT con la encargada, TC-40).

- **Aplicación:** https://p01--sicaf-itca--khv67vjys7xx.code.run
- **Demostración grabada:** [ver el video (28 min)](https://liveitcaedu-my.sharepoint.com/:v:/g/personal/leonel_flores21_itca_edu_sv/IQCAl6VBAnYgTL3vaE6VSOcmAQ4Yy4yjCLeuxX8hq5H_BoE?nav=eyJyZWZlcnJhbEluZm8iOnsicmVmZXJyYWxBcHAiOiJPbmVEcml2ZUZvckJ1c2luZXNzIiwicmVmZXJyYWxBcHBQbGF0Zm9ybSI6IldlYiIsInJlZmVycmFsTW9kZSI6InZpZXciLCJyZWZlcnJhbFZpZXciOiJNeUZpbGVzTGlua0NvcHkifX0&e=EogSjW)
- Los seis módulos del alcance funcionan en producción (Northflank + PostgreSQL en Supabase).
- 23 archivos de pruebas automatizadas, 849 pruebas aprobadas (`npm test`).
- Casos TC-01 a TC-39 aprobados; 7 defectos registrados, todos cerrados (`04_defectos/`).
- Manuales, acta de UAT y lecciones aprendidas en PDF en `07_documentacion/` (fuentes en `07_documentacion/fuentes/`).

## Alcance

| Módulo | Funcionalidad | Requerimientos | Sprint |
| --- | --- | --- | --- |
| Seguridad | Inicio de sesión y acceso por rol | RF-01, RF-02 | 1 |
| Inventario | Insumos, entradas, salidas, kardex y alerta de stock mínimo | RF-03 a RF-05 | 1-2 |
| Producción | Recetas, descuento automático y consumo real frente a teórico | RF-06 a RF-08 | 2 |
| Mermas | Registro técnico o por factor humano e historial por fechas | RF-09, RF-10 | 3 |
| Reportes | Inventario, kardex, producción y mermas, con exportación a PDF y Excel | RF-11, RF-12 | 3 |
| Compras y dashboard | Requisiciones e indicadores operativos | RF-13, RF-14 | 4 |

Roles: Administrador, Bodeguero, Cocinero y Cajero. Salvo las reglas de acceso exigidas por el plan, la matriz de permisos es una propuesta pendiente de validar con la encargada de la cafetería.

## Reglas de negocio

- El inventario nunca puede quedar negativo ni inconsistente.
- Toda variación de stock se ejecuta en una transacción SQL y genera un movimiento de kardex.
- El stock actual debe coincidir con la suma de los movimientos del kardex.
- Una producción se registra completa o no se registra: si falta un insumo, no se descuenta ninguno.
- Consumo teórico por ingrediente: `cantidad_por_porcion × porciones`.
- Si se informa el consumo real, el stock se descuenta con ese valor y se registra la diferencia con el teórico.
- Hay alerta de stock cuando `stock_actual <= stock_minimo`.
- Las cantidades se redondean a 4 decimales.

## Tecnología

| Capa | Tecnología |
| --- | --- |
| API | Node.js 22+ (CommonJS) y Express 5 |
| Base de datos | PostgreSQL con `pg`: local en desarrollo y pruebas; Supabase en producción |
| Seguridad | `bcryptjs` (hash), `jsonwebtoken` en cookie HttpOnly, `helmet` (CSP y cabeceras), `express-rate-limit` (intentos de login) |
| Validación | `zod` en cada ruta |
| Reportes | `pdfkit` (PDF), `exceljs` (Excel) y CSV propio |
| Interfaz | HTML, CSS y JavaScript sin framework, servidos por la misma API |
| Pruebas | Jest y Supertest, contra una base de datos de prueba separada |
| Despliegue | Docker en Northflank, con migraciones automáticas al arrancar |

## Instalación

Requisitos: Node.js 22 o superior, Git y PostgreSQL (probado con la versión 19).

1. Crea las bases de datos vacías (en pgAdmin o `psql`): `sicaf` para la aplicación y `sicaf_test` para las pruebas.
2. Copia `.env.example` a `.env` y completa `PGPASSWORD` y `JWT_SECRET`.
3. Instala, crea las tablas y carga los datos de prueba:

```bash
git clone https://github.com/LeonelFlores0305/sicaf-itca-fepade.git
cd sicaf-itca-fepade
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

### Migrar datos desde la versión SQLite

Si tienes datos en `data/sicaf.db` (versiones anteriores), cópialos una sola vez a una BD PostgreSQL vacía **en lugar de** `db:seed`:

```bash
npm run db:migrar-sqlite -- --simular   # verifica todo y deshace (ROLLBACK)
npm run db:migrar-sqlite                # copia y confirma
```

El script conserva los ids, ajusta las secuencias y verifica fila por fila y el kardex antes del COMMIT. Si algo no cuadra, no deja nada. El archivo SQLite solo se lee.

La aplicación queda en `http://localhost:3000`. Para comprobar que la API y la base de datos responden, abre `http://localhost:3000/api/health/bd`; la respuesta esperada es:

```json
{ "ok": true, "bd": true }
```

### Usuarios de prueba

El seed crea un usuario por rol: `admin` (Administrador), `bodega` (Bodeguero), `cocina` (Cocinero) y `caja` (Cajero). Las contraseñas están en `src/db/seed.js`; cámbialas antes de un uso real.

## Despliegue

Paso a paso (Neon o Supabase + Northflank, variables, carga de datos, verificación y respaldo): [`07_documentacion/Manual_Despliegue_SICAF.pdf`](07_documentacion/Manual_Despliegue_SICAF.pdf).

## Configuración

Las variables se definen en un archivo `.env` en la raíz, que Git ignora. **[`.env.example`](.env.example) es la referencia completa**: explica cada variable, su valor por defecto, sus límites y un ejemplo para Supabase y para Neon. Para trabajar en local basta con copiarlo y completar `PGPASSWORD` y `JWT_SECRET`.

| Grupo | Variables | Notas |
| --- | --- | --- |
| Servidor | `PORT`, `NODE_ENV`, `TRUST_PROXY` | Por defecto puerto 3000; en producción, cookie segura y un proxy de confianza. |
| Base de datos | `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` o `DATABASE_URL` | `DATABASE_URL` (Supabase o Neon) tiene prioridad sobre las `PG*`. |
| SSL | `PGSSL`, `PGSSL_CA`, `PGSSL_REJECT_UNAUTHORIZED` | Apagado en local; obligatorio en producción. Ver el manual de despliegue. |
| Conexión | `PG_POOL_MAX`, `PGSESION_UTC` | Opcionales. |
| Pruebas | `PGDATABASE_TEST` | Su nombre debe terminar en `_test`; las pruebas nunca usan `DATABASE_URL`. |
| Sesión | `JWT_SECRET` (obligatoria, 32+ caracteres), `JWT_EXPIRES_IN`, `BCRYPT_ROUNDS` | Sin `JWT_SECRET` válida la aplicación no arranca. |
| Negocio | `ZONA_HORARIA`, `FACTOR_REPOSICION` | America/El_Salvador y 3 por defecto. |
| Respaldos | `RESPALDO_DIR`, `PG_BIN` | Para `npm run db:respaldo`. |
| Herramientas | `SICAF_USUARIO`, `SICAF_PASSWORD`, `SQLITE_PATH`, `CHROME_PATH`, `DOCS_HTML` | Solo al usar `verificar:despliegue`, `db:migrar-sqlite` o `docs:pdf`. |

## Scripts

| Comando | Función | Estado |
| --- | --- | --- |
| `npm run dev` | Inicia el servidor con recarga automática. | Disponible |
| `npm start` | Inicia el servidor. | Disponible |
| `npm test` | Ejecuta Jest contra `PGDATABASE_TEST`. | Disponible |
| `npm run db:migrate` | Aplica las migraciones de `src/db/migrations`. | Disponible |
| `npm run db:seed` | Carga los datos de prueba (no sobrescribe). | Disponible |
| `npm run db:seed-sql` | Regenera `06_seed_data/seed-data.sql`, el mismo seed en SQL (contraseñas con hash bcrypt). | Disponible |
| `npm run db:reset` | Borra las tablas, migra y carga el seed. Se niega con `NODE_ENV=production`. Con una BD remota (Supabase) exige `npm run db:reset -- --confirmar` y antes hace un respaldo. | Disponible |
| `npm run db:respaldo` | Respaldo con `pg_dump` de la BD del `.env` en `RESPALDO_DIR` (por defecto `Documents\Respaldos-SICAF`); no modifica la base. | Disponible |
| `npm run db:migrar-sqlite` | Copia una vez los datos de `data/sicaf.db` a PostgreSQL. | Disponible |
| `npm run start:produccion` | Aplica migraciones e inicia el servidor (lo que hace el `Dockerfile`). | Disponible |
| `npm run verificar:despliegue -- <URL>` | TC-34, TC-35, TC-38 y TC-39 contra la URL desplegada (solo lecturas). | Disponible |
| `npm run docs:pdf` | Genera los PDF de `07_documentacion` y `04_defectos` desde `07_documentacion/fuentes/*.md` (usa Chrome o Edge). | Disponible |
| `npm run docs:excel` | Genera el registro de defectos en Excel desde la misma fuente que el PDF. | Disponible |
| `npm run reportes:ejemplo` | Regenera los reportes de `05_reportes_generados` con el caso del plan, siempre en la base de pruebas. | Disponible |

## Estructura

```text
sicaf-itca-fepade/
├── src/                    API
│   ├── server.js           Punto de entrada
│   ├── app.js              Aplicación Express: seguridad, rutas y errores
│   ├── routes/             Verbo, URL, permiso y validación de cada endpoint
│   ├── middlewares/        Sesión, rol, validación, límite de login y errores
│   ├── controllers/        HTTP → servicio
│   ├── services/           Reglas de negocio y transacciones
│   ├── models/             SQL parametrizado por tabla
│   ├── db/                 Conexión, transacciones, migraciones, seed y verificación del kardex
│   ├── config/             Permisos por rol, menú y sesión
│   └── utils/              Fechas, formato, errores, cálculo de producción y exportadores
├── public/                 Interfaz web (vistas, estilos, componentes, fuentes e imágenes)
├── tests/                  Pruebas automatizadas por módulo, regresión y despliegue
├── scripts/                Reset, respaldo, migración desde SQLite, verificación y PDF
├── legacy/sqlite/          Migraciones de la primera versión, solo como referencia
├── Dockerfile              Imagen de producción
├── 01_plan/                Plan del proyecto
├── 02_casos_prueba/        Matrices de casos y de trazabilidad (Excel)
├── 03_evidencias/          Evidencias semanales con capturas
├── 04_defectos/            Registro de defectos final (PDF y Excel)
├── 05_reportes_generados/  Reportes de ejemplo: kardex (PDF), producción (Excel) y requisición (CSV)
├── 06_seed_data/           Datos de prueba del plan en SQL (seed-data.sql)
├── 07_documentacion/       Manuales, acta UAT y lecciones aprendidas (PDF) y sus fuentes
└── SICAF-Notas/            Requerimientos, reglas, casos de prueba y bitácora (Obsidian)
```

## Plan de entrega

| Sprint | Fechas (2026) | Enfoque | Casos de prueba |
| --- | --- | --- | --- |
| 1 | 26-30 oct | Cimientos y seguridad | TC-01 a TC-08 |
| 2 | 2-6 nov | Inventario y producción | TC-09 a TC-18 |
| 3 | 9-13 nov | Mermas y reportes | TC-19 a TC-26 |
| 4 | 16-20 nov | Compras y dashboard | TC-27 a TC-33 |
| 5 | 23-27 nov | Despliegue, regresión y UAT | TC-34 a TC-40 |

Criterios de aprobación del MVP:

- 40 de 40 casos ejecutados, con una tasa de éxito de al menos 90 %.
- 0 defectos críticos abiertos y un máximo de 2 altos con plan de mitigación.
- 100 % de los módulos del MVP funcionando en producción.
- UAT aprobado con acta firmada por la encargada de la cafetería.
- Evidencias completas de las 5 semanas.

## Documentación

| Documento | Contenido |
| --- | --- |
| [Manual de usuario](07_documentacion/Manual_Usuario_SICAF.pdf) | Uso diario por rol, paso a paso |
| [Manual técnico](07_documentacion/Manual_Tecnico_SICAF.pdf) | Arquitectura, modelo de datos, seguridad, API, pruebas y mantenimiento |
| [Manual de despliegue](07_documentacion/Manual_Despliegue_SICAF.pdf) | Supabase, Northflank, variables, verificación, respaldo y vuelta atrás |
| [Acta de UAT](07_documentacion/Acta_UAT_SICAF.pdf) | Formato de aceptación de usuario (TC-40) |
| [Lecciones aprendidas](07_documentacion/Lecciones_Aprendidas_SICAF.pdf) | Qué funcionó, qué mejorar y recomendaciones |
| [Registro de defectos final](04_defectos/Registro_Defectos_Final_SICAF.pdf) ([Excel](04_defectos/Registro_Defectos_Final_SICAF.xlsx)) | Los 7 defectos, su causa, corrección y reprueba |
| [Datos de prueba](06_seed_data/seed-data.sql) | Usuarios, insumos, receta y proveedores del plan (§6.3), en SQL |
| [Reportes de ejemplo](05_reportes_generados/) | Kardex en PDF, producción en Excel y requisición en CSV, con el caso de 20 porciones de Arroz con pollo |
| [Requerimientos funcionales](SICAF-Notas/01_Requerimientos_y_Reglas/Requerimientos_Funcionales.md) | RF, RNF, criterios de aceptación y matriz de permisos |
| [Reglas de cálculo](SICAF-Notas/01_Requerimientos_y_Reglas/Reglas_de_Calculo.md) | Datos de prueba, fórmulas y resultados esperados |
| [Matriz de trazabilidad](SICAF-Notas/02_Casos_de_Prueba/Matriz_Trazabilidad.md) | Relación entre requerimientos y casos de prueba, con su estado |
| [Plan de semanas](SICAF-Notas/03_Bitacora_Desarrollo/Plan_Semanas.md) | Tareas, entregables, riesgos y definición de terminado |

Los PDF se editan en `07_documentacion/fuentes/` (Markdown) y se regeneran con `npm run docs:pdf`.

## Autor

Leonel Alexander Flores Zepeda: desarrollo y QA. ITCA FEPADE, Ingeniería en Desarrollo de Software.
