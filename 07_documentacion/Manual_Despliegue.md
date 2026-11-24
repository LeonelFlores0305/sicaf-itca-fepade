# Manual de despliegue de SICAF

Cubre RNF-07 (despliegue reproducible con `.env` documentado) y prepara TC-34 a TC-39.
Arquitectura: **Northflank** (contenedor Docker con la API y la interfaz web) + **PostgreSQL administrado** (Neon o Supabase).

> Las pantallas de Neon, Supabase y Northflank cambian con frecuencia: los nombres de menús de este manual son orientativos. Lo importante son los valores que se configuran.

---

## 0. Antes de empezar (en tu máquina)

1. Rama al día y pruebas en verde:
   ```bash
   git checkout main
   git merge feat/migracion-postgres
   npm install
   npm test
   ```
2. Sube la rama `main` a GitHub (`git push`): Northflank construye desde el repositorio.
3. Genera un `JWT_SECRET` para producción (distinto del de desarrollo) y guárdalo en un lugar seguro:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
4. Ten a mano el `Dockerfile` de la raíz: es lo que Northflank construye.

---

## 1. Base de datos

### Opción recomendada: Neon

Neon usa certificados de una autoridad pública, así que el SSL funciona sin pasos extra.

1. Crea un proyecto. **Región: la misma (o la más cercana) que la del servicio de Northflank**: la latencia entre ambos se suma a cada consulta (TC-38, TC-39).
2. Crea la base de datos `sicaf`.
3. Copia la cadena de conexión **directa** (el host *sin* `-pooler`). La app ya tiene su propio pool de conexiones.
   Debe terminar en `?sslmode=require`:
   ```
   postgresql://USUARIO:CONTRASEÑA@ep-xxxx.REGION.aws.neon.tech/sicaf?sslmode=require
   ```
   También funciona la del pooler (`-pooler`): la app no depende de la zona horaria de la sesión.

### Alternativa: Supabase

1. Crea un proyecto en la región más cercana a Northflank.
2. Usa la cadena del **pooler en modo sesión** (*Session pooler*, puerto 5432). La conexión directa (`db.xxxx.supabase.co`) puede ser solo IPv6 y no funcionar desde todas las plataformas.
3. Supabase firma sus certificados con **su propia autoridad**. Descarga el certificado raíz (sección de SSL de la configuración de la base de datos) y configura:
   ```
   DATABASE_URL=postgresql://postgres.xxxx:CONTRASEÑA@aws-0-REGION.pooler.supabase.com:5432/postgres
   PGSSL=true
   PGSSL_CA=-----BEGIN CERTIFICATE-----\nMIID...\n-----END CERTIFICATE-----
   ```
   (`PGSSL_CA` en una sola línea, con `\n` donde van los saltos de línea.)
   Último recurso si no consigues el certificado: `PGSSL_REJECT_UNAUTHORIZED=false` (cifra la conexión, pero no verifica el servidor).

> ⚠️ Con `?sslmode=require` en la URL, el driver `pg` **verifica el certificado** (lo trata como `verify-full`). Con Supabase sin su CA eso falla con *"self-signed certificate in certificate chain"*. Por eso con Supabase se usa `PGSSL=true` + `PGSSL_CA`.

### Plan gratuito: qué esperar

- Neon suspende la base de datos tras unos minutos sin uso; Supabase pausa proyectos sin actividad durante días. La primera petición puede tardar varios segundos.
- **Antes de la demo, la UAT y las mediciones de TC-38 / TC-39**: abre la app o ejecuta el paso 5 una vez para "despertarla".

---

## 2. Cargar el esquema y los datos (desde tu máquina)

Las migraciones también se aplican solas al arrancar el contenedor, pero los datos se cargan desde tu máquina.
Usa una terminal con la `DATABASE_URL` de producción **solo para estos comandos** (no la guardes en `.env`):

PowerShell:
```powershell
$env:DATABASE_URL = "postgresql://...?sslmode=require"   # (y $env:PGSSL / $env:PGSSL_CA si es Supabase)
npm run db:migrate
```

Luego **una** de estas dos:

- **Datos reales de la versión SQLite** (`data/sicaf.db`):
  ```powershell
  npm run db:migrar-sqlite -- --simular   # verifica y deshace
  npm run db:migrar-sqlite                # copia y confirma
  ```
- **Datos de demostración** (usuarios `admin`, `bodega`, `cocina`, `caja`):
  ```powershell
  npm run db:seed
  ```

> ⚠️ Si usas el seed en producción, **cambia las contraseñas de demostración** antes de dar acceso a la cafetería: son públicas en `src/db/seed.js`.

Al terminar, cierra esa terminal (o `Remove-Item Env:DATABASE_URL`) para no apuntar a producción por accidente.
**Nunca** ejecutes `npm run db:reset` contra producción (borra todo; el script se niega si `NODE_ENV=production`, pero no dependas de eso).

---

## 3. Servicio en Northflank

1. Crea un servicio que construya y despliegue desde el repositorio de GitHub, rama `main`.
2. Tipo de build: **Dockerfile** (ruta `/Dockerfile`, contexto `/`).
3. Puerto: **3000**, protocolo HTTP, **público** (Northflank pone HTTPS delante).
4. Health check (si lo ofrece): HTTP `GET /api/health/bd`, puerto 3000. Responde 200 si la API y la BD están bien, y 503 si la BD no contesta.
5. Recursos: el plan más pequeño basta (SICAF es liviano).
6. Variables de entorno (como secretos del servicio, **no** en el repositorio):

