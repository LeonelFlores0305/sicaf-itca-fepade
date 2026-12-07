---
tipo: Manual de despliegue
titulo: Manual de despliegue
bajada: Publicación en Northflank con PostgreSQL administrado en Supabase, respaldos y vuelta atrás.
numero: 03
edicion: Diciembre 2026
aro: 3
aroPagina: izquierda
pie: Versión 1.1 · 6 de diciembre de 2026 · Elaborado por Leonel Flores
portada:
  - 03 | Base de datos | Supabase en producción y la configuración SSL que exige.
  - 05 | Servicio en Northflank | Contenedor, variables y despliegue automático.
  - 08 | Respaldo y vuelta atrás | Un comando para respaldar y cómo restaurar.
---

# 1. Objetivo

Este manual explica cómo publicar SICAF en internet de forma reproducible, con las variables de entorno documentadas (RNF-07), cómo verificar el resultado con los casos TC-34 a TC-39 y cómo respaldar y restaurar la base de datos de producción.

| Componente | Servicio |
|---|---|
| Aplicación (API e interfaz web) | Contenedor Docker en Northflank, construido desde GitHub, rama `main`. |
| Base de datos | PostgreSQL administrado en Supabase (en uso). Neon queda como alternativa. |
| Dirección actual | https://p01--sicaf-itca--khv67vjys7xx.code.run |

> **Nota:** las pantallas de Supabase, Neon y Northflank cambian con frecuencia; los nombres de menús son orientativos. Lo importante son los valores que se configuran.

# 2. Preparación

- Tener la rama `main` al día y las pruebas en verde: `npm install` y `npm test`.
- Subir `main` a GitHub con `git push`: Northflank construye desde el repositorio.
- Generar un `JWT_SECRET` de producción, distinto del de desarrollo, y guardarlo en un lugar seguro:

