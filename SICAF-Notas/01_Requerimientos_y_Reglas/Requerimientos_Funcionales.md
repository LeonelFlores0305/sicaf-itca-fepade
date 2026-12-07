
Requerimientos Funcionales — SICAF

> Sistema Integral de Control Operativo y Administrativo de la Cafetería ITCA FEPADE Santa Tecla. Stack backend: **Node.js + Express + PostgreSQL** (local en desarrollo, Supabase en producción). La primera versión usó SQLite y se migró en el Sprint 5.

Relacionado: [[Reglas_de_Calculo]] · [[Matriz_Trazabilidad]] · [[Plan_Semanas]] · [[Registro_Defectos]]

## Índice de módulos

|#|Módulo|RF|Sprint|
|---|---|---|---|
|1|Seguridad y Autenticación|RF-01, RF-02|1|
|2|Gestión de Inventario y Kardex|RF-03, RF-04, RF-05|1–2|
|3|Recetas y Producción|RF-06, RF-07, RF-08|2|
|4|Mermas y Desperdicios|RF-09, RF-10|3|
|5|Reportes|RF-11, RF-12|3|
|6|Compras y Dashboard|RF-13, RF-14|4|

---

## Módulo 1: Seguridad y Autenticación

### RF-01 — Login con usuario y contraseña y asignación de rol

|Campo|Detalle|
|---|---|
|**Descripción**|El sistema debe permitir iniciar sesión con usuario y contraseña, y asignar al usuario autenticado uno de los roles: **Administrador, Bodeguero, Cocinero, Cajero**.|
|**Actor**|Todos los usuarios|
|**Prioridad**|Alta (bloqueante para el resto de módulos)|
|**Sprint**|1|

**Criterios de aceptación**

- Credenciales válidas → acceso concedido y sesión creada con el rol correspondiente.
- Credenciales inválidas → mensaje de error genérico (no revelar si falló usuario o contraseña).
- Las contraseñas se almacenan con **hash (bcrypt o equivalente)**; nunca en texto plano. (RNF-04)
- La sesión (JWT o cookie de sesión) expira por **timeout de inactividad**. (RNF-04)
- Usuario inexistente o inactivo no puede autenticarse.

**Reglas de negocio**

