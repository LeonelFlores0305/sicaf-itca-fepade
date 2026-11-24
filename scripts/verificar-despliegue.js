// Verificación de un despliegue de SICAF (Sprint 5): TC-34, TC-35 y medición de TC-38 / TC-39.
//
//   SICAF_USUARIO=admin SICAF_PASSWORD=... node scripts/verificar-despliegue.js https://sicaf.ejemplo.com
//   ... --guardar "03_evidencias/Semana 5/TC-34/verificacion.md"   (además, guarda la evidencia)
//
// Solo hace peticiones GET (más el login): no crea, cambia ni borra datos de producción.
// Las credenciales van por variables de entorno para que no queden en el historial ni en el código.
// Sale con código 1 si algo falla, para poder usarlo en un pipeline.
const fs = require('fs');
const path = require('path');

const LIMITE_LISTADO_MS = 2000; // RNF-02, TC-38
const LIMITE_ARCHIVO_MS = 5000; // RNF-02, TC-39

function leerArgumentos(argv) {
  const [base, ...resto] = argv;
  if (!base || !/^https?:\/\//.test(base)) {
    throw new Error('Uso: node scripts/verificar-despliegue.js <URL base, p. ej. https://sicaf.ejemplo.com> [--guardar archivo.md]');
  }
  const indice = resto.indexOf('--guardar');
  return { base: base.replace(/\/+$/, ''), guardar: indice >= 0 ? resto[indice + 1] : null };
}

function crearCliente(base) {
  let cookie = '';
  return async function pedir(ruta, { metodo = 'GET', cuerpo } = {}) {
    const inicio = performance.now();
    const respuesta = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(cuerpo && { 'content-type': 'application/json' }), ...(cookie && { cookie }) },
      body: cuerpo && JSON.stringify(cuerpo),
      redirect: 'manual',
    });
    const contenido = Buffer.from(await respuesta.arrayBuffer());
    const ms = Math.round(performance.now() - inicio);
    const setCookie = respuesta.headers.get('set-cookie');
    // La sesión se renueva en cada petición (timeout por inactividad): se usa siempre la última.
    if (setCookie?.startsWith('sicaf_sesion=')) cookie = setCookie.split(';')[0];
    return { status: respuesta.status, headers: respuesta.headers, contenido, ms, setCookie };
  };
}

const json = (r) => {
  try {
    return JSON.parse(r.contenido.toString('utf8'));
  } catch {
    return null;
  }
};

