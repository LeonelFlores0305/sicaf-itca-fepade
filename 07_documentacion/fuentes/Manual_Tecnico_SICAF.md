---
tipo: Manual técnico
titulo: Manual técnico
bajada: Arquitectura, datos, seguridad y mantenimiento del sistema, para quien lo mantenga después.
numero: 02
edicion: Diciembre 2026
aro: 2
aroPagina: derecha
pie: Versión 1.1 · 6 de diciembre de 2026 · Elaborado por Leonel Flores
portada:
  - 03 | Arquitectura por capas | Cada petición recorre siempre el mismo camino.
  - 05 | El inventario no se rompe | Transacciones, kardex y restricciones en la base.
  - 12 | Mantenimiento | Agregar módulos, respaldos y tareas periódicas.
---

# 1. Propósito y alcance

Este manual describe cómo está construido SICAF (Sistema Integral de Control Operativo y Administrativo de la Cafetería ITCA FEPADE, sede Santa Tecla) para que otra persona desarrolladora pueda instalarlo, entenderlo, mantenerlo y ampliarlo sin depender de quien lo construyó.

Cubre la arquitectura, la estructura del código, el modelo de datos, las reglas de negocio implementadas, la seguridad, la API, las pruebas y las tareas de mantenimiento. El procedimiento de publicación en internet está en el Manual de despliegue, y el uso diario del sistema, en el Manual de usuario.

# 2. Resumen de la solución

SICAF es una aplicación web de una sola página servida por el mismo servidor que expone la API. Controla insumos, inventario con kardex, recetas, producción con descuento automático, mermas, reportes, requisiciones de compra y un panel de indicadores.

| Capa | Tecnología | Notas |
|---|---|---|
| Servidor | Node.js 22+ (CommonJS), Express 5 | Los errores de funciones async llegan solos al manejador de errores. |
| Base de datos | PostgreSQL (driver pg 8) | Supabase en producción; local para desarrollo sin conexión y para las pruebas. |
| Autenticación | jsonwebtoken 9, bcryptjs 3 | Token JWT en cookie HttpOnly; contraseñas con hash bcrypt. |
| Validación | zod 4 | Esquemas en `src/utils/esquemas.js` y en cada ruta. |
| Seguridad HTTP | helmet, express-rate-limit 8, cookie-parser | CSP estricta, HSTS en producción, límite de intentos de login. |
| Reportes | pdfkit, exceljs, CSV propio | Exportación por streaming a PDF, Excel y CSV. |
| Interfaz | HTML, CSS y JavaScript sin framework | Carpeta `public/`; rutas con `#/modulo`. |
| Pruebas | Jest 30, Supertest | Contra una base de datos de prueba local y separada. |
| Despliegue | Docker en Northflank | Migraciones automáticas al arrancar el contenedor. |

# 3. Arquitectura

## 3.1 Capas del servidor

Cada petición atraviesa siempre las mismas capas, de afuera hacia adentro. Ninguna capa se salta a otra: un controlador nunca escribe SQL y un modelo nunca decide permisos.

| Capa | Carpeta | Responsabilidad |
|---|---|---|
| Rutas | `src/routes/` | Declaran el verbo, la URL, el permiso requerido y el esquema de validación. |
| Middlewares | `src/middlewares/` | authenticate (sesión), authorize (rol), validate (Zod), limiteLogin y errorHandler. |
| Controladores | `src/controllers/` | Traducen HTTP a llamadas de servicio y dan forma a la respuesta. |
| Servicios | `src/services/` | Reglas de negocio y transacciones (inventario, producción, mermas, compras, reportes). |
| Modelos | `src/models/` | Consultas SQL parametrizadas ($1, $2…) sobre una tabla o agregado. |
| Datos | `src/db/` | Pool de conexiones, transacciones, migraciones, seed y verificación del kardex. |
| Utilidades | `src/utils/` | Fechas, formato, errores, cálculo de producción y exportadores. |

