// Migración única de datos: ./data/sicaf.db (SQLite) → PostgreSQL (la BD de .env).
//
//   npm run db:migrar-sqlite                      usa ./data/sicaf.db
//   npm run db:migrar-sqlite -- --sqlite otra.db  usa otro archivo
//   npm run db:migrar-sqlite -- --simular         hace todo y verifica, pero termina con ROLLBACK
//
// Qué hace, en UNA transacción (si algo falla o no cuadra, PostgreSQL queda como estaba):
//   1. aplica las migraciones de PostgreSQL (src/db/migrations) si faltan;
//   2. exige que las tablas de destino estén vacías (no mezcla datos ni sobrescribe nada);
//   3. copia cada tabla en orden de llaves foráneas conservando los ids originales
//      (OVERRIDING SYSTEM VALUE), con 0/1 → BOOLEAN y fechas texto UTC → TIMESTAMPTZ;
//   4. ajusta cada secuencia de ids (setval) al máximo copiado: el siguiente INSERT no choca;
//   5. verifica fila por fila que lo leído en PostgreSQL es idéntico al origen, y que el kardex
//      cuadra (stock_actual = suma de movimientos, trazabilidad de mermas y producciones);
//   6. COMMIT, o ROLLBACK con --simular.
//
// El archivo SQLite se abre en solo lectura: nunca se modifica.
// Es el único punto del proyecto que todavía usa better-sqlite3. Cuando la migración esté
// verificada en producción, este script y la dependencia se pueden eliminar.
const fs = require('fs');
const path = require('path');
const { configuracionPool, consulta, una, todas, cerrar } = require('../src/db/connection');
const { enTransaccion } = require('../src/db/transaccion');
const { ejecutarMigraciones } = require('../src/db/migrate');
const { erroresDeKardex } = require('../src/db/verificacionKardex');

const RAIZ = path.resolve(__dirname, '..');
const MIGRACIONES_SQLITE = [
  '001_usuarios.sql',
  '002_productos.sql',
  '003_stock_inicial.sql',
  '004_inventario_recetas.sql',
  '005_produccion_desviacion.sql',
  '006_mermas.sql',
  '007_compras.sql',
];

// Orden de llaves foráneas: cada tabla después de las que referencia.
// booleanos: columnas 0/1 en SQLite. fechas: texto 'AAAA-MM-DD HH:MM:SS' en UTC (CURRENT_TIMESTAMP).
const TABLAS = [
  { nombre: 'usuarios', columnas: ['id', 'username', 'password_hash', 'rol', 'activo', 'creado_en'], booleanos: ['activo'], fechas: ['creado_en'] },
  {
    nombre: 'productos',
    columnas: ['id', 'nombre', 'unidad', 'familia', 'stock_actual', 'stock_minimo', 'activo', 'creado_en', 'stock_inicial'],
    booleanos: ['activo'],
    fechas: ['creado_en'],
  },
  { nombre: 'proveedores', columnas: ['id', 'nombre', 'activo', 'creado_en'], booleanos: ['activo'], fechas: ['creado_en'] },
  { nombre: 'recetas', columnas: ['id', 'nombre', 'activa', 'creado_en'], booleanos: ['activa'], fechas: ['creado_en'] },
  { nombre: 'receta_ingredientes', columnas: ['id', 'receta_id', 'producto_id', 'cantidad_por_porcion'] },
  { nombre: 'producciones', columnas: ['id', 'receta_id', 'porciones', 'usuario_id', 'fecha'], fechas: ['fecha'] },
  {
    nombre: 'produccion_detalle',
    columnas: ['id', 'produccion_id', 'producto_id', 'cantidad_teorica', 'cantidad_real', 'diferencia', 'desviacion_pct'],
  },
  { nombre: 'mermas', columnas: ['id', 'producto_id', 'tipo', 'cantidad', 'motivo', 'usuario_id', 'fecha'], fechas: ['fecha'] },
  {
    nombre: 'movimientos_inventario',
    columnas: [
      'id',
      'producto_id',
      'tipo',
      'sentido',
      'cantidad',
      'saldo_resultante',
      'referencia_tipo',
      'referencia_id',
      'observacion',
      'usuario_id',
      'fecha',
    ],
    fechas: ['fecha'],
  },
  {
    nombre: 'requisiciones',
    columnas: ['id', 'correlativo', 'numero_orden', 'proveedor_id', 'tipo', 'familia', 'factor_reposicion', 'usuario_id', 'fecha'],
    fechas: ['fecha'],
  },
  {
    nombre: 'requisicion_detalle',
    columnas: ['id', 'requisicion_id', 'producto_id', 'stock_actual', 'stock_minimo', 'cantidad_sugerida'],
  },
];

