---
tipo: Cierre del proyecto
titulo: Lecciones aprendidas
bajada: Qué funcionó, qué mejorar y qué recomendamos para la siguiente versión de SICAF.
numero: 04
edicion: Diciembre 2026
aro: 1
aroPagina: izquierda
pie: Versión 1.1 · 6 de diciembre de 2026 · Elaborado por Leonel Flores
portada:
  - 02 | Lo que funcionó | Un inventario protegido en tres capas a la vez.
  - 03 | Lo que se puede mejorar | Pruebas a tiempo y el motor de producción desde el día uno.
  - 05 | Lo que sigue | Recomendaciones para la próxima versión.
---

# 1. Resumen

SICAF se desarrolló en cinco sprints, del 26 de octubre al 27 de noviembre de 2026, con un enfoque Scrum ligero y un plan de pruebas de 40 casos. Al cierre, el MVP está publicado en Northflank con PostgreSQL administrado en Supabase, los seis módulos funcionan en producción y la batería automatizada tiene 849 pruebas aprobadas. La demostración completa quedó grabada.

| Indicador | Resultado |
|---|---|
| Módulos del MVP en producción | 6 de 6 (seguridad, inventario, producción, mermas, reportes, compras y panel) |
| Casos de prueba de los sprints 1 a 4 | TC-01 a TC-33 ejecutados y aprobados, con evidencia semanal |
| Verificación en producción | TC-34, TC-35, TC-38 y TC-39 aprobados el 25/11/2026 |
| Pruebas automatizadas | 23 archivos, 849 pruebas, todas aprobadas |
| Demostración grabada | [Video de 28 minutos](https://liveitcaedu-my.sharepoint.com/:v:/g/personal/leonel_flores21_itca_edu_sv/IQCAl6VBAnYgTL3vaE6VSOcmAQ4Yy4yjCLeuxX8hq5H_BoE?nav=eyJyZWZlcnJhbEluZm8iOnsicmVmZXJyYWxBcHAiOiJPbmVEcml2ZUZvckJ1c2luZXNzIiwicmVmZXJyYWxBcHBQbGF0Zm9ybSI6IldlYiIsInJlZmVycmFsTW9kZSI6InZpZXciLCJyZWZlcnJhbFZpZXciOiJNeUZpbGVzTGlua0NvcHkifX0&e=EogSjW) con los cuatro roles (06/12/2026) |
| Defectos críticos abiertos | 0 |
| Rendimiento en producción | Listados entre 124 y 150 ms (meta 2 s); PDF 318 ms y Excel 844 ms (meta 5 s) |

Este documento recoge lo aprendido para que el próximo proyecto, o la siguiente versión de SICAF, empiece con ventaja.

# 2. Lo que funcionó bien

## 2.1 Proteger el inventario en varias capas

El riesgo más alto del proyecto era la integridad del inventario. Se protegió en tres niveles a la vez: validación en el servicio, transacciones con bloqueo de filas (`FOR UPDATE`) y restricciones CHECK en la base de datos. Gracias a eso, la producción «todo o nada» (TC-15 a TC-17) nunca dejó descuentos parciales, ni siquiera en las pruebas de concurrencia.

> **Lección:** las reglas críticas no deben depender de una sola capa. Si la base de datos también las hace cumplir, un error de programación no puede corromper los datos.

## 2.2 Kardex como única fuente de verdad

Que todo cambio de stock genere su movimiento con el saldo resultante permitió explicar cualquier existencia y verificar automáticamente que el stock coincide con la suma del kardex. También simplificó los reportes y la migración de datos.

## 2.3 Una sola matriz de permisos

Los permisos viven en un único archivo que usan tanto la API como el menú. Cambiar lo que ve un rol es un cambio en un solo lugar, y las pruebas de TC-04, TC-05 y TC-33 lo cubren por completo.

## 2.4 Evidencia semanal y regresión temprana

Cerrar cada semana con su documento de evidencias obligó a probar de verdad y no dejar todo para el final. Empezar la regresión desde la semana 3, como pedía el plan, evitó sorpresas en los casos clave (TC-01, TC-15, TC-22 y TC-30).

## 2.5 Verificación automática del despliegue

El script `verificar:despliegue` convirtió TC-34, TC-35, TC-38 y TC-39 en una sola orden repetible que además guarda la evidencia. Comprobar producción pasó de ser una tarea manual a tomar segundos.

## 2.6 Diseñar pensando en migrar

Seguir la recomendación del plan de concentrar el acceso a datos en modelos con SQL estándar hizo posible pasar de SQLite a PostgreSQL sin cambiar la API ni la interfaz.

# 3. Lo que se puede mejorar

## 3.1 Las pruebas automatizadas llegaron después del código

El desarrollo avanzó más rápido que las pruebas: a inicios de noviembre las funciones de los sprints 2 a 4 ya existían, pero gran parte de la batería automatizada se escribió después. Funcionó, pero obligó a revisar código ya «terminado».

> **Lección:** escribir las pruebas de cada función en el mismo momento en que se programa, y no dar un módulo por terminado sin ellas. Es lo que pide la Definición de Hecho del plan.

## 3.2 Cambiar de base de datos al final

La migración de SQLite a PostgreSQL se hizo en el sprint 5, junto con el despliegue. Implicó volver asíncronas todas las capas, rehacer el manejo de transacciones, ajustar fechas y zonas horarias y resolver la configuración SSL de cada proveedor, todo en la semana de cierre.

> **Lección:** desarrollar desde el principio con el mismo motor de base de datos que se usará en producción. Las diferencias entre motores aparecen en los detalles (fechas, concurrencia, tipos) y conviene descubrirlas temprano.

## 3.3 La interfaz móvil no se probó en dispositivos reales

Las pruebas automatizadas cubren la API a fondo, pero no la apariencia. Tras publicar se detectó que, en teléfonos, el botón de ayuda tapaba la opción Salir (BUG-01), y que el sitio no tenía ícono de pestaña (BUG-02). Ambos se corrigieron el mismo día.

> **Lección:** incluir en cada sprint una revisión en teléfono real y en los tres navegadores del plan (RNF-05), no solo al final.

## 3.4 Lo que cambia entre local y producción

Tres problemas solo existían detrás del proxy de Northflank o con una base de datos administrada: el límite de intentos de login contaba la IP del proxy (afectaría a todos los usuarios a la vez), los rangos de fecha dependían de la zona horaria de la sesión y Supabase firma sus certificados con su propia autoridad. Se detectaron al preparar el despliegue y se corrigieron antes de publicar.

> **Lección:** desplegar una versión temprana en el entorno real desde el primer o segundo sprint, aunque esté incompleta, para descubrir estas diferencias con tiempo.

## 3.5 Control de versiones y documentación del avance

- El trabajo se integró en pocos commits grandes y directamente en `main`, aunque el plan proponía ramas `develop` y `test`. Commits más pequeños y frecuentes facilitan revisar y revertir cambios.
- Las casillas del plan semanal no siempre se actualizaron (algunas tareas del sprint 2 terminadas siguen sin marcar). Actualizar el plan al cerrar cada tarea da una visión real del avance.
- El registro de defectos se mantuvo como plantilla hasta el final. Anotar cada problema en el momento, aunque se corrija enseguida, deja una trazabilidad más completa.

## 3.6 Configuración local apuntando a producción

Al conectar el `.env` de desarrollo a Supabase, la primera corrida de `npm test` intentó usar la base de producción: el ayudante de pruebas borraba `DATABASE_URL`, pero la conexión volvía a leer el `.env` y la recuperaba. La protección del nombre `_test` detuvo el vaciado de tablas y una comparación contra el respaldo confirmó que producción no cambió. Se corrigió dejando las variables vacías en lugar de borrarlas, y `db:reset` ahora exige confirmación y respalda antes de borrar una base remota.

> **Lección:** cada herramienta que pueda borrar datos necesita su propia barrera, y conviene tener un respaldo reciente antes de cambiar a qué base apunta el entorno.

# 4. Riesgos del plan: cómo resultaron

| Riesgo previsto | Qué pasó | Aprendizaje |
|---|---|---|
| Retraso de desarrollo reduce el tiempo de pruebas | El desarrollo fue rápido; lo que se retrasó fueron las pruebas automatizadas. | Reservar el 20 % para pruebas también aplica a escribirlas, no solo a ejecutarlas. |
| Datos inconsistentes por no reiniciar la base de datos | Mitigado con `db:reset` y una base de datos de prueba separada. | Separar la base de datos de pruebas desde el día uno. |
| El servicio gratuito se duerme antes de la demostración | La base de datos gratuita se suspende sin uso; la primera petición tarda más. | Despertar el sistema antes de cada demostración, como dice el manual. |
| La encargada no asiste a la UAT | Demostración de respaldo grabada; la UAT (TC-40) queda pendiente de la aprobación final. | Agendar con anticipación y tener siempre el [video de respaldo](https://liveitcaedu-my.sharepoint.com/:v:/g/personal/leonel_flores21_itca_edu_sv/IQCAl6VBAnYgTL3vaE6VSOcmAQ4Yy4yjCLeuxX8hq5H_BoE?nav=eyJyZWZlcnJhbEluZm8iOnsicmVmZXJyYWxBcHAiOiJPbmVEcml2ZUZvckJ1c2luZXNzIiwicmVmZXJyYWxBcHBQbGF0Zm9ybSI6IldlYiIsInJlZmVycmFsTW9kZSI6InZpZXciLCJyZWZlcnJhbFZpZXciOiJNeUZpbGVzTGlua0NvcHkifX0&e=EogSjW). |
| Defectos críticos tardíos | Ninguno crítico; los encontrados al final fueron de interfaz y configuración. | La regresión temprana funcionó. |

# 5. Recomendaciones para la siguiente versión

- **Gestión de usuarios desde la interfaz:** crear, desactivar y cambiar contraseñas sin intervención técnica.
- **Pruebas de interfaz automatizadas** en tamaños de escritorio y móvil, para detectar problemas como BUG-01 antes de publicar.
- **Respaldos programados** de la base de datos de producción. Hoy basta un comando (`npm run db:respaldo`), pero depende de que alguien lo ejecute.
- **Recepción de compras:** vincular la entrada a bodega con la requisición emitida.
- **Ramas y revisión:** trabajar en ramas cortas con revisión antes de integrar en `main`, y marcar las versiones con etiquetas (v1.0-mvp).
- **Validar la matriz de permisos** con la encargada de la cafetería, ya que parte de ella fue un supuesto de diseño.

> **Pendiente:** las conclusiones de la UAT (TC-40) y la firma del acta deben agregarse a este documento una vez realizada la sesión con la encargada.
