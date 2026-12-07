# SICAF

Sistema Integral de Control Operativo y Administrativo de la Cafetería ITCA FEPADE, sede Santa Tecla. Proyecto académico para controlar inventario, producción, mermas, reportes y compras, con trazabilidad de cada movimiento de stock.

## Estado

Al 6 de diciembre de 2026, el MVP está completo y publicado; solo falta la aprobación final (UAT con la encargada, TC-40).

- **Aplicación:** https://p01--sicaf-itca--khv67vjys7xx.code.run
- **Demostración grabada:** [ver el video (28 min)](https://liveitcaedu-my.sharepoint.com/:v:/g/personal/leonel_flores21_itca_edu_sv/IQCAl6VBAnYgTL3vaE6VSOcmAQ4Yy4yjCLeuxX8hq5H_BoE?nav=eyJyZWZlcnJhbEluZm8iOnsicmVmZXJyYWxBcHAiOiJPbmVEcml2ZUZvckJ1c2luZXNzIiwicmVmZXJyYWxBcHBQbGF0Zm9ybSI6IldlYiIsInJlZmVycmFsTW9kZSI6InZpZXciLCJyZWZlcnJhbFZpZXciOiJNeUZpbGVzTGlua0NvcHkifX0&e=EogSjW)
- Los seis módulos del alcance funcionan en producción (Northflank + PostgreSQL en Supabase).
- 22 archivos de pruebas automatizadas, 845 pruebas aprobadas (`npm test`).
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

| Capa | Instalado | Previsto |
| --- | --- | --- |
| API | Node.js, Express | |
| Base de datos | PostgreSQL (`pg`), local en desarrollo | PostgreSQL (Supabase o Neon) en despliegue |
| Seguridad | `bcryptjs`, `jsonwebtoken`, `cookie-parser`, `helmet`, `express-rate-limit`, aún sin uso | |
| Validación | `zod`, aún sin uso | |
| Reportes | | `pdfkit`, `exceljs`, `csv-stringify` |
| Pruebas | Jest, Supertest | |
| Despliegue | | Northflank |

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

Para comprobar que el servidor responde, abre `http://localhost:3000/api/health`. La respuesta esperada es:

```json
{ "ok": true }
```

## Despliegue

Paso a paso (Neon o Supabase + Northflank, variables, carga de datos, verificación y respaldo): [`07_documentacion/Manual_Despliegue_SICAF.pdf`](07_documentacion/Manual_Despliegue_SICAF.pdf).

## Configuración

Las variables se definen en un archivo `.env` en la raíz, que Git ignora. `.env.example` trae la plantilla.

| Variable | Estado | Descripción |
| --- | --- | --- |
| `PORT` | En uso | Puerto del servidor. Valor predeterminado: `3000`. |
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | En uso | Conexión a PostgreSQL. Por defecto `localhost:5432`, usuario `postgres`. |
| `DATABASE_URL` | Opcional | Cadena de conexión completa; si existe, tiene prioridad sobre las `PG*` (despliegue). |
| `PGSSL`, `PGSSL_CA`, `PGSSL_REJECT_UNAUTHORIZED` | Producción | SSL. Apagado en `localhost`, obligatorio en Neon/Supabase. Neon: `?sslmode=require` en la URL. Supabase: `PGSSL=true` + `PGSSL_CA`. Ver el manual de despliegue. |
| `PGSESION_UTC` | Opcional | Fija la sesión de PostgreSQL en UTC. Por defecto sí en local y no con `DATABASE_URL` (poolers). La app funciona igual en ambos casos. |
| `TRUST_PROXY` | Producción | Proxies delante de la app. Por defecto `1` con `NODE_ENV=production`. |
| `PGDATABASE_TEST` | Pruebas | BD que usan las pruebas (por defecto `sicaf_test`). Se vacía en cada prueba: su nombre debe terminar en `_test`. |
| `JWT_SECRET` | Prevista | Clave de firma de los tokens. |
| `JWT_EXPIRES_IN` | Prevista | Duración de la sesión. |
| `BCRYPT_ROUNDS` | Prevista | Costo del hash de contraseñas. |

## Scripts

| Comando | Función | Estado |
| --- | --- | --- |
| `npm run dev` | Inicia el servidor con recarga automática. | Disponible |
| `npm start` | Inicia el servidor. | Disponible |
| `npm test` | Ejecuta Jest contra `PGDATABASE_TEST`. | Disponible |
| `npm run db:migrate` | Aplica las migraciones de `src/db/migrations`. | Disponible |
| `npm run db:seed` | Carga los datos de prueba (no sobrescribe). | Disponible |
| `npm run db:reset` | Borra las tablas, migra y carga el seed. Se niega con `NODE_ENV=production`. Con una BD remota (Supabase) exige `npm run db:reset -- --confirmar` y antes hace un respaldo. | Disponible |
| `npm run db:respaldo` | Respaldo con `pg_dump` de la BD del `.env` en `RESPALDO_DIR` (por defecto `Documents\Respaldos-SICAF`); no modifica la base. | Disponible |
| `npm run db:migrar-sqlite` | Copia una vez los datos de `data/sicaf.db` a PostgreSQL. | Disponible |
| `npm run start:produccion` | Aplica migraciones e inicia el servidor (lo que hace el `Dockerfile`). | Disponible |
| `npm run verificar:despliegue -- <URL>` | TC-34, TC-35, TC-38 y TC-39 contra la URL desplegada (solo lecturas). | Disponible |
| `npm run docs:pdf` | Genera los PDF de `07_documentacion` desde `07_documentacion/fuentes/*.md` (usa Chrome o Edge). | Disponible |

## Estructura

```text
sicaf-itca-fepade/
├── 01_plan/          Plan del proyecto en PDF
├── SICAF-Notas/      Vault de Obsidian con la documentación funcional
├── src/
│   └── server.js     Punto de entrada de la API
├── package.json
└── README.md
```

Estructura prevista para el código: `src/{routes,controllers,middlewares,services,db,utils}`, `tests/` y `scripts/`.

Carpetas previstas para los entregables: `02_casos_prueba/`, `03_evidencias/`, `04_defectos/`, `05_reportes_generados/`, `06_seed_data/` y `07_documentacion/`. Git no las incluye mientras estén vacías, por lo que no aparecen al clonar.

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
| [Requerimientos funcionales](SICAF-Notas/01_Requerimientos_y_Reglas/Requerimientos_Funcionales.md) | RF, RNF, criterios de aceptación y matriz de permisos |
| [Reglas de cálculo](SICAF-Notas/01_Requerimientos_y_Reglas/Reglas_de_Calculo.md) | Datos de prueba, fórmulas y resultados esperados |
| [Matriz de trazabilidad](SICAF-Notas/02_Casos_de_Prueba/Matriz_Trazabilidad.md) | Relación entre requerimientos y casos de prueba |
| [Plan de semanas](SICAF-Notas/03_Bitacora_Desarrollo/Plan_Semanas.md) | Tareas, entregables, riesgos y definición de terminado |
| [Registro de defectos](SICAF-Notas/04_Defectos_y_Bugs/Registro_Defectos.md) | Clasificación, estados y plantillas de defectos |

## Autor

Leonel Alexander Flores Zepeda: desarrollo y QA. ITCA FEPADE, Ingeniería en Desarrollo de Software.
