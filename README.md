# SICAF

Sistema Integral de Control Operativo y Administrativo de la Cafetería ITCA FEPADE, sede Santa Tecla. Proyecto académico para controlar inventario, producción, mermas, reportes y compras, con trazabilidad de cada movimiento de stock.

## Estado

Al 31 de octubre de 2026, el repositorio contiene la base del proyecto:

- Servidor Express con un único endpoint: `GET /api/health`.
- Dependencias de backend y pruebas instaladas.
- Requerimientos, reglas de cálculo, casos de prueba y plan de trabajo en `SICAF-Notas/`.

Los módulos, el esquema de base de datos, el seed y las pruebas automatizadas aún no están implementados. Las secciones "Alcance" y "Reglas de negocio" describen el diseño previsto para el MVP, no funcionalidad disponible.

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
| Base de datos | SQLite (`better-sqlite3`), aún sin uso | PostgreSQL (Supabase o Neon) en despliegue |
| Seguridad | `bcryptjs`, `jsonwebtoken`, `cookie-parser`, `helmet`, `express-rate-limit`, aún sin uso | |
| Validación | `zod`, aún sin uso | |
| Reportes | | `pdfkit`, `exceljs`, `csv-stringify` |
| Pruebas | Jest, Supertest | |
| Despliegue | | Northflank |

## Instalación

Requisitos: Node.js 22 o superior y Git.

```bash
git clone https://github.com/LeonelFlores0305/sicaf-itca-fepade.git
cd sicaf-itca-fepade
npm install
npm run dev
```

Para comprobar que el servidor responde, abre `http://localhost:3000/api/health`. La respuesta esperada es:

```json
{ "ok": true }
```

## Configuración

Las variables se definen en un archivo `.env` en la raíz, que Git ignora. El archivo es opcional mientras solo se use `PORT`.

| Variable | Estado | Descripción |
| --- | --- | --- |
| `PORT` | En uso | Puerto del servidor. Valor predeterminado: `3000`. |
| `DB_PATH` | Prevista | Ruta de la base de datos SQLite. |
| `JWT_SECRET` | Prevista | Clave de firma de los tokens. |
| `JWT_EXPIRES_IN` | Prevista | Duración de la sesión. |
| `BCRYPT_ROUNDS` | Prevista | Costo del hash de contraseñas. |

## Scripts

| Comando | Función | Estado |
| --- | --- | --- |
| `npm run dev` | Inicia el servidor con recarga automática. | Disponible |
| `npm start` | Inicia el servidor. | Disponible |
| `npm test` | Ejecuta Jest. | Termina con error: aún no hay pruebas. |
| `npm run db:migrate` | Aplica las migraciones. | No disponible: falta `src/db/migrate.js`. |
| `npm run db:seed` | Carga los datos de prueba. | No disponible: falta `src/db/seed.js`. |
| `npm run db:reset` | Reinicia la base de datos. | No disponible: falta `scripts/reset-db.js`. |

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