| Variable | Valor | Obligatoria |
| --- | --- | --- |
| `NODE_ENV` | `production` | Sí (ya viene en el `Dockerfile`) |
| `DATABASE_URL` | La cadena del paso 1 | Sí |
| `JWT_SECRET` | El secreto del paso 0 (≥ 32 caracteres) | Sí: sin ella la app no arranca |
| `JWT_EXPIRES_IN` | `30m` | No (por defecto 30m) |
| `BCRYPT_ROUNDS` | `10` | No |
| `ZONA_HORARIA` | `America/El_Salvador` | No (es el valor por defecto) |
| `FACTOR_REPOSICION` | `3` | No |
| `PGSSL`, `PGSSL_CA` | Solo con Supabase (paso 1) | Según proveedor |
| `TRUST_PROXY` | `1` | No: es el valor por defecto en producción |
| `PORT` | `3000` | No |

Qué hace el contenedor al arrancar: aplica las migraciones pendientes (`src/db/migrate.js`) y luego inicia el servidor. Si la migración falla, el contenedor no arranca (revisa los logs).

---

## 4. Problemas frecuentes

| Síntoma (en los logs) | Causa | Solución |
| --- | --- | --- |
| `JWT_SECRET ...` al arrancar | Falta la variable o es corta | Defínela (≥ 32 caracteres) |
| `self-signed certificate in certificate chain` | Supabase con `sslmode=require` sin su CA | `PGSSL=true` + `PGSSL_CA` (paso 1) |
| `no pg_hba.conf entry ... no encryption` | El proveedor exige SSL | Agrega `?sslmode=require` o `PGSSL=true` |
| `password authentication failed` | Usuario/contraseña de la URL | Copia de nuevo la cadena del panel; caracteres como `@ # /` en la contraseña deben ir codificados (`%40 %23 %2F`) |
| `ENOTFOUND` / `ETIMEDOUT` | Host mal copiado, conexión solo IPv6, BD pausada | Revisa el host; en Supabase usa el pooler; despierta la BD |
| `unsupported startup parameter: options` | Un pooler que no acepta parámetros | No se envían con `DATABASE_URL`; si forzaste `PGSESION_UTC=true`, quítalo |
| Primera petición muy lenta o 503 | BD gratuita dormida | Normal en plan gratuito: repite; despiértala antes de la demo |
| Login bloquea (429) a todos a la vez | `trust proxy` desactivado | No pongas `TRUST_PROXY=false` en Northflank |
| Fechas u horarios corridos 6 h | `ZONA_HORARIA` distinta | `ZONA_HORARIA=America/El_Salvador` |

---

## 5. Verificar el despliegue (TC-34, TC-35, TC-38, TC-39)

Desde tu máquina, con un usuario ADMINISTRADOR de producción (solo hace lecturas, no cambia datos):

PowerShell:
```powershell
$env:SICAF_USUARIO = "admin"
$env:SICAF_PASSWORD = "..."
npm run verificar:despliegue -- https://TU-URL.northflank.app --guardar "03_evidencias/Semana 5/TC-34/verificacion.md"
```

Comprueba: API y BD en línea, interfaz web, login en producción, cookie `Secure` + `HttpOnly`, HSTS, que cada módulo responda, listados en ≤ 2 s y PDF / Excel en ≤ 5 s.
La primera línea ("BD despierta") mide el arranque en frío y no cuenta para TC-38.
Guarda el archivo generado como evidencia, junto con capturas de la app en **Chrome, Firefox y Edge** (RNF-05).

Luego, en la URL desplegada, a mano:
- **TC-36**: el flujo completo (requisición → entrada → producción → merma → reporte). Automatizado en local en `tests/sprint5`.
- **TC-37**: regresión de TC-01, TC-15, TC-22 y TC-30. Automatizada en `tests/regresion`; en producción, repetir a mano y capturar.
- **TC-40**: UAT guiada con la encargada (cronometrar: ≤ 3 min por operación, RNF-01) y acta firmada.

---

## 6. Respaldo y vuelta atrás

**Respaldo antes de la UAT** (y antes de cualquier cambio de datos importante). Necesitas las herramientas cliente de PostgreSQL (`pg_dump`, incluidas en la instalación de PostgreSQL):
```powershell
pg_dump --dbname="postgresql://...?sslmode=require" --format=custom --file="respaldo-sicaf-AAAA-MM-DD.dump"
```
Restaurar en una BD vacía:
```powershell
pg_restore --dbname="postgresql://..." --no-owner "respaldo-sicaf-AAAA-MM-DD.dump"
```
Los respaldos contienen datos reales y hashes de contraseñas: no los subas al repositorio.

**Si el despliegue falla el día de la demo**: plan B en local.
```bash
npm run dev     # con el .env local apuntando a la BD sicaf local
```
Y en Northflank, vuelve a desplegar el último build que funcionaba.

---

## 7. Lista de verificación final

- [ ] `npm test` en verde en `main`.
- [ ] BD creada en la misma región que Northflank; `npm run db:migrate` aplicado.
- [ ] Datos cargados (`db:migrar-sqlite` o `db:seed`) y contraseñas de demostración cambiadas.
- [ ] Servicio en Northflank con las variables del paso 3; health check en `/api/health/bd`.
- [ ] `npm run verificar:despliegue` sin fallos; evidencia guardada en `03_evidencias/Semana 5`.
- [ ] Capturas en Chrome, Firefox y Edge.
- [ ] Respaldo (`pg_dump`) antes de la UAT.
- [ ] BD "despertada" justo antes de la demo.
