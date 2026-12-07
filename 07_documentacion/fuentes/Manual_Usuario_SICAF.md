---
tipo: Manual de usuario
titulo: Manual de usuario
bajada: Guía de uso diario para el personal de la cafetería, paso a paso y sin tecnicismos.
numero: 01
edicion: Noviembre 2026
aro: 1
aroPagina: derecha
pie: Versión 1.0 · 25 de noviembre de 2026 · Elaborado por Leonel Flores
portada:
  - 02 | Primeros pasos | Entrar, moverse por el menú y salir con seguridad.
  - 05 | Cocina sin sorpresas | Recetas y producción que descuentan la bodega sola.
  - 09 | Preguntas frecuentes | Qué hacer cuando algo no sale como se esperaba.
---

# 1. Qué es SICAF

SICAF es el sistema con el que la cafetería controla sus insumos: lo que entra a bodega, lo que se usa en cocina, lo que se pierde y lo que hay que comprar. Cada cambio queda registrado con fecha, hora y la persona que lo hizo, por lo que el inventario siempre se puede explicar.

Este manual explica, paso a paso, las tareas de cada puesto. No necesita conocimientos técnicos.

> **Video:** en la [demostración grabada](https://liveitcaedu-my.sharepoint.com/:v:/g/personal/leonel_flores21_itca_edu_sv/IQCAl6VBAnYgTL3vaE6VSOcmAQ4Yy4yjCLeuxX8hq5H_BoE?nav=eyJyZWZlcnJhbEluZm8iOnsicmVmZXJyYWxBcHAiOiJPbmVEcml2ZUZvckJ1c2luZXNzIiwicmVmZXJyYWxBcHBQbGF0Zm9ybSI6IldlYiIsInJlZmVycmFsTW9kZSI6InZpZXciLCJyZWZlcnJhbFZpZXciOiJNeUZpbGVzTGlua0NvcHkifX0&e=EogSjW) se ve el sistema completo con los cuatro roles, en el mismo orden que este manual.

## 1.1 Qué puede hacer cada rol

Cada persona ve en su menú solo los módulos de su puesto. La marca **Lectura** junto a un módulo significa que puede consultarlo, pero no registrar.

| Rol | Tareas principales |
|---|---|
| Administrador | Todo el sistema: insumos, inventario, recetas, producción, mermas, reportes, compras y cuentas de usuario. |
| Bodeguero | Insumos, entradas y salidas de bodega, mermas y reportes. Consulta recetas y producción. |
| Cocinero | Recetas, producción y mermas. Consulta insumos y existencias. |
| Cajero | Consulta el panel (producción del día) y el catálogo de insumos. |

# 2. Primeros pasos

## 2.1 Entrar al sistema

1. Abra el navegador (Chrome, Edge o Firefox) y entre a la dirección del sistema: https://p01--sicaf-itca--khv67vjys7xx.code.run
2. Escriba su **Usuario** y su **Contraseña**.
3. Pulse **Entrar**. Verá el **Panel** con la información de su puesto.

> **Atención:** después de 5 intentos fallidos el sistema bloquea ese usuario durante 15 minutos. Si olvidó su contraseña, pida ayuda al Administrador.

## 2.2 Moverse por el sistema

- **En computadora:** el menú está siempre a la izquierda, agrupado en Bodega, Cocina y Administración.
- **En teléfono o tableta:** pulse **Menú** en la parte superior. Para cerrarlo, pulse la X o elija un módulo.
- **Tema claro u oscuro:** el botón del sol o la luna cambia los colores; la elección se recuerda en ese equipo.
- **Ayuda en pantalla:** pulse el botón **?** (esquina inferior derecha) o **Ctrl + Q**. Cada elemento con ayuda queda marcado; pase el cursor o toque para leer qué hace.
- **Buscar en las listas:** Insumos, Recetas, Producción, Mermas y Compras tienen un campo **Buscar** sobre su tabla. Escriba parte de lo que busca (no importan mayúsculas ni tildes; con varias palabras, la fila debe tener todas) y la lista se filtra al momento, con el conteo «2 de 5» al lado. **Escape** o la × borran la búsqueda.

## 2.3 Cerrar sesión

Pulse **Salir**, al pie del menú (en el teléfono, abra primero el Menú). Hágalo siempre al terminar si el equipo es compartido. Por seguridad, la sesión también se cierra sola después de 30 minutos.

# 3. Panel

Es la pantalla de inicio. Resume el día de un vistazo; cada rol ve solo los bloques que le corresponden.

| Bloque | Qué muestra |
|---|---|
| Stock crítico | Insumos que llegaron a su mínimo o por debajo, resaltados en rojo. Es lo primero que hay que atender. |
| Producción de hoy | Platos producidos y porciones del día. |
| Mermas del período | Pérdidas registradas en el período elegido. |
| Últimos 14 días y cobertura | Tendencia de movimientos y producción, días de cobertura al ritmo actual y cada insumo comparado con su stock mínimo. |

Con **Período del panel** puede cambiar las fechas que se analizan.

# 4. Bodega

## 4.1 Insumos

Es el catálogo de todo lo que se compra y se usa: nombre, unidad de medida, existencias, stock mínimo y familia.

**Crear un insumo** (Administrador y Bodeguero):

1. Pulse **Nuevo insumo**.
2. Complete **Nombre**, **Unidad** (libra, litro, unidad…), **Stock inicial**, **Stock mínimo** y, si aplica, **Familia** (Carnes, Granos, Verduras, Abarrotes…).
3. Pulse **Guardar**.

El stock mínimo es la cantidad a partir de la cual el sistema avisa que hay que reponer. La familia agrupa insumos para las compras.

> **Bueno saber:** el stock de un insumo no se edita a mano: solo cambia con entradas, salidas, producción y mermas, para que todo quede en el kardex.

## 4.2 Kardex: entradas y salidas

El kardex es el historial de cada insumo: cada entrada y salida con su cantidad y el saldo que quedó.

**Registrar una entrada o salida** (Administrador y Bodeguero):

1. En **Registrar movimiento**, elija el **Tipo de movimiento** (entrada o salida).
2. Elija el **Insumo** y escriba la **Cantidad**.
3. Si desea, agregue una **Observación** (por ejemplo, número de factura o motivo de la salida).
4. Pulse el botón de registrar. El saldo se actualiza de inmediato.

Para ver el historial de un insumo, selecciónelo en **Existencias**. El sistema no permite sacar más de lo que hay: si la cantidad supera el saldo, muestra un aviso y no registra nada.

## 4.3 Historial de movimientos

Al pie del Kardex está el **Historial de movimientos**: todo lo que cambió el inventario, de todos los insumos, con lo más reciente arriba. Incluye entradas, salidas, **producción** y **mermas**, con la cantidad, el saldo que quedó, quién lo registró y el detalle (por ejemplo, la receta y las porciones, o el tipo y motivo de la merma).

| Filtro | Para qué |
|---|---|
| Período | Fechas a revisar. Al entrar muestra los últimos 7 días. |
| Tipo | Solo entradas, salidas, producción, mermas o ajustes. |
| Insumo | Solo los movimientos de un insumo. |
| Usuario | Solo lo que registró una persona. |
| Buscar | Texto libre: nombre del insumo, familia, usuario o detalle (por ejemplo, «Ensalada» o «quemado»). |

Pulse **Consultar** para aplicar las fechas y la búsqueda; tipo, insumo y usuario se aplican al elegirlos. **Limpiar** vuelve a los últimos 7 días sin filtros. Pulse el nombre de un insumo para abrir su kardex arriba.

> **Bueno saber:** después de registrar una merma o una producción, al abrir el Kardex aparece seleccionado el insumo afectado, con el movimiento en la primera línea.

# 5. Cocina

## 5.1 Recetas

Una receta indica qué insumos lleva un plato y cuánto de cada uno por porción. El sistema usa estas cantidades para descontar el inventario al producir.

1. Pulse **Nueva receta** y escriba el **Nombre** del plato.
2. En **Ingredientes por porción**, elija cada insumo y su cantidad; use **Añadir ingrediente** para agregar más.
3. Pulse **Guardar**.

**Ver receta completa** la muestra en grande; **Abrir en una nueva pestaña** la deja a pantalla completa para tenerla a la vista mientras se cocina.

## 5.2 Producción

Al registrar una producción, SICAF descuenta automáticamente de bodega lo que se usó.

1. En **Registrar producción**, elija la **Receta** y escriba las **Porciones** preparadas.
2. Revise la tabla de consumo: muestra cuánto se usará de cada ingrediente.
3. Si en la práctica se usó una cantidad distinta, escríbala en **consumo real**. Si lo deja vacío, se descuenta la cantidad teórica de la receta.
4. Pulse **Registrar producción** y confirme.

> **Importante, todo o nada:** si falta un solo ingrediente, la producción no se registra y no se descuenta nada. El aviso indica qué insumos no alcanzan y cuánto falta; registre primero la entrada a bodega y vuelva a intentar.

En **Producciones del día** aparece lo registrado hoy, con la diferencia entre consumo real y teórico.

## 5.3 Mermas

Una merma es insumo que se pierde y ya no se puede usar. Registrarla mantiene el inventario igual al real.

1. En **Registrar merma**, elija el **Insumo** y la **Cantidad**.
2. Elija el **Tipo de merma**: **Técnica** (propia del proceso, como cáscaras o recortes) o **Factor humano** (un error, como algo quemado o derramado).
3. Escriba el **Motivo** (es obligatorio) y pulse **Registrar merma**.

El historial se puede filtrar por fechas y muestra el **Total del período** por insumo.

# 6. Reportes

Disponibles para Administrador y Bodeguero.

1. Elija el **Reporte**: Inventario, Kardex (pide además el insumo), Producción o Mermas.
2. Elija el **Período** (desde y hasta) y pulse **Ver reporte**.
3. Use **Descargar PDF** para imprimir o archivar, o **Descargar Excel** para trabajarlo en una hoja de cálculo.

Si no hubo movimientos en esas fechas, el reporte lo indica con «sin registros»; no es un error.

# 7. Compras (solo Administrador)

**Por comprar ahora** lista los insumos que necesitan reposición y la cantidad sugerida, calculada para llevar cada insumo a tres veces su stock mínimo.

1. En **Nueva requisición**, elija el **Tipo de requisición**: por familia (todos los insumos de una familia que hagan falta) o específica (los insumos que usted elija).
2. Elija el **Proveedor** (si no está en la lista, use **Agregar proveedor**) y, si quiere, ajuste la **Cantidad a comprar**.
3. Pulse **Emitir requisición**. Se genera una orden con número correlativo.
4. En **Requisiciones emitidas**, use **Descargar CSV** o **Descargar Excel** para enviarla al proveedor.

> **Nota:** emitir una requisición no cambia el inventario. Cuando llegue la mercadería, registre la entrada en el kardex.

# 8. Usuarios (solo Administrador)

Muestra las **Cuentas activas** por rol. Para crear, desactivar o cambiar la contraseña de una cuenta, solicítelo al responsable técnico del sistema.

# 9. Preguntas frecuentes

| Situación | Qué hacer |
|---|---|
| No veo un módulo en el menú. | Su rol no tiene acceso. Si lo necesita para su trabajo, hable con el Administrador. |
| «Stock insuficiente» al producir o registrar una salida. | Revise las existencias y registre primero la entrada pendiente. |
| Me sacó del sistema. | La sesión vence a los 30 minutos. Vuelva a entrar. |
| «Demasiados intentos». | Espere 15 minutos o pida al Administrador que verifique su contraseña. |
| La primera carga tarda unos segundos. | Es normal si nadie usó el sistema por un rato; las siguientes son rápidas. |
| Me equivoqué en un registro. | Los movimientos no se borran, para conservar la trazabilidad. Registre el movimiento contrario con una observación y avise al Administrador. |
