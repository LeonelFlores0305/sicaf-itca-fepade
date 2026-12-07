---
tipo: Registro de defectos
titulo: Registro de defectos final
bajada: Defectos detectados, su causa, la corrección y el cumplimiento de los umbrales de aprobación.
numero: 06
edicion: Diciembre 2026
aro: 3
aroPagina: izquierda
salida: 04_defectos
pie: Versión final · actualizada el 6 de diciembre de 2026 · Elaborado por Leonel Flores
portada:
  - 01 | Cero abiertos | Siete defectos, todos cerrados y reprobados.
  - 03 | Fichas | Qué falló, por qué y cómo se corrigió.
  - 04 | Criterios | Severidad, prioridad y estados.
---

# 1. Resumen

Durante la ejecución de los casos TC-01 a TC-33 (semanas 1 a 4) no se registraron fallos: todos los casos se aprobaron en su primera ejecución, según las evidencias semanales. Los defectos de este registro se detectaron en la preparación del despliegue (23/11/2026), en la revisión de la versión publicada (25/11/2026) y en la preparación de la demostración (06/12/2026). Todos están cerrados.

| Severidad | Abiertos | En progreso | Resueltos | Cerrados | Umbral de aprobación | Cumple |
|---|---|---|---|---|---|---|
| Crítica | 0 | 0 | 0 | 0 | 0 abiertos | Sí |
| Alta | 0 | 0 | 0 | 2 | 2 o menos abiertos | Sí |
| Media | 0 | 0 | 0 | 4 | — | — |
| Baja | 0 | 0 | 0 | 1 | — | — |
| **Total** | **0** | **0** | **0** | **7** | | |

# 2. Tabla de registro

| ID | Caso | Descripción | Severidad | Prioridad | Estado | Fecha |
|---|---|---|---|---|---|---|
| BUG-01 | TC-34 · RNF-05 | La opción «Salir» no se ve en el menú de teléfonos | Media | Alta | Cerrado | 25/11/2026 |
| BUG-02 | TC-34 | El sitio no tiene ícono en la pestaña del navegador | Baja | Baja | Cerrado | 25/11/2026 |
| BUG-03 | TC-02 · TC-35 | El límite de intentos de login contaría a todos los usuarios como uno solo detrás del proxy | Alta | Alta | Cerrado | 23/11/2026 |
| BUG-04 | TC-24 · TC-25 | Los rangos de fecha dependían de la zona horaria de la sesión de base de datos | Media | Alta | Cerrado | 23/11/2026 |
| BUG-05 | TC-35 | La conexión SSL a Supabase falla por su certificado propio | Media | Media | Cerrado | 23/11/2026 |
| BUG-06 | TC-11 · TC-19 · TC-15 | El Kardex no dejaba ver las mermas y producciones recién registradas | Media | Alta | Cerrado | 06/12/2026 |
| BUG-07 | TC-37 | Con el .env apuntando a producción, las pruebas automatizadas se conectaban a Supabase | Alta | Alta | Cerrado | 06/12/2026 |

# 3. Fichas de defectos

## BUG-01. La opción «Salir» no se ve en el menú de teléfonos

| Campo | Detalle |
|---|---|
| Caso asociado | TC-34 · RNF-05 |
| Severidad / Prioridad | Media / Alta |
| Estado | Cerrado (25/11/2026) |
| Descripción | En pantallas de 1000 px o menos, al abrir el menú, el botón flotante de ayuda «?» queda exactamente encima del botón «Salir», que no se puede ver ni pulsar. |
| Pasos para reproducir | 1. Entrar desde un teléfono (o ventana de 390 px de ancho).<br>2. Pulsar «Menú».<br>3. Buscar «Salir» al pie del menú. |
| Resultado esperado | «Salir» visible y pulsable. |
| Resultado obtenido | «Salir» oculto bajo el botón «?». |
| Causa raíz | El pie de la cuenta ocupaba todo el ancho y el botón de ayuda es fijo en la esquina inferior derecha. |
| Corrección | Se reserva el espacio del botón de ayuda a la derecha de la cuenta en móvil. Commit 3cef706. |
| Reprueba | Verificado en 390×844, 360×640 y 740×360: «Salir» visible. |