## 3.2 Flujo de una petición

1. helmet añade las cabeceras de seguridad; `express.json` limita el cuerpo a 10 KB.
2. Las rutas `/api/*` responden con `Cache-Control: no-store` para no guardar datos en caché.
3. `/api/auth` es pública (login, logout y perfil). El resto de `/api` exige sesión con authenticate.
4. Cada ruta aplica `authorize(...roles)` con la matriz de `src/config/permisos.js` y valida la entrada con Zod.
5. El controlador llama al servicio; si hay cambios de stock, el servicio abre una transacción.
6. Cualquier error termina en errorHandler, que responde un JSON uniforme sin detalles internos.

## 3.3 Estructura del repositorio

| Ruta | Contenido |
|---|---|
| `src/` | Código del servidor (ver 3.1). Punto de entrada: `src/server.js`; aplicación: `src/app.js`. |
| `public/` | Interfaz: index.html, app.js, estilos.css, tema.js, componentes, fuentes e imágenes. |
| `src/db/migrations/` | Esquema SQL versionado (`001_esquema_inicial.sql`). |
| `scripts/` | reset-db.js, respaldo-db.js, migrate-sqlite-to-pg.js, verificar-despliegue.js y los generadores de documentos, datos de prueba y reportes de ejemplo. |
| `tests/` | Pruebas por módulo, regresión, flujo completo (Sprint 5) y despliegue. |
| `legacy/sqlite/` | Migraciones de la primera versión en SQLite, solo como referencia. |
| `Dockerfile` | Imagen de producción: dependencias de producción y migración al arrancar. |
| `03_evidencias/` a `07_documentacion/` | Entregables académicos del plan de pruebas: evidencias, defectos (PDF y Excel), reportes de ejemplo, datos de prueba en SQL y manuales. Los manuales se escriben en `07_documentacion/fuentes/` y se publican en PDF. |

# 4. Modelo de datos

El esquema completo está en `src/db/migrations/001_esquema_inicial.sql`. Las restricciones CHECK de la base de datos son la última defensa de las reglas de negocio: aunque un error de código intentara dejar stock negativo, PostgreSQL rechazaría la operación.

| Tabla | Propósito | Restricciones clave |
|---|---|---|
| usuarios | Cuentas y rol de acceso. | Rol en ADMINISTRADOR, BODEGUERO, COCINERO o CAJERO. |
| productos | Insumos: unidad, familia, stock actual, mínimo e inicial. | stock_actual >= 0; nombre único sin distinguir mayúsculas. |
| movimientos_inventario | Kardex: cada variación de stock. | Tipo ENTRADA, SALIDA, PRODUCCION, MERMA o AJUSTE; cantidad > 0; saldo_resultante >= 0. |
| recetas | Platos que produce la cocina. | Nombre único. |
| receta_ingredientes | Insumos y cantidad por porción de cada receta. | cantidad_por_porcion > 0. |
| producciones | Cada producción registrada. | porciones > 0. |
| produccion_detalle | Consumo teórico y real por insumo. | Ambas cantidades >= 0. |
| mermas | Pérdidas de insumo. | Tipo TECNICA o FACTOR_HUMANO; motivo obligatorio. |
| proveedores | Proveedores de compras. | Nombre único. |
| requisiciones | Órdenes de compra con correlativo. | Correlativo único; tipo FAMILIA exige familia. |
| requisicion_detalle | Líneas de la requisición. | cantidad_sugerida > 0. |

Índices: por insumo y fecha en movimientos, por fecha en producciones, mermas y requisiciones, y por familia en productos. Las fechas se guardan como TIMESTAMPTZ y los rangos se calculan en la zona horaria de la cafetería (America/El_Salvador).

# 5. Reglas de negocio implementadas

## 5.1 Integridad del inventario