- Un usuario tiene exactamente un rol.
- Las contraseñas de prueba definidas en [[Reglas_de_Calculo#Usuarios de prueba]] deben quedar hasheadas en el seed.

### RF-02 — Restricción de acceso a módulos según rol

|Campo|Detalle|
|---|---|
|**Descripción**|El sistema debe restringir el acceso a módulos y endpoints según el rol del usuario autenticado.|
|**Actor**|Sistema (middleware)|
|**Prioridad**|Alta|
|**Sprint**|1|

**Matriz de permisos propuesta**

|Módulo / Acción|Administrador|Bodeguero|Cocinero|Cajero|
|---|---|---|---|---|
|Gestión de usuarios|✅|❌|❌|❌|
|Productos/Insumos (CRUD)|✅|✅|👁️ lectura|👁️ lectura|
|Inventario / Kardex (entradas, salidas)|✅|✅|👁️ lectura|❌|
|Recetas|✅|👁️ lectura|✅|❌|
|Producción|✅|👁️ lectura|✅|❌|
|Mermas|✅|✅|✅|❌|
|Reportes|✅|✅|❌|❌|
|Compras / Requisiciones|✅|❌|❌|❌|
|Dashboard|✅|✅|✅ (parcial)|✅ (parcial)|

> [!note] Supuesto de diseño El documento fuente solo exige explícitamente: Administrador accede a todo (TC-04), Bodeguero no accede a usuarios (TC-05) y solo Administrador ve compras (TC-33). El resto de la matriz es una propuesta a validar con la encargada de la cafetería.

**Criterios de aceptación**

- Acceso a un recurso no permitido → respuesta **403 Forbidden** (API) y ocultamiento de la opción en la interfaz.
- Petición sin sesión válida → **401 Unauthorized**.
- La validación se realiza en el **backend** (middleware), no solo ocultando botones en el frontend.

---

## Módulo 2: Gestión de Inventario y Kardex

### RF-03 — CRUD de productos/insumos

|Campo|Detalle|
|---|---|
|**Descripción**|Crear, editar y listar productos/insumos con **unidad de medida** y **stock mínimo**.|
|**Actor**|Administrador, Bodeguero|
|**Sprint**|1–2|

**Criterios de aceptación**

- Campos obligatorios: nombre, unidad de medida, stock mínimo. Sin nombre → la validación impide guardar.
- Nombre único (sin distinguir mayúsculas/minúsculas).
- Stock mínimo ≥ 0; stock inicial ≥ 0.
- Unidades soportadas: `Libra`, `Litro` (extensible: kg, unidad, etc.).
- Editar un insumo refleja el cambio de inmediato en el listado.
- Listado responde en **≤ 2 s**. (RNF-02)

### RF-04 — Entradas, salidas y Kardex por producto

|Campo|Detalle|
|---|---|
|**Descripción**|Registrar entradas y salidas de inventario y generar un **kardex** por producto.|
|**Actor**|Administrador, Bodeguero|
|**Sprint**|2|

**Criterios de aceptación**

- Cada movimiento registra: producto, tipo (`ENTRADA`/`SALIDA`/`PRODUCCION`/`MERMA`), cantidad, saldo resultante, fecha/hora, usuario y referencia.
- El kardex lista **todos** los movimientos en orden cronológico con saldo correcto en cada línea.
- **Una salida mayor al stock disponible se rechaza** (RNF-03: inventario nunca negativo).
- El stock actual = suma algebraica de movimientos (consistencia kardex ↔ stock).
- Las operaciones de stock son **atómicas** (transacción SQL).

### RF-05 — Alerta de stock mínimo

|Campo|Detalle|
|---|---|
|**Descripción**|Alertar cuando un insumo esté por debajo (o igual) del stock mínimo.|
|**Actor**|Sistema → Administrador, Bodeguero|
|**Sprint**|2|

**Criterios de aceptación**

- Condición de alerta: `stock_actual <= stock_minimo` (TC-13).
- La alerta se refleja en el listado de inventario y en el dashboard (resaltado en rojo, RF-14 / TC-31).
- La alerta desaparece cuando una entrada eleva el stock por encima del mínimo.

---

## Módulo 3: Recetas y Producción

### RF-06 — Registro de recetas

|Campo|Detalle|
|---|---|
|**Descripción**|Registrar recetas con ingredientes y **cantidades por porción**.|
|**Actor**|Administrador, Cocinero|
|**Sprint**|2|

**Criterios de aceptación**

- Una receta tiene nombre único y ≥ 1 ingrediente.
- Cada ingrediente referencia un insumo existente con cantidad por porción > 0 (admite decimales, p. ej. 0.02 L).
- "Arroz con pollo" se guarda con sus **5 ingredientes** (TC-14).
- No se permite repetir el mismo insumo dos veces en una receta.

### RF-07 — Registro de producción con descuento automático

|Campo|Detalle|
|---|---|
|**Descripción**|Registrar la producción diaria y **descontar automáticamente** los insumos del inventario.|
|**Actor**|Cocinero, Administrador|
|**Sprint**|2|

**Criterios de aceptación**

- Consumo teórico = `cantidad_por_porción × nº de porciones` por ingrediente (ver [[Reglas_de_Calculo]]).
- Si **algún** insumo es insuficiente → error claro y **no se descuenta nada** (todo o nada, TC-17).
- La producción y todos sus descuentos se ejecutan en **una sola transacción SQL**.
- Cada descuento genera un movimiento en el kardex vinculado a la producción.
- El historial de producción lista las producciones del día (TC-18).

### RF-08 — Consumo real vs. teórico

|Campo|Detalle|
|---|---|
|**Descripción**|Registrar el **consumo real** de materia prima y compararlo con el teórico de la receta.|
|**Actor**|Cocinero, Administrador|
|**Sprint**|2|

**Criterios de aceptación**

- Se almacena por ingrediente: `cantidad_teorica`, `cantidad_real`, `diferencia = real − teorica` y `% desviación`.
- El inventario se descuenta con la cantidad **real** declarada (si se informa), registrando la diferencia (TC-16).
- El consumo real también respeta la regla de no-negatividad del inventario.

---

## Módulo 4: Mermas y Desperdicios

### RF-09 — Registro de mermas técnicas y por factor humano

|Campo|Detalle|
|---|---|
|**Descripción**|Registrar mermas **técnicas** (p. ej. cáscaras, recortes) y por **factor humano** (p. ej. derrames, errores), descontando del inventario.|
|**Actor**|Administrador, Bodeguero, Cocinero|
|**Sprint**|3|

**Criterios de aceptación**

- Campos: insumo, cantidad, tipo (`TECNICA` / `FACTOR_HUMANO`), motivo, fecha, usuario.
- Descuenta del inventario y genera movimiento en kardex (TC-19, TC-20).
- Una merma mayor al stock disponible se rechaza.
- Cantidad > 0.

### RF-10 — Historial de mermas por rango de fechas

|Campo|Detalle|
|---|---|
|**Descripción**|Consultar el historial de mermas filtrando por rango de fechas.|
|**Actor**|Administrador, Bodeguero|
|**Sprint**|3|

**Criterios de aceptación**

- Filtro `desde–hasta` **inclusivo** en ambos extremos (TC-21).
- Muestra tipo, insumo, cantidad, motivo, usuario y fecha; con total del período.
- Rango sin datos → mensaje "sin registros", sin error (TC-25).

---

## Módulo 5: Reportes

### RF-11 — Reportes filtrados por fecha

|Campo|Detalle|
|---|---|
|**Descripción**|Generar reportes de **inventario, kardex, producción y mermas** filtrados por fecha.|
|**Actor**|Administrador, Bodeguero|
|**Sprint**|3|

**Criterios de aceptación**

- Filtro `desde–hasta` operativo en **todos** los reportes (TC-24).
- Totales del reporte coinciden con la BD (p. ej. suma de mermas, TC-26).
- Rango vacío → "sin registros" sin fallar (TC-25).

### RF-12 — Exportación a PDF y Excel

|Campo|Detalle|
|---|---|
|**Descripción**|Exportar los reportes a **PDF** (pdfkit) y **Excel** (exceljs).|
|**Actor**|Administrador, Bodeguero|
|**Sprint**|3|

**Criterios de aceptación**

- PDF descargable y legible (TC-22); Excel con datos correctos (TC-23).
- Generación de PDF/Excel en **≤ 5 s**. (RNF-02, TC-39)
- Encabezados `Content-Type` y `Content-Disposition` correctos para la descarga.

---

## Módulo 6: Compras y Dashboard

### RF-13 — Requisiciones de compra

|Campo|Detalle|
|---|---|
|**Descripción**|Generar requisiciones de compra **por familia** (p. ej. carnes) o **específicas** (producto individual) y exportarlas.|
|**Actor**|Administrador|
|**Sprint**|4|

**Criterios de aceptación**

- Requisición por familia incluye los insumos de esa familia (TC-27); específica incluye un solo producto (TC-28).
- Cantidad sugerida a comprar = `max(0, stock_minimo × factor − stock_actual)` _(fórmula propuesta; validar con la encargada)_.
- Exportación a **CSV/Excel** con **nombre de proveedor** y **número de orden** (TC-29).
- Solo el rol Administrador accede al módulo (TC-33).

> [!note] Supuesto de diseño El documento fuente menciona "familia" de productos, pero la tabla de insumos de prueba no incluye ese atributo. Se recomienda añadir `familia` (p. ej. Carnes, Granos, Verduras, Abarrotes) a `productos`.

### RF-14 — Dashboard analítico

|Campo|Detalle|
|---|---|
|**Descripción**|Mostrar un dashboard con **producción del día**, **stock crítico** y **mermas del período**.|
|**Actor**|Todos (contenido según rol)|
|**Sprint**|4|

**Criterios de aceptación**

- Producción del día correcta (TC-30).
- Insumos bajo stock mínimo **resaltados en rojo** (TC-31).
- Total de mermas del período seleccionado (TC-32).

---

## Requerimientos No Funcionales (referencia)

| Código | Categoría      | Criterio de aceptación                                                                  |
| ------ | -------------- | --------------------------------------------------------------------------------------- |
| RNF-01 | Usabilidad     | Usuario nuevo completa una operación (p. ej. registrar producción) en ≤ 3 min sin ayuda |
| RNF-02 | Rendimiento    | Listados ≤ 2 s; PDF/Excel ≤ 5 s                                                         |
| RNF-03 | Integridad     | Ninguna operación deja el inventario negativo o inconsistente                           |
| RNF-04 | Seguridad      | Contraseñas con hash (bcrypt); sesión con timeout                                       |
| RNF-05 | Compatibilidad | Chrome, Firefox y Edge (últimas 2 versiones)                                            |
| RNF-06 | Disponibilidad | ≥ 95 % de solicitudes OK durante la demo                                                |
| RNF-07 | Portabilidad   | Despliegue reproducible con `.env` documentado                                          |