const FILAS_POR_LOTE = 500;
const FORMATO_FECHA_SQLITE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

function leerArgumentos(argv) {
  const opciones = { sqlite: process.env.SQLITE_PATH || './data/sicaf.db', simular: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--simular') opciones.simular = true;
    else if (argv[i] === '--sqlite') opciones.sqlite = argv[(i += 1)];
    else throw new Error(`Argumento desconocido: ${argv[i]}`);
  }
  opciones.sqlite = path.resolve(RAIZ, opciones.sqlite);
  return opciones;
}

function abrirSqlite(ruta) {
  if (!fs.existsSync(ruta)) throw new Error(`No existe la BD SQLite: ${ruta}`);
  // Solo aquí: better-sqlite3 es dependencia de desarrollo y no se instala en producción. El script
  // se ejecuta desde una máquina de desarrollo, con DATABASE_URL apuntando a la BD de destino.
  let Database;
  try {
    Database = require('better-sqlite3');
  } catch {
    throw new Error('Falta better-sqlite3: ejecuta npm install (con dependencias de desarrollo) en tu máquina y vuelve a intentarlo');
  }
  const origen = new Database(ruta, { readonly: true, fileMustExist: true });
  const aplicadas = new Set(origen.prepare('SELECT nombre FROM schema_migrations').all().map((f) => f.nombre));
  const faltan = MIGRACIONES_SQLITE.filter((m) => !aplicadas.has(m));
  if (faltan.length) {
    origen.close();
    throw new Error(`La BD SQLite no tiene todas sus migraciones (faltan ${faltan.join(', ')}): ejecútalas antes de migrar`);
  }
  return origen;
}

// Fila de SQLite → valores para PostgreSQL, en el orden de `columnas`.
function convertirFila(tabla, fila) {
  return tabla.columnas.map((columna) => {
    const valor = fila[columna];
    if (valor === null || valor === undefined) return null;
    if (tabla.booleanos?.includes(columna)) {
      if (valor !== 0 && valor !== 1) throw new Error(`${tabla.nombre}.${columna} id ${fila.id}: se esperaba 0 o 1, hay ${valor}`);
      return valor === 1;
    }
    if (tabla.fechas?.includes(columna)) {
      if (!FORMATO_FECHA_SQLITE.test(valor)) throw new Error(`${tabla.nombre}.${columna} id ${fila.id}: fecha con formato inesperado "${valor}"`);
      return `${valor.replace(' ', 'T')}Z`; // UTC explícito: no depende de la zona de la sesión
    }
    return valor;
  });
}

// Forma comparable de una fila: la de origen ya convertida y la leída de PostgreSQL deben coincidir.
// Las fechas se comparan como el texto 'AAAA-MM-DD HH:MM:SS' en UTC que devuelve la conexión.
function normalizarDestino(tabla, fila) {
  return tabla.columnas.map((columna) => fila[columna] ?? null);
}
function normalizarOrigen(tabla, fila) {
  return convertirFila(tabla, fila).map((valor, i) =>
    tabla.fechas?.includes(tabla.columnas[i]) && valor !== null ? valor.slice(0, 19).replace('T', ' ') : valor
  );
}

async function exigirDestinoVacio() {
  const conDatos = [];
  for (const { nombre } of TABLAS) {
    const { n } = await una(`SELECT COUNT(*) AS n FROM ${nombre}`);
    if (n > 0) conDatos.push(`${nombre} (${n})`);
  }
  if (conDatos.length) {
    throw new Error(
      `PostgreSQL ya tiene datos en: ${conDatos.join(', ')}. La migración solo corre sobre tablas vacías ` +
        '(p. ej. una BD recién creada, o después de npm run db:reset y de vaciar las tablas). No se cambió nada.'
    );
  }
}