- **Nunca negativo.** Se valida en el servicio antes de escribir y, además, con CHECK en la base de datos.
- **Todo en una transacción.** Cada operación de stock usa `enTransaccion` (`src/db/transaccion.js`): un solo cliente por operación mediante AsyncLocalStorage, con SAVEPOINT para transacciones anidadas.
- **Kardex obligatorio.** Ningún cambio de stock ocurre sin su fila en movimientos_inventario, que guarda el saldo resultante.
- **Concurrencia.** Los insumos se bloquean con `SELECT … FOR UPDATE`; el correlativo de requisiciones usa un *advisory lock*; una clave duplicada (código 23505) se responde como 409.
- **Verificación.** `src/db/verificacionKardex.js` comprueba que el stock de cada insumo coincide con la suma de su kardex.

## 5.2 Producción (todo o nada)

`produccionService.registrar` calcula el consumo de cada ingrediente, valida que todos alcancen y solo entonces escribe. Si falta uno, responde con la lista completa de faltantes y no descuenta ninguno.

| Concepto | Cálculo |
|---|---|
| Consumo teórico | cantidad_por_porcion × porciones |
| Consumo real | Si se informa, es el que se descuenta; se guarda la diferencia con el teórico. |
| Consumo real 0 | Queda en el detalle, pero no genera movimiento de kardex. |
| Redondeo | Todas las cantidades a 4 decimales. |
| Alerta de stock | stock_actual <= stock_minimo |

## 5.3 Compras

La cantidad sugerida de cada insumo es max(0, stock_minimo × factor − stock_actual), con factor tomado de la variable `FACTOR_REPOSICION` (3 por defecto). La requisición puede ser por familia o específica y recibe un número de orden correlativo.

# 6. Seguridad

| Control | Implementación |
|---|---|
| Contraseñas | Hash con bcryptjs (`BCRYPT_ROUNDS`, 10 por defecto). Nunca se guardan ni se devuelven en texto plano. |
| Sesión | JWT firmado con `JWT_SECRET` (mínimo 32 caracteres; sin él la aplicación no arranca), en cookie HttpOnly, SameSite y Secure en producción. Duración: `JWT_EXPIRES_IN` (30 min). |
| Autorización | Matriz única en `src/config/permisos.js`, usada por la API y por el menú. El servidor es quien decide: ocultar un botón no es la protección. |
| Fuerza bruta | 5 intentos fallidos por usuario y cliente en 15 minutos; después responde 429. |
| Proxy | `TRUST_PROXY` (1 en producción) para que el límite cuente por cliente real y no por la IP del proxy de Northflank. |
| Cabeceras | helmet: CSP que solo permite recursos del propio servidor, HSTS, nosniff, etc. |
| Inyección SQL | Solo consultas parametrizadas ($1, $2…). |
| Entrada | Todo cuerpo, parámetro y consulta se valida con Zod antes de llegar al controlador. |
| Datos de producción | `db:reset` se niega contra una base remota sin `--confirmar` y respalda antes de borrar; las pruebas no pueden usar `DATABASE_URL`. |

## 6.1 Matriz de permisos (RF-02)

| Módulo | Administrador | Bodeguero | Cocinero | Cajero |
|---|---|---|---|---|
| Panel | Completo | Completo | Parcial | Parcial |
| Insumos | Lee y escribe | Lee y escribe | Lee | Lee |
| Kardex (inventario) | Lee y escribe | Lee y escribe | Lee | — |
| Recetas | Lee y escribe | Lee | Lee y escribe | — |
| Producción | Lee y escribe | Lee | Lee y escribe | — |
| Mermas | Lee y escribe | Lee y escribe | Lee y escribe | — |
| Reportes | Lee | Lee | — | — |
| Compras | Lee y escribe | — | — | — |
| Usuarios | Lee | — | — | — |

En el panel, la producción del día la ven todos; el stock crítico y las tendencias, Administrador, Bodeguero y Cocinero; las mermas del período, Administrador y Bodeguero. El servidor no envía las secciones que el rol no puede ver.

# 7. API

