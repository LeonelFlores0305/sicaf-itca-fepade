# Registro de Defectos

Relacionado: [[Matriz_Trazabilidad]] · [[Plan_Semanas]] · [[Requerimientos_Funcionales]]

## 1. Resumen (actualizar por sprint)

|Severidad|Abiertos|En progreso|Resueltos|Cerrados|Umbral de aprobación|
|---|---|---|---|---|---|
|Crítica|0|0|0|0|**0 abiertos**|
|Alta|0|0|0|0|**≤ 2 abiertos** (con mitigación)|
|Media|0|0|0|0|—|
|Baja|0|0|0|0|—|

## 2. Tabla de registro

|ID|TC asociado|Descripción (qué falló)|Pasos para reproducir|Severidad|Prioridad|Estado|Fecha (DD/MM/AAAA)|
|---|---|---|---|---|---|---|---|
|BUG-01|TC-xx||1.  <br>2.  <br>3.|☐ Crítica ☐ Alta ☐ Media ☐ Baja|☐ Alta ☐ Media ☐ Baja|☐ Abierto ☐ En progreso ☐ Resuelto ☐ Cerrado||
|BUG-02||||||||
|BUG-03||||||||
|BUG-04||||||||
|BUG-05||||||||

> [!tip] Obsidian Para marcar valores, reemplaza la lista por la opción elegida (p. ej. `Alta`, `Abierto`). Con el plugin **Dataview** puedes convertir cada bug en una nota con frontmatter y generar este resumen automáticamente (ver sección 6).

## 3. Ejemplo diligenciado

|ID|TC asociado|Descripción|Pasos para reproducir|Severidad|Prioridad|Estado|Fecha|
|---|---|---|---|---|---|---|---|
|BUG-01|TC-17|Al registrar 101 porciones de "Arroz con pollo" el sistema muestra error pero ya descontó Arroz y Tomate; el Pollo queda sin cambio|1. Ejecutar `reset-db.sh`  <br>2. Login como `cocina`  <br>3. Registrar producción de 101 porciones  <br>4. Consultar stock de Arroz y Tomate|Crítica|Alta|Abierto|03/11/2026|

## 4. Criterios de clasificación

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

## 5. Plantilla de ficha individual (copiar como nueva nota `BUG-XX.md`)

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

## 6. Consulta Dataview (opcional)

markdown

````markdown
```dataview
TABLE id, tc, severidad, prioridad, estado, fecha
FROM "04_Defectos_y_Bugs"
WHERE contains(tags, "bug") AND estado != "Cerrado"
SORT severidad ASC
```
````

## 7. Plantilla de caso de prueba (para evidencias)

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