```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

# 3. Base de datos

## 3.1 Supabase (en uso)

- Crear el proyecto en la región más cercana a Northflank: la latencia entre ambos se suma a cada consulta.
- Usar la cadena del **Session pooler** (puerto 5432). La conexión directa puede ser solo IPv6.
- Descargar el certificado raíz de Supabase y configurar:

```
DATABASE_URL=postgresql://postgres.xxxx:CONTRASEÑA@aws-1-REGION.pooler.supabase.com:5432/postgres
PGSSL=true
PGSSL_CA=-----BEGIN CERTIFICATE-----\nMIID...\n-----END CERTIFICATE-----
```

`PGSSL_CA` va en una sola línea, con `\n` en cada salto. Si no se consigue el certificado: `PGSSL_REJECT_UNAUTHORIZED=false` (cifra, pero no verifica el servidor). Es la configuración del `.env` de la computadora de desarrollo.

> **Importante:** con `?sslmode=require`, el driver `pg` verifica el certificado. Con Supabase sin su CA falla con «self-signed certificate in certificate chain»; por eso ahí se usa `PGSSL=true` con `PGSSL_CA`.

## 3.2 Alternativa: Neon

- Crear un proyecto en la misma región que Northflank y la base de datos `sicaf`.
- Copiar la cadena de conexión directa (host sin `-pooler`) terminada en `?sslmode=require`. Neon usa una CA pública, así que no hace falta `PGSSL`.

```
postgresql://USUARIO:CONTRASEÑA@ep-xxxx.REGION.aws.neon.tech/sicaf?sslmode=require
```

## 3.3 Plan gratuito

Supabase pausa los proyectos inactivos durante días y Neon suspende la base de datos tras unos minutos sin uso: la primera petición puede tardar varios segundos. Antes de la demostración, la UAT y las mediciones de rendimiento, abra la aplicación una vez para despertarla.

# 4. Esquema y datos

Las migraciones se aplican solas al arrancar el contenedor. Los datos y el mantenimiento se manejan desde la computadora de desarrollo, cuyo `.env` apunta a producción:

| Variable del .env | Para qué |
|---|---|
| `DATABASE_URL`, `PGSSL`, `PGSSL_REJECT_UNAUTHORIZED` | La aplicación local, las migraciones, el seed, el reset y el respaldo trabajan con Supabase. |
| `PGHOST`, `PGDATABASE`, `PGDATABASE_TEST`… | Solo las pruebas: `npm test` siempre usa la base local `sicaf_test` y nunca `DATABASE_URL`. |
| `RESPALDO_DIR` | Carpeta donde se guardan los respaldos (sección 8). |

> **Atención:** con este `.env`, todo lo que se haga en la computadora con `npm run dev` queda en los datos reales de la cafetería.

Para crear o actualizar las tablas:

```
npm run db:migrate
```

Luego, una de estas opciones:

| Caso | Comandos |
|---|---|
| Datos reales de la versión SQLite (`data/sicaf.db`) | `npm run db:migrar-sqlite -- --simular` (verifica y deshace)<br>`npm run db:migrar-sqlite` (copia y confirma) |
| Datos de demostración (usuarios admin, bodega, cocina, caja) | `npm run db:seed` (solo agrega lo que falta, no borra) |
| Volver a cero con los datos de demostración | `npm run db:reset -- --confirmar` |

> **Seguridad:** `npm run db:reset` borra todas las tablas. Contra Supabase se niega a correr sin `--confirmar` y, cuando se confirma, hace antes un respaldo; si el respaldo falla, no borra nada. Si usa el seed en producción, cambie las contraseñas de demostración antes de dar acceso a la cafetería: son públicas en `src/db/seed.js`.

# 5. Servicio en Northflank

- Crear un servicio que construya y despliegue desde el repositorio de GitHub, rama `main`.
- Tipo de build: Dockerfile (ruta `/Dockerfile`, contexto `/`).
- Puerto 3000, protocolo HTTP, público (Northflank agrega HTTPS).
- Health check: HTTP GET `/api/health/bd` en el puerto 3000 (200 si API y base de datos están bien; 503 si la base de datos no responde).
- Recursos: el plan más pequeño es suficiente.
- Cargar las variables de entorno como secretos del servicio, nunca en el repositorio.
- Activar el despliegue automático (CI/CD) para que cada `git push` a `main` construya y publique una versión nueva.

## 5.1 Variables de entorno

| Variable | Valor | Obligatoria |
|---|---|---|
| `NODE_ENV` | production | Sí (ya en el Dockerfile) |
| `DATABASE_URL` | Cadena del paso 3 | Sí |
| `JWT_SECRET` | Secreto del paso 2 (32 caracteres o más) | Sí: sin ella no arranca |
| `JWT_EXPIRES_IN` | 30m | No |
| `BCRYPT_ROUNDS` | 10 | No |
| `ZONA_HORARIA` | America/El_Salvador | No (valor por defecto) |
| `FACTOR_REPOSICION` | 3 | No |
| `PGSSL`, `PGSSL_CA` | Con Supabase | Según proveedor |
| `TRUST_PROXY` | 1 | No (por defecto en producción) |
| `PORT` | 3000 | No |

Al arrancar, el contenedor aplica las migraciones pendientes (`src/db/migrate.js`) y luego inicia el servidor. Si la migración falla, el contenedor no arranca: revise los registros (logs).

# 6. Problemas frecuentes

| Síntoma en los registros | Causa | Solución |
|---|---|---|
| Error de `JWT_SECRET` al arrancar | Falta la variable o es corta | Definirla con 32 caracteres o más. |
| self-signed certificate in certificate chain | Supabase con `sslmode=require` sin su CA | `PGSSL=true` con `PGSSL_CA`. |
| no pg_hba.conf entry … no encryption | El proveedor exige SSL | Agregar `?sslmode=require` o `PGSSL=true`. |
| password authentication failed | Usuario o contraseña de la URL | Copiar de nuevo la cadena; codificar @ # / como %40 %23 %2F. |
| ENOTFOUND / ETIMEDOUT | Host mal copiado, solo IPv6 o base de datos pausada | Revisar el host; en Supabase usar el pooler; despertar la base de datos. |
| Primera petición lenta o 503 | Base de datos gratuita dormida | Repetir; despertarla antes de la demostración. |
| Todos reciben 429 al iniciar sesión | trust proxy desactivado | No usar `TRUST_PROXY=false` en Northflank. |
| Fechas corridas 6 horas | `ZONA_HORARIA` distinta | Usar America/El_Salvador. |
| `db:reset` se niega a correr | La base es remota (Supabase) | Es intencional: confirme con `npm run db:reset -- --confirmar`. |

# 7. Verificación del despliegue

Desde la computadora de desarrollo, con un usuario Administrador de producción (el script solo lee, no cambia datos):

```
$env:SICAF_USUARIO = "admin"
$env:SICAF_PASSWORD = "..."
npm run verificar:despliegue -- https://p01--sicaf-itca--khv67vjys7xx.code.run `
  --guardar "03_evidencias/Semana 5/TC-34/verificacion.md"