## BUG-02. El sitio no tiene ícono en la pestaña del navegador

| Campo | Detalle |
|---|---|
| Caso asociado | TC-34 |
| Severidad / Prioridad | Baja / Baja |
| Estado | Cerrado (25/11/2026) |
| Descripción | La pestaña muestra el ícono genérico del navegador porque el favicon estaba vacío. |
| Pasos para reproducir | 1. Abrir el sistema en cualquier navegador.<br>2. Observar la pestaña. |
| Resultado esperado | Ícono institucional. |
| Resultado obtenido | Ícono genérico. |
| Causa raíz | El index.html declaraba un ícono vacío (`data:,`). |
| Corrección | Íconos de 32 px, 192 px y para iPhone con el símbolo de ITCA FEPADE. Commit 3cef706. |
| Reprueba | El ícono aparece en la pestaña tras el despliegue. |

## BUG-03. El límite de intentos de login contaría a todos los usuarios como uno solo detrás del proxy

| Campo | Detalle |
|---|---|
| Caso asociado | TC-02 · TC-35 |
| Severidad / Prioridad | Alta / Alta |
| Estado | Cerrado (23/11/2026) |
| Descripción | En producción, sin trust proxy, el servidor ve la IP del proxy de Northflank en lugar de la del cliente: cinco intentos fallidos de cualquier persona bloquearían el login de todas. |
| Pasos para reproducir | 1. Desplegar detrás de un proxy sin trust proxy.<br>2. Fallar el login 5 veces desde un equipo.<br>3. Intentar entrar desde otro equipo. |
| Resultado esperado | Solo se bloquea el cliente que falló. |
| Resultado obtenido | Bloqueo general (429). |
| Causa raíz | Express no confiaba en la cabecera X-Forwarded-For del proxy. |
| Corrección | Variable `TRUST_PROXY` (1 por defecto en producción). Commit b765fa3. |
| Reprueba | Pruebas de despliegue y TC-35 en producción aprobados. |

## BUG-04. Los rangos de fecha dependían de la zona horaria de la sesión de base de datos

| Campo | Detalle |
|---|---|
| Caso asociado | TC-24 · TC-25 |
| Severidad / Prioridad | Media / Alta |
| Estado | Cerrado (23/11/2026) |
| Descripción | Con los poolers de Neon y Supabase no se puede fijar la zona horaria de la sesión; los filtros desde–hasta podían correrse 6 horas. |
| Pasos para reproducir | 1. Conectar por pooler.<br>2. Consultar mermas o producción por rango de fechas.<br>3. Comparar con registros cercanos a medianoche. |
| Resultado esperado | Rango exacto en hora de El Salvador. |
| Resultado obtenido | Registros fuera de rango posibles. |
| Causa raíz | Los límites del rango se enviaban sin zona horaria explícita. |
| Corrección | Límites con +00 calculados en la zona de la cafetería; la sesión ya no necesita UTC. Commit b765fa3. |
| Reprueba | Pruebas de reportes y mermas aprobadas. |

## BUG-05. La conexión SSL a Supabase falla por su certificado propio

| Campo | Detalle |
|---|---|
| Caso asociado | TC-35 |
| Severidad / Prioridad | Media / Media |
| Estado | Cerrado (23/11/2026) |
| Descripción | Con `sslmode=require`, el driver verifica el certificado; Supabase usa su propia autoridad y la conexión se rechaza con «self-signed certificate in certificate chain». |
| Pasos para reproducir | 1. Configurar `DATABASE_URL` de Supabase con `sslmode=require`.<br>2. Arrancar el servidor. |
| Resultado esperado | Conexión cifrada y verificada. |
| Resultado obtenido | Error de certificado; el servidor no conecta. |
| Causa raíz | No había forma de indicar el certificado raíz del proveedor. |
| Corrección | Variables `PGSSL` y `PGSSL_CA`; la configuración manda sobre los parámetros de la URL. Commit b765fa3. |
| Reprueba | Documentado en el Manual de despliegue. Producción usa Supabase con `PGSSL=true` sin incidencias. |

## BUG-06. El Kardex no dejaba ver las mermas y producciones recién registradas

