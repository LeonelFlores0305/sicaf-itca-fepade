// Respalda con pg_dump la BD configurada en .env (DATABASE_URL o las variables PG*): estructura y
// datos del esquema public, en formato custom, fuera del repositorio. No modifica la base.
// Uso: npm run db:respaldo
//   RESPALDO_DIR  carpeta destino (por defecto %USERPROFILE%\Documents\Respaldos-SICAF)
//   PG_BIN        carpeta de pg_dump (por defecto se busca en C:\Program Files\PostgreSQL\<versión>\bin)
require('dotenv').config({ quiet: true });
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function buscarPgDump() {
  const exe = process.platform === 'win32' ? 'pg_dump.exe' : 'pg_dump';
  if (process.env.PG_BIN) return path.join(process.env.PG_BIN, exe);
  const base = 'C:\\Program Files\\PostgreSQL';
  if (process.platform === 'win32' && fs.existsSync(base)) {
    // La versión más alta instalada: pg_dump debe ser igual o más nuevo que el servidor.
    const versiones = fs.readdirSync(base).filter((v) => /^\d+$/.test(v)).sort((a, b) => b - a);
    for (const v of versiones) {
      const ruta = path.join(base, v, 'bin', exe);
      if (fs.existsSync(ruta)) return ruta;
    }
  }
  return exe; // que lo resuelva el PATH
}

// Cadena para pg_dump. pg_dump es libpq: sslmode=require cifra sin verificar el certificado, lo que
// funciona con Supabase. Si la URL no trae sslmode y no es local, se agrega require.
function cadenaConexion(entorno = process.env) {
  if (entorno.DATABASE_URL) {
    const url = new URL(entorno.DATABASE_URL);
    const local = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
    if (!url.searchParams.has('sslmode') && !local) url.searchParams.set('sslmode', 'require');
    return url.toString();
  }
  const usuario = encodeURIComponent(entorno.PGUSER || 'postgres');
  const clave = entorno.PGPASSWORD ? `:${encodeURIComponent(entorno.PGPASSWORD)}` : '';
  return `postgresql://${usuario}${clave}@${entorno.PGHOST || 'localhost'}:${entorno.PGPORT || 5432}/${entorno.PGDATABASE}`;
}

function marcaDeTiempo(fecha = new Date()) {
  const d = (n) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${d(fecha.getMonth() + 1)}-${d(fecha.getDate())}_${d(fecha.getHours())}${d(fecha.getMinutes())}`;
}

function respaldar() {
  const carpeta = process.env.RESPALDO_DIR || path.join(os.homedir(), 'Documents', 'Respaldos-SICAF');
  fs.mkdirSync(carpeta, { recursive: true });
  const cadena = cadenaConexion();
  const destino = new URL(cadena);
  const archivo = path.join(carpeta, `respaldo-sicaf-${marcaDeTiempo()}.dump`);

  console.log(`Respaldando ${destino.hostname}/${destino.pathname.slice(1)} …`);
  const resultado = spawnSync(
    buscarPgDump(),
    [`--dbname=${cadena}`, '--format=custom', '--no-owner', '--no-privileges', '--schema=public', `--file=${archivo}`],
    { stdio: 'inherit' },
  );
  if (resultado.error) throw new Error(`No se pudo ejecutar pg_dump: ${resultado.error.message}`);
  if (resultado.status !== 0) {
    fs.rmSync(archivo, { force: true });
    throw new Error(`pg_dump terminó con código ${resultado.status}. Si la base estaba dormida, vuelve a intentarlo.`);
  }
  console.log(`Respaldo creado: ${archivo} (${fs.statSync(archivo).size} bytes)`);
  return archivo;
}

module.exports = { cadenaConexion, respaldar };

if (require.main === module) {
  try {
    respaldar();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
