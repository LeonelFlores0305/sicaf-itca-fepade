---
tipo: Acta · TC-40
titulo: Acta de aceptación de usuario
bajada: La encargada de la cafetería evalúa SICAF con operaciones reales del día a día.
numero: 05
edicion: Diciembre 2026
aro: 2
aroPagina: derecha
pie: Versión evaluada v1.0-mvp · Caso de prueba TC-40
portada:
  - 04 | Ocho operaciones | Del inicio de sesión a la requisición, cronometradas.
  - 05 | Criterios | Lo que debe cumplirse para aceptar el sistema.
  - 07 | Decisión y firmas | Aprobado, con observaciones o no aprobado.
---

# 1. Datos de la sesión

| Campo | Detalle |
|---|---|
| Sistema | SICAF — Sistema Integral de Control Operativo y Administrativo de la Cafetería ITCA FEPADE |
| Versión evaluada | v1.0-mvp |
| Dirección | https://p01--sicaf-itca--khv67vjys7xx.code.run |
| Video de la demostración | [Demostración completa grabada el 06/12/2026 (SharePoint ITCA)](https://liveitcaedu-my.sharepoint.com/:v:/g/personal/leonel_flores21_itca_edu_sv/IQCAl6VBAnYgTL3vaE6VSOcmAQ4Yy4yjCLeuxX8hq5H_BoE?nav=eyJyZWZlcnJhbEluZm8iOnsicmVmZXJyYWxBcHAiOiJPbmVEcml2ZUZvckJ1c2luZXNzIiwicmVmZXJyYWxBcHBQbGF0Zm9ybSI6IldlYiIsInJlZmVycmFsTW9kZSI6InZpZXciLCJyZWZlcnJhbFZpZXciOiJNeUZpbGVzTGlua0NvcHkifX0&e=EogSjW) |
| Fecha | ____ / ____ / 2026 |
| Hora de inicio y fin | ________ a ________ |
| Lugar | Cafetería ITCA FEPADE, sede Santa Tecla |
| Dispositivo y navegador | ______________________________ |

# 2. Participantes

| Rol en la UAT | Nombre | Cargo |
|---|---|---|
| Usuaria evaluadora | | Encargada de la cafetería |
| Desarrollador y responsable de pruebas | Leonel Flores | Estudiante |
| Docente o supervisor (opcional) | | |

# 3. Objetivo

Confirmar que la encargada de la cafetería puede realizar operaciones reales del día a día en SICAF, con una breve guía, y que el sistema responde a las necesidades del negocio. Cada operación se cronometra: la meta es completarla en 3 minutos o menos (RNF-01).

# 4. Operaciones evaluadas

Marque el resultado de cada operación. «Sin ayuda» significa que la encargada la completó sin que se le indicara qué pulsar.

| N.º | Operación | Requisito | Tiempo (mm:ss) | 3 min o menos | Sin ayuda | Resultado |
|---|---|---|---|---|---|---|
| 1 | Iniciar sesión con su usuario | RF-01 | | ☐ Sí<br>☐ No | ☐ Sí<br>☐ No | ☐ Correcto<br>☐ Con error |
| 2 | Revisar en el Panel los insumos en stock crítico | RF-05, RF-14 | | ☐ Sí<br>☐ No | ☐ Sí<br>☐ No | ☐ Correcto<br>☐ Con error |
| 3 | Registrar la entrada de una compra en bodega | RF-04 | | ☐ Sí<br>☐ No | ☐ Sí<br>☐ No | ☐ Correcto<br>☐ Con error |
| 4 | Registrar la producción del día de una receta | RF-07, RF-08 | | ☐ Sí<br>☐ No | ☐ Sí<br>☐ No | ☐ Correcto<br>☐ Con error |
| 5 | Registrar una merma con su motivo | RF-09 | | ☐ Sí<br>☐ No | ☐ Sí<br>☐ No | ☐ Correcto<br>☐ Con error |
| 6 | Consultar un reporte y descargarlo en PDF | RF-11, RF-12 | | ☐ Sí<br>☐ No | ☐ Sí<br>☐ No | ☐ Correcto<br>☐ Con error |
| 7 | Emitir una requisición de compra | RF-13 | | ☐ Sí<br>☐ No | ☐ Sí<br>☐ No | ☐ Correcto<br>☐ Con error |
| 8 | Cerrar sesión | RF-01 | | ☐ Sí<br>☐ No | ☐ Sí<br>☐ No | ☐ Correcto<br>☐ Con error |

# 5. Criterios de aceptación

| Criterio | Cumple |
|---|---|
| Todas las operaciones se completaron con un resultado correcto. | ☐ Sí ☐ No |
| Cada operación se completó en 3 minutos o menos. | ☐ Sí ☐ No |
| Los saldos de inventario después de las operaciones coinciden con lo esperado. | ☐ Sí ☐ No |
| La encargada considera que el sistema es comprensible para su personal. | ☐ Sí ☐ No |
| No se detectaron defectos críticos durante la sesión. | ☐ Sí ☐ No |

# 6. Observaciones

Comentarios, sugerencias o defectos detectados (registrar los defectos como BUG-08 en adelante en el Registro de defectos):

::: lineas 6

<div class="salto"></div>

# 7. Decisión

| Decisión | Marque una |
|---|---|
| **Aprobado:** el sistema se acepta tal como está. | ☐ |
| **Aprobado con observaciones:** se acepta; las observaciones se atenderán sin impedir su uso. | ☐ |
| **No aprobado:** se requieren correcciones antes de aceptarlo. | ☐ |

::: firmas
Encargada de la cafetería
Desarrollador y responsable de pruebas
Docente o supervisor
:::