| Campo | Detalle |
|---|---|
| Caso asociado | TC-11 · TC-15 · TC-19 |
| Severidad / Prioridad | Media / Alta |
| Estado | Cerrado (06/12/2026) |
| Descripción | Después de que el Administrador registraba una merma o una producción, al abrir el Kardex no aparecía el movimiento. Los datos sí se guardaban (cada merma y producción tiene su movimiento de kardex), pero la pantalla mostraba un solo insumo y al abrirla elegía el que estaba en alerta, no el afectado. |
| Pasos para reproducir | 1. Entrar como `admin` con un insumo en alerta (p. ej. Pollo).<br>2. Registrar una merma de Tomate.<br>3. Abrir Kardex. |
| Resultado esperado | Ver la merma de Tomate. |
| Resultado obtenido | Se mostraba el kardex de Pollo; la merma no estaba a la vista. |
| Causa raíz | Faltaba una vista de todos los movimientos y la pantalla no recordaba el insumo afectado. |
| Corrección | Historial de movimientos de todos los insumos al pie del Kardex, con filtros por período, tipo, insumo, usuario y texto (`GET /api/inventario/movimientos`); tras una merma o producción, el Kardex abre el insumo afectado. Commits 5059bb6 y a16abfd. |
| Reprueba | 16 pruebas nuevas en `tests/inventario/historial.test.js`; verificado en el navegador y en la demostración grabada. |

## BUG-07. Con el .env apuntando a producción, las pruebas automatizadas se conectaban a Supabase

| Campo | Detalle |
|---|---|
| Caso asociado | TC-37 (regresión automatizada) |
| Severidad / Prioridad | Alta / Alta |
| Estado | Cerrado (06/12/2026) |
| Descripción | Al configurar `DATABASE_URL` de Supabase en el `.env` de desarrollo, `npm test` se conectó a producción en lugar de la base `sicaf_test`. |
| Pasos para reproducir | 1. Definir `DATABASE_URL` de producción en el `.env`.<br>2. Ejecutar `npm test`. |
| Resultado esperado | Las pruebas usan siempre la base local `sicaf_test`. |
| Resultado obtenido | Las pruebas abrían conexión con Supabase. La protección del nombre `_test` impidió vaciar tablas; la comparación tabla por tabla contra el respaldo previo confirmó que producción no cambió. |
| Causa raíz | El ayudante de pruebas borraba `DATABASE_URL`, pero `connection.js` vuelve a leer el `.env` y la recuperaba. |
| Corrección | Las variables `DATABASE_URL` y `PGSSL*` se dejan vacías en lugar de borrarse; además, `db:reset` exige `--confirmar` y respalda antes de borrar una base remota. Commits 6bee8f0 y 6bcf42f. |
| Reprueba | 845 pruebas aprobadas contra `sicaf_test` con el `.env` apuntando a Supabase. |

# 4. Criterios de clasificación

## 4.1 Severidad

| Nivel | Definición | Ejemplo en SICAF |
|---|---|---|
| Crítica | Pérdida o corrupción de datos, caída del sistema o brecha de seguridad, sin alternativa. | Inventario negativo, descuento parcial, contraseña en texto plano. |
| Alta | Una función principal no opera bien; la alternativa es difícil. | El PDF no se genera; un rol entra a un módulo no permitido. |
| Media | Falla una función secundaria o hay comportamiento incorrecto con alternativa. | El filtro de fechas excluye el último día. |
| Baja | Cosmético o de redacción. | Texto mal alineado, error de tipeo. |

## 4.2 Prioridad y estados

- **Prioridad** alta: corregir antes de cerrar el sprint. Media: antes del siguiente sprint. Baja: si el tiempo lo permite.
- **Estados:** Abierto → En progreso → Resuelto (corregido, pendiente de reprueba) → Cerrado (reprobado con éxito y regresión aprobada).

> **Actualización (06/12/2026):** las pruebas en producción de TC-34 a TC-39 en Chrome, Firefox y Edge (26/11/2026) se ejecutaron sin defectos nuevos; BUG-06 y BUG-07 surgieron al preparar la demostración y quedaron cerrados el mismo día. Si la UAT (TC-40) detecta alguno, agréguelo a partir de BUG-08 con la misma ficha y actualice el resumen.