Todas las rutas responden JSON y viven bajo `/api`. Salvo `/api/auth/*` y `/api/health*`, exigen sesión.

| Método y ruta | Uso |
|---|---|
| GET /api/health · GET /api/health/bd | Estado de la API y de la base de datos (200 o 503). |
| POST /api/auth/login · POST /api/auth/logout · GET /api/auth/me | Inicio y cierre de sesión; perfil y menú del usuario. |
| GET /api/dashboard | Indicadores del panel según el rol. |
| GET, POST /api/productos · GET, PUT, DELETE /api/productos/:id | Catálogo de insumos. |
| GET /api/inventario · GET /api/inventario/alertas | Existencias e insumos en alerta. |
| POST /api/inventario/entradas · POST /api/inventario/salidas | Movimientos manuales de stock. |
| GET /api/inventario/kardex/:id | Kardex de un insumo. |
| GET /api/inventario/movimientos | Historial general de todos los insumos, lo más reciente primero (300 como máximo, con el total). Filtros: desde, hasta (por defecto los últimos 7 días), tipo, producto_id, usuario y buscar (insumo, familia, usuario u observación). |
| GET, POST /api/recetas · GET, PUT, DELETE /api/recetas/:id | Recetas e ingredientes. |
| GET, POST /api/produccion · GET /api/produccion/:id | Producciones del día y registro. |
| GET, POST /api/mermas | Historial por rango y registro de mermas. |
| GET /api/reportes/:tipo | Tipos: inventario, kardex, produccion, mermas. Parámetros desde, hasta, formato (json, pdf, xlsx) y producto_id para el kardex. |
| GET, POST /api/compras/proveedores · GET /api/compras/familias | Proveedores y familias con insumos por comprar. |
| GET, POST /api/compras/requisiciones · GET /api/compras/requisiciones/:id | Requisiciones emitidas. |
| GET /api/compras/requisiciones/:id/exportar | Requisición en CSV o Excel. |
| GET /api/usuarios | Cuentas activas por rol. |

## 7.1 Formato de errores

| Código | Significado |
|---|---|
| 400 | Datos inválidos: la respuesta indica el campo y el motivo. |
| 401 | Sin sesión o sesión vencida. |
| 403 | El rol no tiene permiso para esa acción. |
| 404 | El recurso no existe. |
| 409 | Conflicto: nombre duplicado o stock insuficiente (con la lista de faltantes). |
| 429 | Demasiados intentos de inicio de sesión. |
| 500 | Error interno; el detalle solo queda en el registro del servidor. |

# 8. Interfaz web

- `public/index.html` contiene todas las vistas; `public/app.js` las muestra según la ruta `#/modulo` y el menú que devuelve `/api/auth/me`.
- Componentes propios en `public/componentes/`: avisos, calendario, selector desplegable, categorías, gráficos y modo ayuda.
- `public/tema.js` aplica el tema claro u oscuro antes del primer pintado. Fuente IBM Plex Sans servida localmente.
- Diseño adaptable: por debajo de 1000 px aparece la barra superior con el botón Menú; por debajo de 640 px las tablas se muestran como fichas.
- Modo ayuda con Ctrl + Q o el botón ?: describe cada control con su atributo `data-help`.

# 9. Instalación para desarrollo

Requisitos: Node.js 22 o superior, Git y PostgreSQL (incluye `pg_dump` y `pg_restore`, que usa el respaldo).

1. Crear dos bases de datos vacías: `sicaf` (aplicación) y `sicaf_test` (pruebas; su nombre debe terminar en `_test`).
2. Copiar `.env.example` a `.env` y completar `PGPASSWORD` y `JWT_SECRET`.
3. Instalar dependencias, crear tablas y cargar datos de demostración:

```
git clone https://github.com/LeonelFlores0305/sicaf-itca-fepade.git
cd sicaf-itca-fepade
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

La aplicación queda en http://localhost:3000. Usuarios de demostración: admin, bodega, cocina y caja (contraseñas en `src/db/seed.js`; cámbielas en producción).

> **Importante:** sin `DATABASE_URL` todo trabaja con la base local. Si el `.env` define `DATABASE_URL` (como hoy, apuntando a Supabase), la aplicación, las migraciones, el seed, el reset y el respaldo usan esa base. Las pruebas no: siempre usan `PGDATABASE_TEST`.

## 9.1 Variables de entorno

El archivo `.env.example` es la referencia completa: explica cada variable con su valor por defecto, sus límites y ejemplos para Supabase y Neon.

| Variable | Uso | Valor por defecto |
|---|---|---|
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | Conexión local a PostgreSQL; también la usan las pruebas. | — |
| `DATABASE_URL` | Conexión completa (Supabase). Tiene prioridad sobre las PG*. | — |
| `PGDATABASE_TEST` | Base de datos de pruebas. | sicaf_test |
| `PGSSL`, `PGSSL_CA`, `PGSSL_REJECT_UNAUTHORIZED` | SSL hacia la base de datos administrada. | Desactivado |
| `PG_POOL_MAX` | Conexiones simultáneas del pool. | 10 |
| `PGSESION_UTC` | Fija la sesión de PostgreSQL en UTC. | Sí en local, no con `DATABASE_URL` |
| `RESPALDO_DIR` | Carpeta de los respaldos de `db:respaldo`. | Documents\Respaldos-SICAF |
| `PG_BIN` | Carpeta de `pg_dump`, si no está en la ruta habitual. | Se busca sola |
| `SICAF_USUARIO`, `SICAF_PASSWORD` | Administrador para `verificar:despliegue`. | — |
| `SQLITE_PATH` | Origen de `db:migrar-sqlite`. | ./data/sicaf.db |
| `CHROME_PATH` | Navegador para generar los PDF de la documentación. | Chrome o Edge |
| `DOCS_HTML` | Guarda también el HTML intermedio de cada PDF. | Desactivado |
| `JWT_SECRET` | Firma de las sesiones (mínimo 32 caracteres). | Obligatoria |
| `JWT_EXPIRES_IN` | Duración de la sesión. | 30m |
| `BCRYPT_ROUNDS` | Costo del hash de contraseñas. | 10 |
| `ZONA_HORARIA` | Zona para días y rangos. | America/El_Salvador |
| `FACTOR_REPOSICION` | Multiplicador de compras. | 3 |
| `TRUST_PROXY` | Saltos de proxy de confianza (número o `false`; nunca `true`). | 1 en producción |
| `PORT`, `NODE_ENV` | Puerto y entorno. | 3000, development |

# 10. Scripts disponibles

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor con recarga automática (nodemon). |
| `npm start` | Servidor sin recarga. |
| `npm test` | Toda la batería de pruebas, en serie. |
| `npm run test:regresion` | Solo la regresión de casos clave (TC-01, TC-15, TC-22, TC-30). |
| `npm run db:migrate` | Aplica las migraciones pendientes. |
| `npm run db:seed` | Carga usuarios, insumos, recetas y proveedores de demostración (solo agrega lo que falta). |
| `npm run db:seed-sql` | Regenera `06_seed_data/seed-data.sql`: el mismo seed en SQL, para cargarlo con `psql -f`. |
| `npm run db:reset` | Borra las tablas, migra y carga el seed. Se niega con `NODE_ENV=production`; con una base remota exige `-- --confirmar` y respalda antes. |
| `npm run db:respaldo` | Respaldo con `pg_dump` en `RESPALDO_DIR`; no modifica la base. |
| `npm run db:migrar-sqlite` | Copia única de datos desde la versión SQLite (`--simular` para probar). |
| `npm run start:produccion` | Migra y arranca (lo usa el contenedor). |
| `npm run verificar:despliegue -- <URL>` | Comprueba un despliegue (TC-34, 35, 38 y 39); solo lecturas. |
| `npm run docs:pdf` | Genera los PDF de `07_documentacion` y `04_defectos` desde sus fuentes en Markdown. |
| `npm run docs:excel` | Genera el registro de defectos en Excel desde la misma fuente. |
| `npm run reportes:ejemplo` | Regenera los reportes de `05_reportes_generados` con el caso del plan, en la base de pruebas. |

# 11. Pruebas automatizadas

Las pruebas usan Jest y Supertest contra `PGDATABASE_TEST`, en la base local. Cada archivo reinicia la base de datos de prueba, por lo que se ejecutan en serie (`--runInBand`). El ayudante `tests/helpers/bdPrueba.js` deja vacías `DATABASE_URL` y las variables `PGSSL*` antes de conectar, y vacía tablas solo si el nombre de la base termina en `_test`: aunque el `.env` apunte a Supabase, las pruebas no pueden tocar producción.

| Carpeta | Qué cubre |
|---|---|
| tests/auth | Login, logout, sesión, límite de intentos (TC-01 a TC-03). |
| tests/permisos | Matriz de roles y menú (TC-04, TC-05, TC-33). |
| tests/productos, tests/inventario | CRUD de insumos, entradas, salidas, kardex, alertas e historial general con filtros. |
| tests/recetas, tests/produccion | Recetas, cálculo y producción todo o nada (TC-15 a TC-17). |
| tests/mermas, tests/reportes | Mermas, filtros por fecha, PDF y Excel, rango vacío. |
| tests/compras, tests/dashboard | Requisiciones, correlativo, exportación y panel. |
| tests/db | Esquema, reinicio y migración desde SQLite, incluida concurrencia. |
| tests/regresion, tests/sprint5 | Regresión (TC-37) y flujo completo (TC-36). |
| tests/despliegue, tests/tema | Preparación para producción, contraste y categorías de la interfaz. |

Estado al 7 de diciembre de 2026: 23 archivos de prueba y 849 pruebas, todas aprobadas (`npm test`, 95 s aproximadamente). `tests/db/seedSql.test.js` comprueba que `06_seed_data/seed-data.sql` deja la base igual que `npm run db:seed`.

# 12. Mantenimiento

## 12.1 Agregar un módulo

1. Crear la migración `00X_descripcion.sql` en `src/db/migrations/` (nunca editar una ya aplicada).
2. Agregar modelo, servicio, controlador y rutas siguiendo las capas de la sección 3.
3. Registrar los permisos en `src/config/permisos.js` y la opción en `src/config/menu.js`.
4. Crear la vista en `public/index.html` y su lógica en `public/app.js`.
5. Escribir pruebas en `tests/<modulo>/` y ejecutar `npm test` antes de subir.

## 12.2 Tareas periódicas

- **Respaldo** de producción con `npm run db:respaldo` antes de cambios importantes y de cada migración nueva (ver Manual de despliegue, sección 8).
- **Dependencias:** revisar `npm audit` y actualizar versiones menores cada trimestre, con las pruebas en verde. Al 7 de diciembre de 2026 no hay vulnerabilidades altas ni críticas; quedan 7 moderadas dentro de `exceljs` (`glob` y `uuid`) que no afectan a SICAF —no usa patrones con llaves ni búferes en `uuid`— y cuya única corrección propuesta es bajar `exceljs` a la 3.4.0, lo que rompería los reportes.
- **Contraseñas:** cambiar las de demostración y rotar `JWT_SECRET` si se sospecha exposición (invalida todas las sesiones).
- **Integridad:** si hay dudas sobre el stock, ejecutar la verificación del kardex contra la base de datos.
- **Documentación:** editar las fuentes de `07_documentacion/fuentes/` y regenerar los PDF con `npm run docs:pdf`.

> **Regla de oro:** toda operación nueva que cambie stock debe ir dentro de `enTransaccion` y registrar su movimiento de kardex. Es la regla que protege la consistencia del inventario.