async function verificar({ base }) {
  const usuario = process.env.SICAF_USUARIO;
  const password = process.env.SICAF_PASSWORD;
  if (!usuario || !password) throw new Error('Define SICAF_USUARIO y SICAF_PASSWORD (un usuario ADMINISTRADOR) en el entorno');

  const pedir = crearCliente(base);
  const resultados = [];
  const registrar = (caso, descripcion, ok, detalle) => resultados.push({ caso, descripcion, ok, detalle });
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.ZONA_HORARIA || 'America/El_Salvador' }).format(new Date());

  // Primera petición aparte: en planes gratuitos la BD puede estar "dormida" (arranque en frío).
  const despertar = await pedir('/api/health/bd');
  registrar('—', 'Primera petición (BD despierta)', despertar.status === 200, `${despertar.status} en ${despertar.ms} ms`);

  const salud = await pedir('/api/health');
  registrar('TC-34', 'API en línea (/api/health)', salud.status === 200, `${salud.status} en ${salud.ms} ms`);
  const saludBd = await pedir('/api/health/bd');
  registrar('TC-35', 'BD conectada (/api/health/bd)', saludBd.status === 200, `${saludBd.status} en ${saludBd.ms} ms`);

  const portada = await pedir('/');
  registrar('TC-34', 'Interfaz web (/)', portada.status === 200 && /text\/html/.test(portada.headers.get('content-type') ?? ''), `${portada.status}`);

  // TC-35: login en producción.
  const login = await pedir('/api/auth/login', { metodo: 'POST', cuerpo: { username: usuario, password } });
  const sesion = json(login);
  registrar('TC-35', `Login de ${usuario}`, login.status === 200 && sesion?.usuario?.rol === 'ADMINISTRADOR', `${login.status} ${sesion?.usuario?.rol ?? sesion?.error?.code ?? ''}`);
  if (login.status !== 200) return resultados;

  if (base.startsWith('https://')) {
    const atributos = (login.setCookie ?? '').toLowerCase();
    registrar('TC-35', 'Cookie de sesión Secure + HttpOnly', atributos.includes('secure') && atributos.includes('httponly'), login.setCookie ? 'presente' : 'sin cookie');
    registrar('TC-34', 'HSTS (Strict-Transport-Security)', Boolean(salud.headers.get('strict-transport-security')), salud.headers.get('strict-transport-security') ?? 'ausente');
  }

  // TC-34: cada módulo responde. TC-38: los listados en ≤ 2 s.
  const modulos = [
    ['/api/auth/me', 'Sesión'],
    ['/api/dashboard', 'Panel (RF-14)'],
    ['/api/productos', 'Insumos (RF-03)', true],
    ['/api/inventario', 'Inventario (RF-04, RF-05)', true],
    ['/api/inventario/alertas', 'Alertas de stock (RF-05)', true],
    ['/api/recetas', 'Recetas (RF-06)', true],
    ['/api/produccion', 'Producción del día (RF-07)', true],
    [`/api/mermas?desde=${hoy}&hasta=${hoy}`, 'Mermas (RF-10)', true],
    [`/api/reportes/inventario?desde=${hoy}&hasta=${hoy}`, 'Reporte de inventario (RF-11)'],
    ['/api/compras/proveedores', 'Proveedores (RF-13)', true],
    ['/api/compras/requisiciones', 'Requisiciones (RF-13)', true],
    ['/api/usuarios', 'Usuarios (RF-02)', true],
  ];
  let productos = [];
  for (const [ruta, nombre, esListado] of modulos) {
    const r = await pedir(ruta);
    if (ruta === '/api/productos') productos = json(r)?.productos ?? [];
    registrar('TC-34', nombre, r.status === 200, `${r.status} en ${r.ms} ms`);
    if (esListado) registrar('TC-38', `${nombre} en ≤ 2 s`, r.status === 200 && r.ms <= LIMITE_LISTADO_MS, `${r.ms} ms`);
  }

  // TC-39: PDF y Excel en ≤ 5 s (con el insumo de más movimientos que haya: el primero del listado).
  if (productos.length) {
    const kardex = await pedir(`/api/inventario/kardex/${productos[0].id}`);
    registrar('TC-34', `Kardex de ${productos[0].nombre} (RF-04)`, kardex.status === 200, `${kardex.status} en ${kardex.ms} ms`);
    const pdf = await pedir(`/api/reportes/kardex?producto_id=${productos[0].id}&desde=${hoy}&hasta=${hoy}&formato=pdf`);
    const esPdf = pdf.contenido.subarray(0, 5).toString() === '%PDF-';
    registrar('TC-39', 'PDF del kardex en ≤ 5 s (RF-12)', pdf.status === 200 && esPdf && pdf.ms <= LIMITE_ARCHIVO_MS, `${pdf.status}, ${pdf.contenido.length} bytes, ${pdf.ms} ms`);
  }
  const excel = await pedir(`/api/reportes/produccion?desde=${hoy}&hasta=${hoy}&formato=xlsx`);
  const esXlsx = excel.contenido.subarray(0, 2).toString() === 'PK';
  registrar('TC-39', 'Excel de producción en ≤ 5 s (RF-12)', excel.status === 200 && esXlsx && excel.ms <= LIMITE_ARCHIVO_MS, `${excel.status}, ${excel.contenido.length} bytes, ${excel.ms} ms`);

  await pedir('/api/auth/logout', { metodo: 'POST' });
  return resultados;
}

function comoMarkdown(base, resultados) {
  const fecha = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const filas = resultados.map((r) => `| ${r.caso} | ${r.descripcion} | ${r.ok ? '✅' : '❌'} | ${r.detalle} |`);
  const fallos = resultados.filter((r) => !r.ok).length;
  return [
    `# Verificación del despliegue — ${base}`,
    '',
    `Fecha (UTC): ${fecha} · Resultado: ${fallos ? `${fallos} verificación(es) fallida(s)` : 'todo correcto'}`,
    '',
    '| Caso | Verificación | Resultado | Detalle |',
    '| --- | --- | --- | --- |',
    ...filas,
    '',
  ].join('\n');
}

if (require.main === module) {
  (async () => {
    const opciones = leerArgumentos(process.argv.slice(2));
    const resultados = await verificar(opciones);
    console.table(resultados.map(({ caso, descripcion, ok, detalle }) => ({ caso, verificación: descripcion, ok: ok ? 'sí' : 'NO', detalle })));
    if (opciones.guardar) {
      const destino = path.resolve(opciones.guardar);
      fs.mkdirSync(path.dirname(destino), { recursive: true });
      fs.writeFileSync(destino, comoMarkdown(opciones.base, resultados));
      console.log(`Evidencia guardada en ${destino}`);
    }
    const fallos = resultados.filter((r) => !r.ok).length;
    console.log(fallos ? `${fallos} verificación(es) fallida(s)` : 'Despliegue verificado: todo correcto');
    process.exitCode = fallos ? 1 : 0;
  })().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { verificar, comoMarkdown };