async function copiarTabla(origen, tabla) {
  const filas = origen.prepare(`SELECT ${tabla.columnas.join(', ')} FROM ${tabla.nombre} ORDER BY id`).all();
  for (let inicio = 0; inicio < filas.length; inicio += FILAS_POR_LOTE) {
    const lote = filas.slice(inicio, inicio + FILAS_POR_LOTE);
    const parametros = [];
    const tuplas = lote.map((fila) => {
      const valores = convertirFila(tabla, fila);
      const marcadores = valores.map((valor) => {
        parametros.push(valor);
        return `$${parametros.length}`;
      });
      return `(${marcadores.join(', ')})`;
    });
    await consulta(
      `INSERT INTO ${tabla.nombre} (${tabla.columnas.join(', ')}) OVERRIDING SYSTEM VALUE VALUES ${tuplas.join(', ')}`,
      parametros
    );
  }
  return filas;
}

// Tras insertar con ids explícitos la secuencia sigue en 1: se lleva al máximo copiado.
// Tabla vacía: setval(…, 1, false) deja el próximo id en 1.
async function ajustarSecuencia(nombre) {
  const { maximo } = await una(`SELECT MAX(id) AS maximo FROM ${nombre}`);
  await consulta("SELECT setval(pg_get_serial_sequence($1, 'id'), $2, $3)", [nombre, maximo ?? 1, maximo !== null]);
  return (maximo ?? 0) + 1;
}

async function verificarTabla(tabla, filasOrigen) {
  const destino = await todas(`SELECT ${tabla.columnas.join(', ')} FROM ${tabla.nombre} ORDER BY id`);
  if (destino.length !== filasOrigen.length) {
    throw new Error(`${tabla.nombre}: SQLite tiene ${filasOrigen.length} filas y PostgreSQL ${destino.length}`);
  }
  destino.forEach((fila, i) => {
    const esperado = JSON.stringify(normalizarOrigen(tabla, filasOrigen[i]));
    const obtenido = JSON.stringify(normalizarDestino(tabla, fila));
    if (esperado !== obtenido) throw new Error(`${tabla.nombre} id ${fila.id}: difiere del origen\n  SQLite:     ${esperado}\n  PostgreSQL: ${obtenido}`);
  });
}

function nombreBdDestino() {
  const { database, connectionString, host, port } = configuracionPool();
  if (connectionString) {
    const url = new URL(connectionString);
    return `${url.pathname.slice(1)} en ${url.hostname}:${url.port || 5432}`;
  }
  return `${database} en ${host}:${port}`;
}

class SimulacionTerminada extends Error {}

async function migrar({ sqlite, simular }) {
  const origen = abrirSqlite(sqlite);
  console.log(`Origen:  ${path.relative(RAIZ, sqlite) || sqlite} (solo lectura)`);
  console.log(`Destino: ${nombreBdDestino()}`);

  try {
    const aplicadas = await ejecutarMigraciones();
    if (aplicadas.length) console.log(`Migraciones de PostgreSQL aplicadas: ${aplicadas.join(', ')}`);

    const informe = [];
    await enTransaccion(async () => {
      await exigirDestinoVacio();

      for (const tabla of TABLAS) {
        const filas = await copiarTabla(origen, tabla);
        const siguienteId = await ajustarSecuencia(tabla.nombre);
        await verificarTabla(tabla, filas);
        informe.push({ tabla: tabla.nombre, filas: filas.length, siguiente_id: siguienteId });
      }

      const errores = await erroresDeKardex();
      if (errores.length) throw new Error(`El kardex migrado no cuadra:\n  - ${errores.join('\n  - ')}`);

      console.table(informe);
      console.log('Verificación: todas las filas son idénticas al origen y el kardex cuadra.');
      if (simular) throw new SimulacionTerminada();
    });
    console.log('Migración confirmada (COMMIT).');
  } catch (error) {
    if (error instanceof SimulacionTerminada) {
      console.log('Simulación: se hizo ROLLBACK, PostgreSQL quedó como estaba.');
      return;
    }
    throw error;
  } finally {
    origen.close();
  }
}

module.exports = { migrar, TABLAS, convertirFila };

if (require.main === module) {
  Promise.resolve()
    .then(() => migrar(leerArgumentos(process.argv.slice(2))))
    .catch((error) => {
      console.error(`Migración cancelada (ROLLBACK): ${error.message}`);
      process.exitCode = 1;
    })
    .finally(cerrar);
}
