# Registro de Defectos

Relacionado: [[Matriz_Trazabilidad]] · [[Plan_Semanas]] · [[Requerimientos_Funcionales]]

> [!info] Versión entregable: [`04_defectos/Registro_Defectos_Final_SICAF.pdf`](../../04_defectos/Registro_Defectos_Final_SICAF.pdf), con la ficha completa de cada defecto (causa raíz, corrección y reprueba). Esta nota es el resumen de trabajo.

## 1. Resumen (al 06/12/2026)

TC-01 a TC-33 se aprobaron en su primera ejecución. Los defectos surgieron al preparar el despliegue (23/11), al revisar la versión publicada (25/11) y al preparar la demostración (06/12). **Todos cerrados.**

|Severidad|Abiertos|En progreso|Resueltos|Cerrados|Umbral de aprobación|Cumple|
|---|---|---|---|---|---|---|
|Crítica|0|0|0|0|**0 abiertos**|Sí|
|Alta|0|0|0|2|**≤ 2 abiertos** (con mitigación)|Sí|
|Media|0|0|0|4|—|—|
|Baja|0|0|0|1|—|—|
|**Total**|**0**|**0**|**0**|**7**|||

## 2. Tabla de registro

|ID|TC asociado|Descripción (qué falló)|Severidad|Prioridad|Estado|Fecha|
|---|---|---|---|---|---|---|
|BUG-01|TC-34 · RNF-05|La opción «Salir» no se ve en el menú de teléfonos|Media|Alta|Cerrado|25/11/2026|
|BUG-02|TC-34|El sitio no tiene ícono en la pestaña del navegador|Baja|Baja|Cerrado|25/11/2026|
|BUG-03|TC-02 · TC-35|El límite de intentos de login contaría a todos los usuarios como uno solo detrás del proxy|Alta|Alta|Cerrado|23/11/2026|
|BUG-04|TC-24 · TC-25|Los rangos de fecha dependían de la zona horaria de la sesión de base de datos|Media|Alta|Cerrado|23/11/2026|
|BUG-05|TC-35|La conexión SSL a Supabase falla por su certificado propio|Media|Media|Cerrado|23/11/2026|
|BUG-06|TC-11 · TC-15 · TC-19|El Kardex no dejaba ver las mermas y producciones recién registradas|Media|Alta|Cerrado|06/12/2026|
|BUG-07|TC-37|Con el .env apuntando a producción, las pruebas automatizadas se conectaban a Supabase|Alta|Alta|Cerrado|06/12/2026|

Si la UAT (TC-40) detecta algún defecto, se registra a partir de **BUG-08** con la plantilla de la sección 4.

## 3. Criterios de clasificación

### Severidad (impacto técnico)

|Nivel|Definición|Ejemplo en SICAF|
|---|---|---|
|**Crítica**|Pérdida/corrupción de datos, caída del sistema o brecha de seguridad; sin alternativa|Inventario negativo, descuento parcial, contraseña en texto plano|
|**Alta**|Función principal no opera correctamente; existe workaround difícil|PDF no se genera, rol accede a módulo no permitido|
|**Media**|Función secundaria falla o comportamiento incorrecto con alternativa|Filtro de fechas excluye el último día|
|**Baja**|Cosmético o de redacción|Texto mal alineado, typo|

### Prioridad (urgencia de corrección)

|Nivel|Significado|
|---|---|
|**Alta**|Corregir antes de cerrar el sprint actual|
|**Media**|Corregir antes del siguiente sprint|
|**Baja**|Corregir si el tiempo lo permite (backlog)|

### Estados

`Abierto` → `En progreso` → `Resuelto` (corregido, pendiente de reprueba) → `Cerrado` (reprobado con éxito y regresión OK)

## 4. Plantilla de ficha individual (copiar como nueva nota `BUG-XX.md`)

markdown

```markdown
---
id: BUG-XX
tc: TC-XX
rf: RF-XX
severidad: Media        # Crítica | Alta | Media | Baja
prioridad: Media        # Alta | Media | Baja
estado: Abierto         # Abierto | En progreso | Resuelto | Cerrado
fecha: DD/MM/AAAA
sprint: 1
tags: [bug]
---

# BUG-XX — Título breve

## Descripción
Qué falló, comportamiento esperado vs. obtenido.

## Pasos para reproducir
1.
2.
3.

## Entorno
- Navegador / versión:
- Commit / rama:
- BD: SQLite local | PostgreSQL (Supabase/Neon)

## Evidencia
`03_evidencias/semanaX/BUG-XX.png`

## Causa raíz
(completar al analizar)

## Corrección
Commit / PR:

## Reprueba
- [ ] TC original pasa
- [ ] Regresión relacionada pasa
```

## 5. Consulta Dataview (opcional)

markdown

````markdown
```dataview
TABLE id, tc, severidad, prioridad, estado, fecha
FROM "04_Defectos_y_Bugs"
WHERE contains(tags, "bug") AND estado != "Cerrado"
SORT severidad ASC
```
````

## 6. Plantilla de caso de prueba (para evidencias)

|Campo|Valor|
|---|---|
|ID|TC-XX|
|Módulo||
|Título||
|Precondición||
|Datos de entrada||
|Pasos|1. 2.|
|Resultado esperado||
|Resultado obtenido||
|Estado|☐ PASÓ ☐ FALLÓ ☐ BLOQUEADO|
|Evidencia (ruta)|`03_evidencias/semanaX/TC-XX.png`|
|Defecto asociado|BUG-XX|