```

Comprueba que la API y la base de datos estén en línea, la interfaz web, el login en producción, la cookie Secure y HttpOnly, HSTS, que cada módulo responda, listados en 2 s o menos y PDF o Excel en 5 s o menos.

## 7.1 Resultado registrado (25/11/2026)

| Caso | Verificación | Resultado |
|---|---|---|
| TC-34 | API, interfaz web, HSTS y todos los módulos | Aprobado |
| TC-35 | Base de datos conectada y login de Administrador con cookie segura | Aprobado |
| TC-38 | Listados en 2 s o menos | Aprobado: entre 124 y 150 ms |
| TC-39 | Reportes en 5 s o menos | Aprobado: PDF del kardex 318 ms; Excel de producción 844 ms |

Después, en la dirección publicada y a mano: TC-36 (flujo completo), TC-37 (regresión de TC-01, TC-15, TC-22 y TC-30), pruebas en Chrome, Firefox y Edge (RNF-05) y TC-40 (UAT con la encargada y acta firmada).

# 8. Respaldo y vuelta atrás

Haga un respaldo antes de la UAT, antes de una migración nueva y antes de cualquier cambio importante de datos. Requiere las herramientas cliente de PostgreSQL (`pg_dump`, `pg_restore`); el comando las busca en `C:\Program Files\PostgreSQL\<versión>\bin` o en la carpeta indicada en `PG_BIN`.

```
npm run db:respaldo
```

Guarda la estructura y los datos del esquema `public` en un archivo `respaldo-sicaf-AAAA-MM-DD_HHMM.dump` dentro de la carpeta `RESPALDO_DIR` del `.env` (si no se define, `Documents\Respaldos-SICAF`). No modifica la base de datos y nunca sobrescribe un respaldo anterior.

Los comandos `pg_restore` de abajo se escriben a mano en PowerShell, y antes hay que preparar dos cosas:

- **Que Windows encuentre `pg_restore`.** El instalador de PostgreSQL no lo agrega al PATH: si PowerShell responde «pg_restore no se reconoce como nombre de un cmdlet», agréguelo para esa ventana con `$env:Path += ";C:\Program Files\PostgreSQL\<versión>\bin"`, o escriba la ruta completa del programa (`& "C:\Program Files\PostgreSQL\<versión>\bin\pg_restore.exe" ...`).
- **Estar en la carpeta del respaldo.** El comando usa solo el nombre del archivo, así que primero entre a la carpeta `RESPALDO_DIR` con `cd`, o escriba la ruta completa del archivo entre comillas.

**Revisar un respaldo** (solo lee el archivo; deben aparecer las 12 tablas):

```
pg_restore --list "respaldo-sicaf-AAAA-MM-DD_HHMM.dump"
```

**Restaurar producción** (la base vuelve al momento del respaldo). Son dos comandos: el primero arma la lista de lo que se va a restaurar y el segundo restaura.

```
pg_restore --list "respaldo-sicaf-AAAA-MM-DD_HHMM.dump" | Select-String -NotMatch -Pattern 'rls_auto_enable', ' SCHEMA - public' | ForEach-Object Line | Set-Content lista-restaurar.txt
pg_restore --use-list=lista-restaurar.txt --dbname="postgresql://...?sslmode=require" --clean --if-exists --no-owner --no-privileges --single-transaction "respaldo-sicaf-AAAA-MM-DD_HHMM.dump"
```

La lista hace falta en Supabase. Supabase crea en el esquema `public` una función propia, `rls_auto_enable()`, de la que depende uno de sus disparadores internos (`ensure_rls`). El respaldo la incluye, y al restaurar sin lista `--clean` intenta borrarla junto con el esquema y falla con «cannot drop function public.rls_auto_enable() because other objects depend on it». La lista deja fuera esa función y el esquema `public`, que ya existen y no son del sistema: se restauran todas las tablas y sus datos, y lo de Supabase queda como está.

En `--dbname` va la misma cadena de `DATABASE_URL` del `.env`, con `?sslmode=require` al final (Supabase solo acepta conexiones cifradas). Con `--single-transaction` todo se aplica de una vez: si algo falla, la base queda exactamente como estaba, nunca restaurada a medias. Si al terminar no muestra mensajes, la restauración salió bien; `lista-restaurar.txt` se puede borrar después.

> **Prueba en producción (7 de diciembre de 2026):** se tomó un respaldo a las 8:45 y después se registró una salida de prueba de Tomate (22.5 lb). Al restaurar con los dos comandos de arriba, la salida desapareció del kardex: la base volvió a los 18 movimientos del respaldo, con los mismos 4 usuarios, 6 insumos, 2 recetas, 3 producciones, 4 mermas y 1 requisición. Los objetos de Supabase siguieron en su lugar y `npm run verificar:despliegue` terminó con «todo correcto».

> **Atención:** al restaurar se pierde todo lo registrado después del respaldo. Si hay datos nuevos que quiera conservar, haga antes otro respaldo. Los respaldos contienen datos reales y hashes de contraseñas: guárdelos fuera del repositorio.

Si el despliegue falla el día de la demostración: en Northflank, vuelva a desplegar el último build que funcionaba; como plan B, quite `DATABASE_URL` del `.env` y ejecute `npm run dev` con la base de datos local.
