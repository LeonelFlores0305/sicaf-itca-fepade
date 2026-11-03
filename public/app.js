const ROLES = {
  ADMINISTRADOR: 'Administrador',
  BODEGUERO: 'Bodeguero',
  COCINERO: 'Cocinero',
  CAJERO: 'Cajero',
};

// Tinte estable por rol: identidad, no dato. Cada tema define su valor en estilos.css.
const TINTES_ROL = {
  ADMINISTRADOR: 'var(--tinte-administrador)',
  BODEGUERO: 'var(--tinte-bodeguero)',
  COCINERO: 'var(--tinte-cocinero)',
  CAJERO: 'var(--tinte-cajero)',
};

const MARCA_MENU = { lectura: 'Lectura', parcial: 'Parcial' };
const TEXTO_ACCESO = { escritura: 'Consulta y registro', lectura: 'Solo consulta', parcial: 'Consulta parcial' };

const CAMPOS_INSUMO = ['nombre', 'unidad', 'familia', 'stock_inicial', 'stock_minimo'];
// Mismos límites y mensajes que valida el backend en productoRoutes.js.
const CANTIDAD_MAXIMA = 1_000_000;
const NOMBRES_CANTIDAD = { stock_inicial: 'El stock inicial', stock_minimo: 'El stock mínimo' };
const ERROR_CONEXION = 'No se pudo conectar con el servidor. Inténtalo de nuevo.';
const SESION_EXPIRADA = 'Tu sesión expiró. Vuelve a iniciar sesión.';
const SVG_NS = 'http://www.w3.org/2000/svg';

const formatoCantidad = new Intl.NumberFormat('es-SV', { maximumFractionDigits: 4 });

const elemento = (id) => document.getElementById(id);

const vistaLogin = elemento('vista-login');
const vistaApp = elemento('vista-app');
const formLogin = elemento('form-login');
const campoUsuario = elemento('username');
const campoPassword = elemento('password');
const botonLogin = elemento('boton-login');
const botonVerClave = elemento('ver-clave');
const avisoMayusculas = elemento('aviso-mayusculas');
const avisoLogin = elemento('aviso-login');
const errorLogin = elemento('error-login');
const errorApp = elemento('error-app');
const lateral = elemento('lateral');
const menu = elemento('menu');
const hoja = elemento('hoja');
const botonAbrirMenu = elemento('abrir-menu');
const titulo = elemento('titulo-vista');
const nota = elemento('nota-vista');
const botonNuevo = elemento('boton-nuevo');
const tabla = elemento('tabla-insumos');
const filas = elemento('filas-insumos');
const estadoInsumos = elemento('estado-insumos');
const botonReintentar = elemento('boton-reintentar');
const dialogoInsumo = elemento('dialogo-insumo');
const formInsumo = elemento('form-insumo');
const botonGuardar = elemento('boton-guardar');
const errorDialogo = elemento('error-dialogo');
const campoStockInicial = elemento('campo-stock-inicial');
const notaStock = elemento('nota-stock');

const VISTAS = ['vista-dashboard', 'vista-compras', 'vista-insumos', 'vista-movimientos', 'vista-recetas', 'vista-produccion', 'vista-mermas', 'vista-reportes', 'vista-usuarios', 'vista-proximo', 'vista-sin-acceso'].map(elemento);

let usuarioActual = null;
let modulosPermitidos = new Map();
let insumoEnEdicion = null;
// Descarta respuestas de una vista que el usuario ya abandonó.
let cargaVigente = 0;

// El menú solo decide qué se muestra; el backend aplica el permiso real en cada petición.
const puedeEscribirInsumos = () => modulosPermitidos.get('productos')?.acceso === 'escritura';

function mostrarError(nodo, mensaje) {
  nodo.textContent = mensaje;
  nodo.hidden = !mensaje;
}

function crearIcono(id) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'icono');
  svg.setAttribute('aria-hidden', 'true');
  const uso = document.createElementNS(SVG_NS, 'use');
  uso.setAttribute('href', `#i-${id}`);
  svg.append(uso);
  return svg;
}

async function pedirJson(ruta, opciones) {
  const respuesta = await fetch(ruta, opciones);
  const datos = respuesta.status === 204 ? null : await respuesta.json();
  return { ok: respuesta.ok, status: respuesta.status, datos };
}

const conCuerpo = (method, cuerpo) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(cuerpo),
});

/* ---------- Inicio de sesión ---------- */

function marcarInvalidos(...campos) {
  [campoUsuario, campoPassword].forEach((campo) => {
    if (campos.includes(campo)) campo.setAttribute('aria-invalid', 'true');
    else campo.removeAttribute('aria-invalid');
  });
}

function ocultarClave() {
  campoPassword.type = 'password';
  botonVerClave.textContent = 'Mostrar';
  botonVerClave.setAttribute('aria-pressed', 'false');
  botonVerClave.setAttribute('aria-label', 'Mostrar contraseña');
}

function mostrarLogin({ aviso = '', error = '' } = {}) {
  usuarioActual = null;
  modulosPermitidos = new Map();
  cargaVigente += 1;
  cerrarMenu();
  [dialogoInsumo, dialogoReceta, dialogoConfirmar].forEach((dialogo) => dialogo.open && dialogo.close());
  document.title = 'Iniciar sesión · SICAF';
  vistaApp.hidden = true;
  vistaLogin.hidden = false;
  filas.replaceChildren();
  elemento('filas-usuarios').replaceChildren();
  ['filas-existencias', 'filas-historial', 'filas-recetas', 'receta-ingredientes', 'filas-consumo', 'filas-producciones', 'filas-detalle-produccion', 'filas-mermas', 'filas-totales-mermas', 'reporte-secciones', 'reporte-resumen'].forEach((id) => elemento(id).replaceChildren());
  existencias = [];
  recetas = [];
  insumoKardex = null;
  recetaVista = null;
  recetaProduccion = null;
  stockProduccion = new Map();
  produccionVista = null;
  insumosMerma = [];
  elemento('reporte').hidden = true;
  menu.replaceChildren();
  mostrarError(avisoLogin, aviso);
  mostrarError(errorLogin, error);
  campoUsuario.focus();
}

/* ---------- Menú dinámico ---------- */

function crearEnlaceMenu(modulo) {
  const enlace = document.createElement('a');
  enlace.className = modulo.disponible ? 'menu-enlace' : 'menu-enlace menu-pendiente';
  enlace.href = `#/${modulo.id}`;
  enlace.dataset.modulo = modulo.id;

  const etiqueta = document.createElement('span');
  etiqueta.className = 'menu-etiqueta';
  etiqueta.textContent = modulo.etiqueta;
  enlace.append(crearIcono(modulo.id), etiqueta);

  const textoMarca = modulo.disponible ? MARCA_MENU[modulo.acceso] : 'Pronto';
  if (textoMarca) {
    const marca = document.createElement('span');
    marca.className = 'menu-marca';
    marca.textContent = textoMarca;
    enlace.append(marca);
  }

  const item = document.createElement('li');
  item.append(enlace);
  return item;
}

function pintarMenu(grupos) {
  modulosPermitidos = new Map(grupos.flatMap(({ elementos }) => elementos.map((m) => [m.id, m])));

  menu.replaceChildren(
    ...grupos.map(({ grupo, elementos }) => {
      const seccion = document.createElement('div');
      seccion.className = 'menu-grupo';

      const lista = document.createElement('ul');
      lista.className = 'menu-lista';
      lista.append(...elementos.map(crearEnlaceMenu));

      if (grupo) {
        const encabezado = document.createElement('p');
        encabezado.className = 'menu-titulo';
        encabezado.id = `grupo-${grupo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()}`;
        encabezado.textContent = grupo;
        lista.setAttribute('aria-labelledby', encabezado.id);
        seccion.append(encabezado);
      }
      seccion.append(lista);
      return seccion;
    })
  );
}

function pintarCuenta(usuario) {
  const inicial = elemento('cuenta-inicial');
  inicial.textContent = usuario.username.charAt(0);
  inicial.style.setProperty('--tinte', TINTES_ROL[usuario.rol] ?? '');
  elemento('cuenta-nombre').textContent = usuario.username;
  elemento('cuenta-rol').textContent = ROLES[usuario.rol] ?? usuario.rol;
}

function marcarActivo(id) {
  menu.querySelectorAll('.menu-enlace').forEach((enlace) => {
    if (enlace.dataset.modulo === id) enlace.setAttribute('aria-current', 'page');
    else enlace.removeAttribute('aria-current');
  });
}

function abrirMenu() {
  lateral.classList.add('abierta');
  document.body.classList.add('menu-abierto');
  botonAbrirMenu.setAttribute('aria-expanded', 'true');
  hoja.inert = true;
  elemento('cerrar-menu').focus();
}

function cerrarMenu() {
  if (!lateral.classList.contains('abierta')) return;
  lateral.classList.remove('abierta');
  document.body.classList.remove('menu-abierto');
  botonAbrirMenu.setAttribute('aria-expanded', 'false');
  hoja.inert = false;
  if (document.activeElement === document.body || lateral.contains(document.activeElement)) {
    botonAbrirMenu.focus();
  }
}

/* ---------- Navegación ---------- */

const moduloInicial = () => [...modulosPermitidos.values()].find((modulo) => modulo.disponible);
const moduloDeLaRuta = () => location.hash.replace(/^#\/?/, '');

function prepararVista(vista, texto, subtitulo = '') {
  VISTAS.forEach((nodo) => {
    nodo.hidden = nodo !== vista;
  });
  document.title = `${texto} · SICAF`;
  titulo.textContent = texto;
  nota.textContent = subtitulo;
  botonNuevo.hidden = true;
  mostrarError(errorApp, '');
}

function mostrarSinAcceso() {
  marcarActivo(null);
  prepararVista(elemento('vista-sin-acceso'), 'Sin acceso');
  const inicio = moduloInicial();
  const enlace = elemento('enlace-inicio');
  enlace.hidden = !inicio;
  if (inicio) {
    enlace.href = `#/${inicio.id}`;
    enlace.textContent = `Ir a ${inicio.etiqueta}`;
  }
}

function mostrarProximo(modulo) {
  prepararVista(elemento('vista-proximo'), modulo.etiqueta, modulo.descripcion);
  elemento('proximo-acceso').textContent = TEXTO_ACCESO[modulo.acceso];
  elemento('proximo-sprint').textContent = `Sprint ${modulo.sprint}`;
  elemento('proximo-requisitos').textContent = modulo.requisitos;

  const disponibles = [...modulosPermitidos.values()].filter((m) => m.disponible);
  elemento('proximo-enlaces').replaceChildren(
    ...disponibles.map((m) => {
      const enlace = document.createElement('a');
      enlace.className = 'enlace-fila';
      enlace.href = `#/${m.id}`;
      enlace.append(crearIcono(m.id), m.etiqueta);
      const item = document.createElement('li');
      item.append(enlace);
      return item;
    })
  );
}

function navegar({ enfocar = true } = {}) {
  if (!usuarioActual) return;

  cargaVigente += 1;
  cerrarMenu();

  const ruta = moduloDeLaRuta();
  if (!ruta) {
    const inicio = moduloInicial();
    if (!inicio) {
      mostrarSinAcceso();
      return;
    }
    history.replaceState(null, '', `#/${inicio.id}`);
    navegar({ enfocar });
    return;
  }

  const modulo = modulosPermitidos.get(ruta);
  if (!modulo) {
    mostrarSinAcceso();
  } else {
    marcarActivo(modulo.id);
    if (!modulo.disponible) mostrarProximo(modulo);
    else if (modulo.id === 'dashboard') cargarPanel();
    else if (modulo.id === 'productos') cargarInsumos();
    else if (modulo.id === 'inventario') cargarKardex();
    else if (modulo.id === 'recetas') cargarRecetas();
    else if (modulo.id === 'produccion') cargarProduccionVista();
    else if (modulo.id === 'mermas') cargarMermas();
    else if (modulo.id === 'reportes') cargarReportes();
    else if (modulo.id === 'compras') cargarCompras();
    else if (modulo.id === 'usuarios') cargarUsuarios();
  }

  // Avisa del cambio de pantalla a los lectores de pantalla y a quien usa teclado.
  if (enfocar) titulo.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function mostrarApp(usuario, grupos) {
  usuarioActual = usuario;
  pintarMenu(grupos);
  pintarCuenta(usuario);
  vistaLogin.hidden = true;
  vistaApp.hidden = false;
  // Tras iniciar sesión, una ruta guardada de otro usuario no debe abrir "Sin acceso".
  if (moduloDeLaRuta() && !modulosPermitidos.has(moduloDeLaRuta())) {
    history.replaceState(null, '', location.pathname);
  }
  navegar();
}

// Pide a la API y devuelve al login si la sesión ya no es válida.
async function pedirApi(ruta, opciones) {
  const resultado = await pedirJson(ruta, opciones);
  if (resultado.status === 401) {
    mostrarLogin({ aviso: SESION_EXPIRADA });
    return null;
  }
  return resultado;
}

// El rol puede cambiar durante la sesión: el menú siempre se actualiza con el del servidor.
async function refrescarPermisos() {
  const resultado = await pedirApi('/api/auth/me');
  if (!resultado?.ok) return;
  usuarioActual = resultado.datos.usuario;
  pintarMenu(resultado.datos.menu);
  pintarCuenta(usuarioActual);
  marcarActivo(moduloDeLaRuta());
}

/* ---------- Insumos ---------- */

function crearCelda(texto, etiqueta, clase) {
  const celda = document.createElement('td');
  celda.textContent = texto;
  celda.dataset.etiqueta = etiqueta;
  if (clase) celda.className = clase;
  return celda;
}

function crearAccion(texto, nombreAccesible, clase, alPulsar) {
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = clase;
  boton.textContent = texto;
  boton.setAttribute('aria-label', nombreAccesible);
  boton.addEventListener('click', alPulsar);
  return boton;
}

function crearFilaInsumo(insumo) {
  const fila = document.createElement('tr');
  fila.append(
    crearCelda(insumo.nombre, 'Insumo', 'celda-nombre'),
    crearCelda(insumo.familia ?? '—', 'Familia', insumo.familia ? '' : 'sin-dato'),
    crearCelda(insumo.unidad, 'Unidad'),
    crearCelda(formatoCantidad.format(insumo.stock_actual), 'Stock actual', 'num'),
    crearCelda(formatoCantidad.format(insumo.stock_minimo), 'Stock mínimo', 'num')
  );

  if (puedeEscribirInsumos()) {
    const acciones = document.createElement('td');
    acciones.className = 'col-acciones';
    acciones.append(crearAccion('Editar', `Editar ${insumo.nombre}`, 'accion', () => abrirEdicion(insumo)));
    fila.append(acciones);
  }
  return fila;
}

function mostrarEstadoInsumos(mensaje, conReintento = false) {
  tabla.hidden = true;
  estadoInsumos.textContent = mensaje;
  estadoInsumos.hidden = false;
  botonReintentar.hidden = !conReintento;
}

function pintarInsumos(insumos, total) {
  const escribe = puedeEscribirInsumos();
  nota.textContent = `${total} ${total === 1 ? 'insumo activo' : 'insumos activos'}${escribe ? '' : ' · Solo lectura para tu rol'}`;

  if (total === 0) {
    filas.replaceChildren();
    mostrarEstadoInsumos(escribe ? 'Todavía no hay insumos. Crea el primero con Nuevo insumo.' : 'Todavía no hay insumos.');
    return;
  }

  filas.replaceChildren(...insumos.map(crearFilaInsumo));
  estadoInsumos.hidden = true;
  botonReintentar.hidden = true;
  tabla.hidden = false;
}

async function cargarInsumos() {
  const carga = cargaVigente;
  prepararVista(elemento('vista-insumos'), 'Insumos');
  const escribe = puedeEscribirInsumos();
  botonNuevo.textContent = 'Nuevo insumo';
  botonNuevo.hidden = !escribe;
  elemento('columna-acciones').hidden = !escribe;
  mostrarEstadoInsumos('Cargando insumos…');

  try {
    const resultado = await pedirApi('/api/productos');
    if (!resultado || carga !== cargaVigente) return;
    if (resultado.status === 403) {
      await refrescarPermisos();
      navegar();
      return;
    }
    if (!resultado.ok) throw new Error(resultado.datos.error.message);
    pintarInsumos(resultado.datos.productos, resultado.datos.total);
  } catch {
    if (carga !== cargaVigente) return;
    nota.textContent = '';
    mostrarEstadoInsumos('No se pudieron cargar los insumos.', true);
  }
}

/* ---------- Usuarios ---------- */

function crearFilaUsuario(usuario) {
  const fila = document.createElement('tr');

  const celdaNombre = crearCelda('', 'Usuario', 'celda-nombre');
  const persona = document.createElement('div');
  persona.className = 'celda-persona';
  const inicial = document.createElement('span');
  inicial.className = 'inicial';
  inicial.setAttribute('aria-hidden', 'true');
  inicial.textContent = usuario.username.charAt(0);
  inicial.style.setProperty('--tinte', TINTES_ROL[usuario.rol] ?? '');
  persona.append(inicial, usuario.username);
  celdaNombre.append(persona);

  const celdaEstado = crearCelda('', 'Estado');
  const pastilla = document.createElement('span');
  pastilla.className = usuario.activo ? 'pastilla pastilla-activa' : 'pastilla pastilla-inactiva';
  pastilla.textContent = usuario.activo ? 'Activo' : 'Inactivo';
  celdaEstado.append(pastilla);

  fila.append(
    celdaNombre,
    crearCelda(ROLES[usuario.rol] ?? usuario.rol, 'Rol'),
    celdaEstado,
    crearCelda(String(usuario.creado_en).slice(0, 10), 'Alta', 'num')
  );
  return fila;
}

function pintarCuentasPorRol(usuarios) {
  elemento('cuentas-por-rol').replaceChildren(
    ...Object.entries(ROLES).map(([rol, nombre]) => {
      const fila = document.createElement('div');
      const termino = document.createElement('dt');
      termino.textContent = nombre;
      const valor = document.createElement('dd');
      valor.textContent = usuarios.filter((u) => u.rol === rol && u.activo).length;
      fila.append(termino, valor);
      return fila;
    })
  );
  elemento('tarjeta-roles').hidden = false;
}

async function cargarUsuarios() {
  const carga = cargaVigente;
  const tablaUsuarios = elemento('tabla-usuarios');
  const estado = elemento('estado-usuarios');
  const reintentar = elemento('reintentar-usuarios');

  prepararVista(elemento('vista-usuarios'), 'Usuarios');
  tablaUsuarios.hidden = true;
  elemento('tarjeta-roles').hidden = true;
  reintentar.hidden = true;
  estado.hidden = false;
  estado.textContent = 'Cargando cuentas…';

  try {
    const resultado = await pedirApi('/api/usuarios');
    if (!resultado || carga !== cargaVigente) return;
    if (resultado.status === 403) {
      await refrescarPermisos();
      navegar();
      return;
    }
    if (!resultado.ok) throw new Error(resultado.datos.error.message);

    const { usuarios } = resultado.datos;
    const activos = usuarios.filter((u) => u.activo).length;
    nota.textContent = `${usuarios.length} ${usuarios.length === 1 ? 'cuenta' : 'cuentas'} · ${activos} ${activos === 1 ? 'activa' : 'activas'}`;
    elemento('filas-usuarios').replaceChildren(...usuarios.map(crearFilaUsuario));
    pintarCuentasPorRol(usuarios);
    estado.hidden = true;
    tablaUsuarios.hidden = false;
  } catch {
    if (carga !== cargaVigente) return;
    nota.textContent = '';
    estado.textContent = 'No se pudieron cargar las cuentas.';
    reintentar.hidden = false;
  }
}

/* ---------- Diálogos de insumos ---------- */

function limpiarErroresInsumo() {
  mostrarError(errorDialogo, '');
  CAMPOS_INSUMO.forEach((campo) => {
    mostrarError(elemento(`error-${campo}`), '');
    formInsumo.elements[campo].removeAttribute('aria-invalid');
  });
}

function pintarErroresInsumo(detalles = [], mensajeGeneral = '') {
  let primero = null;
  const sinCampo = [];

  detalles.forEach(({ campo, mensaje }) => {
    if (!CAMPOS_INSUMO.includes(campo)) {
      sinCampo.push(mensaje);
      return;
    }
    mostrarError(elemento(`error-${campo}`), mensaje);
    formInsumo.elements[campo].setAttribute('aria-invalid', 'true');
    primero ??= formInsumo.elements[campo];
  });

  if (primero) primero.focus();
  else mostrarError(errorDialogo, sinCampo.join(' ') || mensajeGeneral);
  actualizarNotaStock();
}

function abrirNuevo() {
  insumoEnEdicion = null;
  formInsumo.reset();
  limpiarErroresInsumo();
  elemento('dialogo-titulo').textContent = 'Nuevo insumo';
  actualizarNotaStock();
  dialogoInsumo.showModal();
  formInsumo.elements.nombre.focus();
}

function abrirEdicion(insumo) {
  insumoEnEdicion = insumo;
  formInsumo.reset();
  limpiarErroresInsumo();
  elemento('dialogo-titulo').textContent = `Editar ${insumo.nombre}`;
  formInsumo.elements.nombre.value = insumo.nombre;
  formInsumo.elements.unidad.value = insumo.unidad;
  formInsumo.elements.familia.value = insumo.familia ?? '';
  formInsumo.elements.stock_minimo.value = insumo.stock_minimo;
  campoStockInicial.value = insumo.stock_inicial;
  actualizarNotaStock();
  dialogoInsumo.showModal();
  formInsumo.elements.nombre.focus();
}

const numeroOVacio = (valor) => (valor === '' ? undefined : Number(valor));
const redondear = (valor) => Math.round(valor * 10000) / 10000 + 0;

function leerFormularioInsumo() {
  const { nombre, unidad, familia, stock_inicial: stockInicial, stock_minimo: stockMinimo } = formInsumo.elements;
  return {
    nombre: nombre.value,
    unidad: unidad.value,
    familia: familia.value,
    stock_inicial: numeroOVacio(stockInicial.value),
    stock_minimo: numeroOVacio(stockMinimo.value),
  };
}

// Valida en el navegador para responder al instante; el servidor vuelve a validar todo.
function validarCantidad(campo, obligatorio) {
  const entrada = formInsumo.elements[campo];
  const etiqueta = NOMBRES_CANTIDAD[campo];
  // Un texto como "1e" deja value vacío pero badInput activo: no es lo mismo que un campo vacío.
  if (entrada.validity.badInput) return `${etiqueta} debe ser un número`;
  if (entrada.value === '') return obligatorio ? `${etiqueta} es obligatorio` : null;

  const valor = Number(entrada.value);
  if (!Number.isFinite(valor)) return `${etiqueta} debe ser un número`;
  if (valor < 0) return `${etiqueta} no puede ser negativo`;
  if (valor > CANTIDAD_MAXIMA) return `${etiqueta} no puede ser mayor que ${CANTIDAD_MAXIMA}`;
  return null;
}

const conUnidad = (valor) => `${formatoCantidad.format(valor)} ${formInsumo.elements.unidad.value}`;

// Al editar, el stock actual se desplaza lo mismo que cambie el inicial (igual que en el backend).
// Devuelve null mientras el valor escrito no sea una cantidad válida.
function stockActualResultante() {
  if (!insumoEnEdicion || validarCantidad('stock_inicial', true)) return null;
  const { stock_inicial: anterior, stock_actual: actual } = insumoEnEdicion;
  return redondear(actual + Number(campoStockInicial.value) - anterior);
}

function validarCantidades() {
  // Al crear, un stock inicial vacío vale 0; al editar hay que indicarlo siempre.
  const errores = [
    ['stock_inicial', Boolean(insumoEnEdicion)],
    ['stock_minimo', true],
  ]
    .map(([campo, obligatorio]) => ({ campo, mensaje: validarCantidad(campo, obligatorio) }))
    .filter(({ mensaje }) => mensaje);

  const resultante = stockActualResultante();
  if (resultante !== null && resultante < 0) {
    errores.unshift({
      campo: 'stock_inicial',
      mensaje: `Con ese stock inicial el stock actual quedaría en ${conUnidad(resultante)}: no puede ser negativo`,
    });
  }
  return errores;
}

// Anticipa el stock actual al editar. Se oculta mientras el campo muestra un error: no se repiten.
function actualizarNotaStock() {
  notaStock.hidden = !insumoEnEdicion || !elemento('error-stock_inicial').hidden;
  if (notaStock.hidden) return;

  const actual = insumoEnEdicion.stock_actual;
  const resultante = stockActualResultante();
  if (resultante === null || resultante === actual) {
    notaStock.textContent = `Stock actual: ${conUnidad(actual)}.`;
  } else if (resultante < 0) {
    notaStock.textContent = `El stock actual quedaría en ${conUnidad(resultante)}: no puede ser negativo.`;
  } else {
    notaStock.textContent = `El stock actual pasará de ${conUnidad(actual)} a ${conUnidad(resultante)}.`;
  }
}

// Al corregir el valor, el error anterior deja de aplicar y vuelve la vista previa.
function alEscribirStockInicial() {
  mostrarError(elemento('error-stock_inicial'), '');
  campoStockInicial.removeAttribute('aria-invalid');
  actualizarNotaStock();
}

/* ---------- Kardex (RF-04, RF-05) ---------- */

const TIPOS_MOVIMIENTO = {
  ENTRADA: 'Entrada',
  SALIDA: 'Salida',
  PRODUCCION: 'Producción',
  MERMA: 'Merma',
  AJUSTE: 'Ajuste',
};
const REFERENCIAS = { SALDO_INICIAL: 'Saldo inicial', CORRECCION_STOCK_INICIAL: 'Corrección del stock inicial' };

const formatoFecha = new Intl.DateTimeFormat('es-SV', { dateStyle: 'short', timeStyle: 'short' });
// SQLite guarda CURRENT_TIMESTAMP en UTC y sin zona: se marca como UTC para mostrar la hora local.
const fechaLocal = (texto) => formatoFecha.format(new Date(`${String(texto).replace(' ', 'T')}Z`));

const formMovimiento = elemento('form-movimiento');
const selectMovimiento = elemento('mov-producto');
const cantidadMovimiento = elemento('mov-cantidad');
const botonMovimiento = elemento('boton-movimiento');
const CAMPOS_MOVIMIENTO = ['producto_id', 'cantidad', 'observacion'];

let existencias = [];
let insumoKardex = null;

const puedeEscribir = (modulo) => modulosPermitidos.get(modulo)?.acceso === 'escritura';
const conUnidadDe = (producto, valor) => `${formatoCantidad.format(valor)} ${producto.unidad}`;
const tipoMovimiento = () => formMovimiento.elements.tipo.value;
const productoSeleccionado = () => existencias.find((p) => p.id === Number(selectMovimiento.value));

function crearPastilla(texto, clase) {
  const pastilla = document.createElement('span');
  pastilla.className = `pastilla ${clase}`;
  pastilla.textContent = texto;
  return pastilla;
}

function crearFilaExistencia(producto) {
  const fila = document.createElement('tr');
  if (producto.id === insumoKardex) fila.className = 'fila-elegida';

  const estado = crearCelda('', 'Estado');
  estado.append(
    producto.en_alerta
      ? crearPastilla('Bajo mínimo', 'pastilla-alerta')
      : crearPastilla('Suficiente', 'pastilla-activa')
  );

  const acciones = document.createElement('td');
  acciones.className = 'col-acciones';
  acciones.append(
    crearAccion('Kardex', `Ver el kardex de ${producto.nombre}`, 'accion', () => elegirInsumo(producto.id, { desplazar: true }))
  );

  fila.append(
    crearCelda(producto.nombre, 'Insumo', 'celda-nombre'),
    crearCelda(conUnidadDe(producto, producto.stock_actual), 'Stock actual', producto.en_alerta ? 'num cifra-alerta' : 'num'),
    crearCelda(conUnidadDe(producto, producto.stock_minimo), 'Mínimo', 'num'),
    estado,
    acciones
  );
  return fila;
}

// RF-05: la alerta se ve antes que la tabla y nombra cada insumo con su saldo.
function pintarAvisoStock() {
  const enAlerta = existencias.filter((p) => p.en_alerta);
  const aviso = elemento('aviso-stock');
  aviso.hidden = enAlerta.length === 0;
  if (aviso.hidden) return;

  elemento('aviso-stock-titulo').textContent =
    enAlerta.length === 1 ? '1 insumo en el stock mínimo o por debajo' : `${enAlerta.length} insumos en el stock mínimo o por debajo`;
  elemento('aviso-stock-lista').replaceChildren(
    ...enAlerta.map((p) => {
      const item = document.createElement('li');
      const enlace = crearAccion(p.nombre, `Ver el kardex de ${p.nombre}`, 'enlace-boton', () =>
        elegirInsumo(p.id, { desplazar: true })
      );
      item.append(enlace, ` · quedan ${conUnidadDe(p, p.stock_actual)}, mínimo ${conUnidadDe(p, p.stock_minimo)}`);
      return item;
    })
  );
}

function pintarExistencias() {
  const enAlerta = existencias.filter((p) => p.en_alerta).length;
  const escribe = puedeEscribir('inventario');
  nota.textContent = `${existencias.length} ${existencias.length === 1 ? 'insumo' : 'insumos'} · ${enAlerta} en alerta${escribe ? '' : ' · Solo lectura para tu rol'}`;
  pintarAvisoStock();

  const tablaExistencias = elemento('tabla-existencias');
  const estado = elemento('estado-existencias');
  if (existencias.length === 0) {
    tablaExistencias.hidden = true;
    estado.hidden = false;
    estado.textContent = 'Todavía no hay insumos. Créalos en el módulo Insumos.';
    return;
  }
  elemento('filas-existencias').replaceChildren(...existencias.map(crearFilaExistencia));
  estado.hidden = true;
  tablaExistencias.hidden = false;
}

function pintarOpcionesMovimiento() {
  const elegido = selectMovimiento.value;
  selectMovimiento.replaceChildren(
    ...existencias.map((p) => {
      const opcion = document.createElement('option');
      opcion.value = p.id;
      opcion.textContent = p.nombre;
      return opcion;
    })
  );
  selectMovimiento.value = elegido && existencias.some((p) => String(p.id) === elegido) ? elegido : String(insumoKardex ?? '');
  actualizarAyudaMovimiento();
}

// La salida muestra cuánto hay: así nadie intenta sacar más de lo disponible (TC-12).
function actualizarAyudaMovimiento() {
  const producto = productoSeleccionado();
  const salida = tipoMovimiento() === 'salidas';
  elemento('mov-unidad').textContent = producto ? `(${producto.unidad})` : '';
  botonMovimiento.textContent = salida ? 'Registrar salida' : 'Registrar entrada';

  const ayuda = elemento('mov-disponible');
  if (!producto) {
    ayuda.textContent = '';
    return;
  }
  const cantidad = Number(cantidadMovimiento.value);
  const valida = cantidadMovimiento.value !== '' && Number.isFinite(cantidad) && cantidad > 0;
  if (!valida) {
    ayuda.textContent = `Disponible: ${conUnidadDe(producto, producto.stock_actual)}.`;
    return;
  }
  const saldo = redondear(producto.stock_actual + (salida ? -cantidad : cantidad));
  ayuda.textContent =
    saldo < 0
      ? `Disponible: ${conUnidadDe(producto, producto.stock_actual)}. No alcanza para esta salida.`
      : `El stock pasará de ${conUnidadDe(producto, producto.stock_actual)} a ${conUnidadDe(producto, saldo)}.`;
}

function limpiarErroresMovimiento() {
  mostrarError(elemento('error-movimiento'), '');
  CAMPOS_MOVIMIENTO.forEach((campo) => {
    mostrarError(elemento(`error-mov-${campo}`), '');
    formMovimiento.elements[campo].removeAttribute('aria-invalid');
  });
}

function pintarErroresMovimiento(detalles = [], mensajeGeneral = '') {
  let primero = null;
  detalles.forEach(({ campo, mensaje }) => {
    if (!CAMPOS_MOVIMIENTO.includes(campo)) return;
    mostrarError(elemento(`error-mov-${campo}`), mensaje);
    formMovimiento.elements[campo].setAttribute('aria-invalid', 'true');
    primero ??= formMovimiento.elements[campo];
  });
  if (primero) primero.focus();
  else mostrarError(elemento('error-movimiento'), mensajeGeneral);
}

function validarMovimiento() {
  const producto = productoSeleccionado();
  if (!producto) return [{ campo: 'producto_id', mensaje: 'Elige un insumo' }];
  if (cantidadMovimiento.validity.badInput || cantidadMovimiento.value === '') {
    return [{ campo: 'cantidad', mensaje: 'La cantidad es obligatoria' }];
  }
  const cantidad = Number(cantidadMovimiento.value);
  if (!(redondear(cantidad) > 0)) return [{ campo: 'cantidad', mensaje: 'La cantidad debe ser mayor que 0' }];
  if (cantidad > CANTIDAD_MAXIMA) {
    return [{ campo: 'cantidad', mensaje: `La cantidad no puede ser mayor que ${CANTIDAD_MAXIMA}` }];
  }
  if (tipoMovimiento() === 'salidas' && redondear(cantidad) > producto.stock_actual) {
    return [{ campo: 'cantidad', mensaje: `Solo hay ${conUnidadDe(producto, producto.stock_actual)} de ${producto.nombre}` }];
  }
  return [];
}

function crearFilaMovimiento(movimiento, producto) {
  const fila = document.createElement('tr');
  const cantidad = conUnidadDe(producto, movimiento.cantidad);
  const detalle = movimiento.observacion ?? REFERENCIAS[movimiento.referencia_tipo] ?? '—';
  fila.append(
    crearCelda(fechaLocal(movimiento.fecha), 'Fecha'),
    crearCelda(TIPOS_MOVIMIENTO[movimiento.tipo] ?? movimiento.tipo, 'Movimiento', 'celda-nombre'),
    crearCelda(movimiento.sentido === 1 ? cantidad : '—', 'Entrada', movimiento.sentido === 1 ? 'num' : 'num sin-dato'),
    crearCelda(movimiento.sentido === -1 ? cantidad : '—', 'Salida', movimiento.sentido === -1 ? 'num' : 'num sin-dato'),
    crearCelda(conUnidadDe(producto, movimiento.saldo_resultante), 'Saldo', 'num celda-saldo'),
    crearCelda(movimiento.usuario ?? 'Sistema', 'Usuario', movimiento.usuario ? '' : 'sin-dato'),
    crearCelda(detalle, 'Detalle', detalle === '—' ? 'sin-dato' : '')
  );
  return fila;
}

function pintarKardex({ producto, movimientos, totales }) {
  elemento('titulo-historial').textContent = `Kardex de ${producto.nombre}`;
  elemento('historial-totales').replaceChildren(
    ...[
      ['Entradas', totales.entradas],
      ['Salidas', totales.salidas],
      ['Saldo', totales.saldo],
    ].map(([termino, valor]) => {
      const grupo = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = termino;
      const dd = document.createElement('dd');
      dd.textContent = conUnidadDe(producto, valor);
      grupo.append(dt, dd);
      return grupo;
    })
  );

  const estado = elemento('estado-historial');
  elemento('tabla-historial').hidden = movimientos.length === 0;
  estado.hidden = movimientos.length > 0;
  estado.textContent = 'Este insumo todavía no tiene movimientos.';
  // El más reciente arriba: es el que se acaba de registrar. El saldo de cada línea no cambia.
  elemento('filas-historial').replaceChildren(...movimientos.toReversed().map((m) => crearFilaMovimiento(m, producto)));
  elemento('historial-detalle').hidden = false;
}

async function cargarKardexDe(productoId) {
  const carga = cargaVigente;
  const resultado = await pedirApi(`/api/inventario/kardex/${productoId}`);
  if (!resultado || carga !== cargaVigente) return;
  if (!resultado.ok) throw new Error(resultado.datos.error.message);
  pintarKardex(resultado.datos);
}

async function elegirInsumo(productoId, { desplazar = false } = {}) {
  insumoKardex = productoId;
  elemento('filas-existencias')
    .querySelectorAll('tr')
    .forEach((fila, indice) => fila.classList.toggle('fila-elegida', existencias[indice]?.id === productoId));
  if (!formMovimiento.hidden) {
    selectMovimiento.value = String(productoId);
    actualizarAyudaMovimiento();
  }
  try {
    await cargarKardexDe(productoId);
    if (desplazar) elemento('historial-detalle').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch {
    mostrarError(errorApp, 'No se pudo cargar el kardex.');
  }
}

async function cargarExistencias() {
  const resultado = await pedirApi('/api/inventario');
  if (!resultado) return false;
  if (resultado.status === 403) {
    await refrescarPermisos();
    navegar();
    return false;
  }
  if (!resultado.ok) throw new Error(resultado.datos.error.message);
  existencias = resultado.datos.productos;
  return true;
}

async function cargarKardex() {
  const carga = cargaVigente;
  prepararVista(elemento('vista-movimientos'), 'Kardex');
  const escribe = puedeEscribir('inventario');
  formMovimiento.hidden = !escribe;
  elemento('mov-columnas').classList.toggle('una-columna', !escribe);
  elemento('historial-detalle').hidden = true;
  elemento('aviso-stock').hidden = true;
  elemento('tabla-existencias').hidden = true;
  elemento('reintentar-existencias').hidden = true;
  const estado = elemento('estado-existencias');
  estado.hidden = false;
  estado.textContent = 'Cargando existencias…';

  try {
    if (!(await cargarExistencias()) || carga !== cargaVigente) return;
    // Primero el insumo que pide atención; si ninguno, el primero de la lista.
    if (!existencias.some((p) => p.id === insumoKardex)) {
      insumoKardex = (existencias.find((p) => p.en_alerta) ?? existencias[0])?.id ?? null;
    }
    pintarExistencias();
    if (escribe) pintarOpcionesMovimiento();
    if (insumoKardex) await cargarKardexDe(insumoKardex);
  } catch {
    if (carga !== cargaVigente) return;
    nota.textContent = '';
    estado.hidden = false;
    estado.textContent = 'No se pudieron cargar las existencias.';
    elemento('reintentar-existencias').hidden = false;
  }
}

async function registrarMovimiento(evento) {
  evento.preventDefault();
  limpiarErroresMovimiento();
  mostrarError(elemento('confirmacion-movimiento'), '');

  const errores = validarMovimiento();
  if (errores.length) {
    pintarErroresMovimiento(errores);
    return;
  }

  const tipo = tipoMovimiento();
  const cuerpo = {
    producto_id: Number(selectMovimiento.value),
    cantidad: Number(cantidadMovimiento.value),
    observacion: formMovimiento.elements.observacion.value,
  };
  botonMovimiento.disabled = true;
  botonMovimiento.textContent = 'Registrando…';

  try {
    const resultado = await pedirApi(`/api/inventario/${tipo}`, conCuerpo('POST', cuerpo));
    if (!resultado) return;
    if (!resultado.ok) {
      const { details, message, code } = resultado.datos.error;
      // Stock insuficiente: el mensaje va junto a la cantidad, que es lo que hay que corregir.
      if (code === 'STOCK_INSUFICIENTE') pintarErroresMovimiento([{ campo: 'cantidad', mensaje: message }]);
      else pintarErroresMovimiento(details, message);
      if (resultado.status === 409 || resultado.status === 404) await cargarExistencias().then(pintarExistencias);
      return;
    }

    const { producto, movimiento } = resultado.datos;
    cantidadMovimiento.value = '';
    formMovimiento.elements.observacion.value = '';
    insumoKardex = producto.id;
    await cargarExistencias();
    pintarExistencias();
    pintarOpcionesMovimiento();
    await cargarKardexDe(producto.id);
    mostrarError(
      elemento('confirmacion-movimiento'),
      `${TIPOS_MOVIMIENTO[movimiento.tipo]} registrada. ${producto.nombre} queda en ${conUnidadDe(producto, producto.stock_actual)}${producto.en_alerta ? ', en alerta de stock mínimo' : ''}.`
    );
  } catch {
    mostrarError(elemento('error-movimiento'), ERROR_CONEXION);
  } finally {
    botonMovimiento.disabled = false;
    actualizarAyudaMovimiento();
  }
}

/* ---------- Recetas (RF-06) ---------- */

const dialogoReceta = elemento('dialogo-receta');
const formReceta = elemento('form-receta');
const listaIngredientes = elemento('lista-ingredientes');
const botonGuardarReceta = elemento('guardar-receta');
const dialogoConfirmar = elemento('dialogo-confirmar');

let recetas = [];
let insumosReceta = [];
let recetaEnEdicion = null;
let recetaVista = null;

function pintarDetalleReceta(receta) {
  recetaVista = receta.id;
  elemento('receta-nombre').textContent = receta.nombre;
  elemento('receta-ingredientes').replaceChildren(
    ...receta.ingredientes.map((i) => {
      const grupo = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = i.insumo;
      const dd = document.createElement('dd');
      dd.textContent = conUnidadDe(i, i.cantidad_por_porcion);
      grupo.append(dt, dd);
      return grupo;
    })
  );
  elemento('tarjeta-receta').hidden = false;
  elemento('filas-recetas')
    .querySelectorAll('tr')
    .forEach((fila, indice) => fila.classList.toggle('fila-elegida', recetas[indice]?.id === receta.id));
}

async function pedirReceta(id) {
  const resultado = await pedirApi(`/api/recetas/${id}`);
  if (!resultado) return null;
  if (!resultado.ok) throw new Error(resultado.datos.error.message);
  return resultado.datos.receta;
}

async function verReceta(id) {
  try {
    const receta = await pedirReceta(id);
    if (receta) pintarDetalleReceta(receta);
  } catch {
    mostrarError(errorApp, 'No se pudo cargar la receta.');
  }
}

function crearFilaReceta(receta) {
  const fila = document.createElement('tr');
  if (receta.id === recetaVista) fila.className = 'fila-elegida';
  const acciones = document.createElement('td');
  acciones.className = 'col-acciones';
  acciones.append(crearAccion('Ver', `Ver los ingredientes de ${receta.nombre}`, 'accion', () => verReceta(receta.id)));
  if (puedeEscribir('recetas')) {
    acciones.append(
      crearAccion('Editar', `Editar ${receta.nombre}`, 'accion', () => abrirEdicionReceta(receta.id)),
      crearAccion('Eliminar', `Eliminar ${receta.nombre}`, 'accion accion-peligro', () => confirmarEliminarReceta(receta))
    );
  }
  fila.append(
    crearCelda(receta.nombre, 'Receta', 'celda-nombre'),
    crearCelda(String(receta.total_ingredientes), 'Ingredientes', 'num'),
    acciones
  );
  return fila;
}

async function cargarRecetas() {
  const carga = cargaVigente;
  prepararVista(elemento('vista-recetas'), 'Recetas');
  const escribe = puedeEscribir('recetas');
  botonNuevo.textContent = 'Nueva receta';
  botonNuevo.hidden = !escribe;
  const tablaRecetas = elemento('tabla-recetas');
  const estado = elemento('estado-recetas');
  tablaRecetas.hidden = true;
  elemento('tarjeta-receta').hidden = true;
  elemento('reintentar-recetas').hidden = true;
  estado.hidden = false;
  estado.textContent = 'Cargando recetas…';

  try {
    const resultado = await pedirApi('/api/recetas');
    if (!resultado || carga !== cargaVigente) return;
    if (resultado.status === 403) {
      await refrescarPermisos();
      navegar();
      return;
    }
    if (!resultado.ok) throw new Error(resultado.datos.error.message);

    recetas = resultado.datos.recetas;
    nota.textContent = `${recetas.length} ${recetas.length === 1 ? 'receta activa' : 'recetas activas'}${escribe ? '' : ' · Solo lectura para tu rol'}`;
    if (recetas.length === 0) {
      estado.textContent = escribe ? 'Todavía no hay recetas. Crea la primera con Nueva receta.' : 'Todavía no hay recetas.';
      return;
    }
    elemento('filas-recetas').replaceChildren(...recetas.map(crearFilaReceta));
    estado.hidden = true;
    tablaRecetas.hidden = false;
    if (!recetas.some((r) => r.id === recetaVista)) recetaVista = recetas[0].id;
    await verReceta(recetaVista);
  } catch {
    if (carga !== cargaVigente) return;
    nota.textContent = '';
    estado.textContent = 'No se pudieron cargar las recetas.';
    elemento('reintentar-recetas').hidden = false;
  }
}

let siguienteFila = 0;

function crearFilaIngrediente({ producto_id: productoId = '', cantidad_por_porcion: cantidad = '' } = {}) {
  siguienteFila += 1;
  const n = siguienteFila;
  const item = document.createElement('li');
  item.className = 'ingrediente';

  const campoInsumo = document.createElement('div');
  const etiquetaInsumo = document.createElement('label');
  etiquetaInsumo.htmlFor = `ing-producto-${n}`;
  etiquetaInsumo.textContent = 'Insumo';
  const select = document.createElement('select');
  select.id = `ing-producto-${n}`;
  select.name = 'producto_id';
  const vacia = document.createElement('option');
  vacia.value = '';
  vacia.textContent = 'Elige un insumo';
  select.append(
    vacia,
    ...insumosReceta.map((p) => {
      const opcion = document.createElement('option');
      opcion.value = p.id;
      opcion.textContent = `${p.nombre} (${p.unidad})`;
      return opcion;
    })
  );
  select.value = String(productoId);
  campoInsumo.append(etiquetaInsumo, select);

  const campoCantidad = document.createElement('div');
  const etiquetaCantidad = document.createElement('label');
  etiquetaCantidad.htmlFor = `ing-cantidad-${n}`;
  etiquetaCantidad.textContent = 'Por porción';
  const entrada = document.createElement('input');
  Object.assign(entrada, { id: `ing-cantidad-${n}`, name: 'cantidad_por_porcion', type: 'number', min: '0', step: 'any', inputMode: 'decimal' });
  entrada.value = cantidad;
  campoCantidad.append(etiquetaCantidad, entrada);

  const quitar = crearAccion('Quitar', 'Quitar este ingrediente', 'accion', () => {
    item.remove();
    actualizarBotonesQuitar();
    formReceta.elements.nombre.focus();
  });
  quitar.classList.add('ingrediente-quitar');

  const error = document.createElement('p');
  error.className = 'error-campo ingrediente-error';
  error.id = `ing-error-${n}`;
  error.hidden = true;
  select.setAttribute('aria-describedby', error.id);
  entrada.setAttribute('aria-describedby', error.id);

  item.append(campoInsumo, campoCantidad, quitar, error);
  return item;
}

// Una receta necesita al menos un ingrediente: el último no se puede quitar.
function actualizarBotonesQuitar() {
  const botones = listaIngredientes.querySelectorAll('.ingrediente-quitar');
  botones.forEach((boton) => {
    boton.hidden = botones.length === 1;
  });
}

function agregarIngrediente(datos) {
  const fila = crearFilaIngrediente(datos);
  listaIngredientes.append(fila);
  actualizarBotonesQuitar();
  return fila;
}

function limpiarErroresReceta() {
  ['error-receta', 'error-receta-nombre', 'error-receta-ingredientes'].forEach((id) => mostrarError(elemento(id), ''));
  formReceta.querySelectorAll('[aria-invalid]').forEach((campo) => campo.removeAttribute('aria-invalid'));
  listaIngredientes.querySelectorAll('.ingrediente-error').forEach((p) => mostrarError(p, ''));
}

// El servidor señala campos como "ingredientes.2.cantidad_por_porcion": se ubica la fila y el control.
function pintarErroresReceta(detalles = [], mensajeGeneral = '') {
  let primero = null;
  const filas = [...listaIngredientes.children];
  const sinCampo = [];

  detalles.forEach(({ campo, mensaje }) => {
    const [raiz, indice, subcampo] = campo.split('.');
    if (raiz === 'nombre') {
      mostrarError(elemento('error-receta-nombre'), mensaje);
      formReceta.elements.nombre.setAttribute('aria-invalid', 'true');
      primero ??= formReceta.elements.nombre;
    } else if (raiz === 'ingredientes' && filas[indice]) {
      const control = filas[indice].querySelector(`[name="${subcampo}"]`);
      // Una fila puede tener dos errores (insumo y cantidad): se muestran ambos.
      const error = filas[indice].querySelector('.ingrediente-error');
      mostrarError(error, error.hidden ? mensaje : `${error.textContent} · ${mensaje}`);
      control?.setAttribute('aria-invalid', 'true');
      primero ??= control;
    } else if (raiz === 'ingredientes') {
      mostrarError(elemento('error-receta-ingredientes'), mensaje);
      primero ??= elemento('agregar-ingrediente');
    } else {
      sinCampo.push(mensaje);
    }
  });

  if (primero) primero.focus();
  else mostrarError(elemento('error-receta'), sinCampo.join(' ') || mensajeGeneral);
}

function leerReceta() {
  return {
    nombre: formReceta.elements.nombre.value,
    ingredientes: [...listaIngredientes.children].map((fila) => {
      const producto = fila.querySelector('[name="producto_id"]').value;
      const cantidad = fila.querySelector('[name="cantidad_por_porcion"]').value;
      return {
        producto_id: producto === '' ? undefined : Number(producto),
        cantidad_por_porcion: cantidad === '' ? undefined : Number(cantidad),
      };
    }),
  };
}

// Mismas reglas que el backend (recetaRoutes.js); el servidor vuelve a validar todo.
function validarReceta({ nombre, ingredientes }) {
  const errores = [];
  if (!nombre.trim()) errores.push({ campo: 'nombre', mensaje: 'El nombre es obligatorio' });
  const vistos = new Set();
  ingredientes.forEach(({ producto_id: productoId, cantidad_por_porcion: cantidad }, i) => {
    if (productoId === undefined) {
      errores.push({ campo: `ingredientes.${i}.producto_id`, mensaje: 'Elige un insumo' });
    } else if (vistos.has(productoId)) {
      errores.push({ campo: `ingredientes.${i}.producto_id`, mensaje: 'El insumo está repetido en la receta' });
    }
    vistos.add(productoId);
    if (cantidad === undefined || !(redondear(cantidad) > 0)) {
      errores.push({ campo: `ingredientes.${i}.cantidad_por_porcion`, mensaje: 'La cantidad por porción debe ser mayor que 0' });
    }
  });
  return errores;
}

async function cargarInsumosReceta() {
  const resultado = await pedirApi('/api/productos');
  if (!resultado) return false;
  if (!resultado.ok) throw new Error(resultado.datos.error.message);
  insumosReceta = resultado.datos.productos;
  return true;
}

async function abrirDialogoReceta(receta) {
  try {
    if (!(await cargarInsumosReceta())) return;
  } catch {
    mostrarError(errorApp, 'No se pudieron cargar los insumos para la receta.');
    return;
  }
  recetaEnEdicion = receta;
  formReceta.reset();
  listaIngredientes.replaceChildren();
  limpiarErroresReceta();
  elemento('receta-dialogo-titulo').textContent = receta ? `Editar ${receta.nombre}` : 'Nueva receta';
  formReceta.elements.nombre.value = receta?.nombre ?? '';
  (receta?.ingredientes ?? [{}]).forEach(agregarIngrediente);
  dialogoReceta.showModal();
  formReceta.elements.nombre.focus();
}

async function abrirEdicionReceta(id) {
  try {
    const receta = await pedirReceta(id);
    if (receta) await abrirDialogoReceta(receta);
  } catch {
    mostrarError(errorApp, 'No se pudo cargar la receta.');
  }
}

async function guardarReceta(evento) {
  evento.preventDefault();
  limpiarErroresReceta();
  const datos = leerReceta();
  const errores = validarReceta(datos);
  if (errores.length) {
    pintarErroresReceta(errores);
    return;
  }

  botonGuardarReceta.disabled = true;
  botonGuardarReceta.textContent = 'Guardando…';
  const opciones = recetaEnEdicion
    ? [`/api/recetas/${recetaEnEdicion.id}`, conCuerpo('PUT', datos)]
    : ['/api/recetas', conCuerpo('POST', datos)];

  try {
    const resultado = await pedirApi(...opciones);
    if (!resultado) return;
    if (resultado.ok) {
      recetaVista = resultado.datos.receta.id;
      dialogoReceta.close();
      await cargarRecetas();
    } else {
      const { details, message } = resultado.datos.error;
      pintarErroresReceta(details, message);
    }
  } catch {
    mostrarError(elemento('error-receta'), ERROR_CONEXION);
  } finally {
    botonGuardarReceta.disabled = false;
    botonGuardarReceta.textContent = 'Guardar';
  }
}

let recetaPorEliminar = null;

function confirmarEliminarReceta(receta) {
  recetaPorEliminar = receta;
  elemento('confirmar-titulo').textContent = `¿Eliminar ${receta.nombre}?`;
  elemento('confirmar-texto').textContent =
    'Dejará de aparecer en el listado. Las producciones que ya la usaron conservan su registro.';
  mostrarError(elemento('error-confirmar'), '');
  dialogoConfirmar.showModal();
}

async function eliminarReceta() {
  const boton = elemento('boton-confirmar');
  boton.disabled = true;
  try {
    const resultado = await pedirApi(`/api/recetas/${recetaPorEliminar.id}`, { method: 'DELETE' });
    if (!resultado) return;
    if (!resultado.ok) {
      mostrarError(elemento('error-confirmar'), resultado.datos.error.message);
      return;
    }
    dialogoConfirmar.close();
    if (recetaVista === recetaPorEliminar.id) recetaVista = null;
    await cargarRecetas();
  } catch {
    mostrarError(elemento('error-confirmar'), ERROR_CONEXION);
  } finally {
    boton.disabled = false;
  }
}

/* ---------- Producción (RF-07, RF-08) ---------- */

const formProduccion = elemento('form-produccion');
const selectReceta = elemento('prod-receta');
const campoPorciones = elemento('prod-porciones');
const botonProducir = elemento('boton-producir');
const campoFechaProduccion = elemento('prod-fecha');
const PORCIONES_MAXIMAS = 10_000;

const formatoHora = new Intl.DateTimeFormat('es-SV', { timeStyle: 'short' });
const horaLocal = (texto) => formatoHora.format(new Date(`${String(texto).replace(' ', 'T')}Z`));
const formatoPorcentaje = new Intl.NumberFormat('es-SV', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const conSigno = new Intl.NumberFormat('es-SV', { maximumFractionDigits: 4, signDisplay: 'exceptZero' });

let recetaProduccion = null;
let stockProduccion = new Map();
let produccionVista = null;

const porcionesValidas = () => {
  const valor = Number(campoPorciones.value);
  return campoPorciones.value !== '' && Number.isInteger(valor) && valor > 0 && valor <= PORCIONES_MAXIMAS ? valor : null;
};

// Lo que se descontará de un ingrediente: el real si se escribió, si no el teórico (igual que el backend).
function consumoDe(fila, teorica) {
  const entrada = fila.querySelector('input');
  if (entrada.value === '' || entrada.validity.badInput) return teorica;
  return redondear(Number(entrada.value));
}

// Porciones que alcanzan con el stock actual: el ingrediente que menos rinde manda (TC-17).
function alcanceDeReceta() {
  let maximo = Infinity;
  let limitante = null;
  for (const ingrediente of recetaProduccion.ingredientes) {
    const disponible = stockProduccion.get(ingrediente.producto_id)?.stock_actual ?? 0;
    const porciones = Math.floor(redondear(disponible / ingrediente.cantidad_por_porcion) + 1e-9);
    if (porciones < maximo) {
      maximo = porciones;
      limitante = ingrediente.insumo;
    }
  }
  return { maximo, limitante };
}

function actualizarConsumo() {
  if (!recetaProduccion) return;
  const porciones = porcionesValidas();
  let faltan = 0;

  [...elemento('filas-consumo').children].forEach((fila, indice) => {
    const ingrediente = recetaProduccion.ingredientes[indice];
    const disponible = stockProduccion.get(ingrediente.producto_id)?.stock_actual ?? 0;
    const teorica = porciones ? redondear(ingrediente.cantidad_por_porcion * porciones) : null;
    const celdas = fila.querySelectorAll('td');
    const entrada = fila.querySelector('input');
    entrada.placeholder = teorica === null ? '' : formatoCantidad.format(teorica);
    celdas[1].textContent = teorica === null ? '—' : conUnidadDe(ingrediente, teorica);
    celdas[3].textContent = conUnidadDe(ingrediente, disponible);

    if (teorica === null) {
      celdas[4].textContent = '—';
      fila.classList.remove('fila-falta');
      return;
    }
    const quedara = redondear(disponible - consumoDe(fila, teorica));
    celdas[4].textContent = quedara < 0 ? `Faltan ${conUnidadDe(ingrediente, -quedara)}` : conUnidadDe(ingrediente, quedara);
    fila.classList.toggle('fila-falta', quedara < 0);
    if (quedara < 0) faltan += 1;
  });

  const { maximo, limitante } = alcanceDeReceta();
  const alcance = elemento('prod-alcance');
  alcance.classList.toggle('alcance-falta', faltan > 0);
  if (faltan > 0) {
    alcance.textContent = `No alcanza: ${faltan === 1 ? 'falta 1 ingrediente' : `faltan ${faltan} ingredientes`}. No se descontará nada hasta corregirlo.`;
  } else if (maximo === 0) {
    alcance.textContent = `Sin stock para producir: no hay suficiente ${limitante}.`;
  } else {
    alcance.textContent = `El stock alcanza para ${formatoCantidad.format(maximo)} ${maximo === 1 ? 'porción' : 'porciones'} (limita ${limitante}).`;
  }
}

function crearFilaConsumo(ingrediente) {
  const fila = document.createElement('tr');
  const nombre = crearCelda('', 'Ingrediente', 'celda-nombre');
  const porPorcion = document.createElement('span');
  porPorcion.className = 'nota-celda';
  porPorcion.textContent = `${conUnidadDe(ingrediente, ingrediente.cantidad_por_porcion)} por porción`;
  nombre.append(ingrediente.insumo, porPorcion);

  const real = crearCelda('', 'Real (opcional)', 'col-real');
  const entrada = document.createElement('input');
  Object.assign(entrada, { type: 'number', min: '0', step: 'any', inputMode: 'decimal', name: `real-${ingrediente.producto_id}` });
  entrada.setAttribute('aria-label', `Consumo real de ${ingrediente.insumo} en ${ingrediente.unidad}`);
  entrada.addEventListener('input', () => {
    entrada.removeAttribute('aria-invalid');
    actualizarConsumo();
  });
  real.append(entrada);

  fila.append(
    nombre,
    crearCelda('—', 'Teórico', 'num'),
    real,
    crearCelda('', 'Disponible', 'num'),
    crearCelda('—', 'Quedará', 'num celda-saldo')
  );
  return fila;
}

async function elegirRecetaProduccion() {
  const id = Number(selectReceta.value);
  elemento('tabla-consumo').hidden = true;
  recetaProduccion = null;
  if (!id) return;
  try {
    const receta = await pedirReceta(id);
    if (!receta || Number(selectReceta.value) !== id) return;
    recetaProduccion = receta;
    elemento('filas-consumo').replaceChildren(...receta.ingredientes.map(crearFilaConsumo));
    elemento('tabla-consumo').hidden = false;
    actualizarConsumo();
  } catch {
    mostrarError(elemento('error-produccion'), 'No se pudo cargar la receta.');
  }
}

async function cargarStockProduccion() {
  const resultado = await pedirApi('/api/inventario');
  if (!resultado?.ok) return;
  stockProduccion = new Map(resultado.datos.productos.map((p) => [p.id, p]));
}

function crearFilaProduccion(produccion) {
  const fila = document.createElement('tr');
  if (produccion.id === produccionVista) fila.className = 'fila-elegida';
  const consumo = crearCelda('', 'Consumo');
  consumo.append(
    produccion.ingredientes_con_diferencia
      ? crearPastilla(
          produccion.ingredientes_con_diferencia === 1 ? '1 con diferencia' : `${produccion.ingredientes_con_diferencia} con diferencia`,
          'pastilla-aviso'
        )
      : crearPastilla('Según receta', 'pastilla-inactiva')
  );
  const acciones = document.createElement('td');
  acciones.className = 'col-acciones';
  acciones.append(crearAccion('Detalle', `Ver el detalle de ${produccion.receta}, ${horaLocal(produccion.fecha)}`, 'accion', () => verProduccion(produccion.id)));
  fila.append(
    crearCelda(horaLocal(produccion.fecha), 'Hora', 'celda-hora'),
    crearCelda(produccion.receta, 'Receta', 'celda-nombre'),
    crearCelda(String(produccion.porciones), 'Porciones', 'num'),
    crearCelda(produccion.usuario ?? 'Sistema', 'Registró', produccion.usuario ? '' : 'sin-dato'),
    consumo,
    acciones
  );
  return fila;
}

function pintarDetalleProduccion(produccion) {
  produccionVista = produccion.id;
  elemento('produccion-titulo').textContent = `${produccion.receta} · ${produccion.porciones} ${produccion.porciones === 1 ? 'porción' : 'porciones'}`;
  elemento('produccion-subtitulo').textContent = `Registró ${produccion.usuario ?? 'el sistema'} · ${fechaLocal(produccion.fecha)}`;
  elemento('filas-detalle-produccion').replaceChildren(
    ...produccion.detalle.map((d) => {
      const fila = document.createElement('tr');
      const diferencia = d.diferencia === 0 ? '—' : `${conSigno.format(d.diferencia)} (${formatoPorcentaje.format(d.desviacion_pct)} %)`;
      fila.append(
        crearCelda(d.insumo, 'Ingrediente', 'celda-nombre'),
        crearCelda(conUnidadDe(d, d.cantidad_teorica), 'Teórico', 'num'),
        crearCelda(conUnidadDe(d, d.cantidad_real), 'Real', 'num'),
        crearCelda(diferencia, 'Diferencia', d.diferencia === 0 ? 'num sin-dato' : 'num cifra-aviso')
      );
      return fila;
    })
  );
  elemento('tarjeta-produccion').hidden = false;
  elemento('filas-producciones')
    .querySelectorAll('tr')
    .forEach((fila) => fila.classList.remove('fila-elegida'));
}

async function verProduccion(id) {
  try {
    const resultado = await pedirApi(`/api/produccion/${id}`);
    if (!resultado) return;
    if (!resultado.ok) throw new Error(resultado.datos.error.message);
    pintarDetalleProduccion(resultado.datos.produccion);
    await cargarHistorial(campoFechaProduccion.value, { conservarDetalle: true });
  } catch {
    mostrarError(errorApp, 'No se pudo cargar el detalle de la producción.');
  }
}

async function cargarHistorial(fecha, { conservarDetalle = false } = {}) {
  const tablaProducciones = elemento('tabla-producciones');
  const estado = elemento('estado-producciones');
  const reintentar = elemento('reintentar-producciones');
  mostrarError(elemento('error-prod-fecha'), '');
  reintentar.hidden = true;
  if (!conservarDetalle) elemento('tarjeta-produccion').hidden = true;

  try {
    const resultado = await pedirApi(fecha ? `/api/produccion?fecha=${encodeURIComponent(fecha)}` : '/api/produccion');
    if (!resultado) return;
    if (resultado.status === 422) {
      mostrarError(elemento('error-prod-fecha'), resultado.datos.error.details[0].mensaje);
      return;
    }
    if (!resultado.ok) throw new Error(resultado.datos.error.message);

    const { producciones, total, total_porciones: porciones, fecha: dia } = resultado.datos;
    campoFechaProduccion.value = dia;
    const esHoy = dia === campoFechaProduccion.dataset.hoy;
    elemento('titulo-producciones').textContent = esHoy ? 'Producciones de hoy' : 'Producciones del día';
    nota.textContent = `${total} ${total === 1 ? 'producción' : 'producciones'} · ${porciones} ${porciones === 1 ? 'porción' : 'porciones'}${puedeEscribir('produccion') ? '' : ' · Solo lectura para tu rol'}`;

    if (total === 0) {
      tablaProducciones.hidden = true;
      estado.hidden = false;
      estado.textContent = esHoy ? 'Todavía no hay producciones hoy.' : 'Ese día no hubo producciones.';
      return;
    }
    elemento('filas-producciones').replaceChildren(...producciones.map(crearFilaProduccion));
    estado.hidden = true;
    tablaProducciones.hidden = false;
    // Sin detalle abierto, se muestra el de la más reciente: la columna derecha nunca queda vacía.
    if (!conservarDetalle) await verProduccion(producciones[0].id);
  } catch {
    tablaProducciones.hidden = true;
    estado.hidden = false;
    estado.textContent = 'No se pudo cargar el historial.';
    reintentar.hidden = false;
  }
}

async function cargarProduccionVista() {
  const carga = cargaVigente;
  prepararVista(elemento('vista-produccion'), 'Producción');
  const escribe = puedeEscribir('produccion');
  formProduccion.hidden = !escribe;
  elemento('tarjeta-produccion').hidden = true;
  elemento('tabla-producciones').hidden = true;
  const estado = elemento('estado-producciones');
  estado.hidden = false;
  estado.textContent = 'Cargando producciones…';

  try {
    // El historial y, para quien registra, las recetas y el stock se piden a la vez.
    const [historial, recetasRespuesta] = await Promise.all([
      pedirApi('/api/produccion'),
      escribe ? pedirApi('/api/recetas') : null,
      escribe ? cargarStockProduccion() : null,
    ]);
    if (!historial || carga !== cargaVigente) return;
    if (historial.status === 403) {
      await refrescarPermisos();
      navegar();
      return;
    }
    // El día que el servidor considera "hoy" (zona de la cafetería) fija el valor inicial del filtro.
    campoFechaProduccion.dataset.hoy = historial.datos.fecha;
    await cargarHistorial(historial.datos.fecha);

    if (escribe && recetasRespuesta?.ok) {
      const lista = recetasRespuesta.datos.recetas;
      const anterior = selectReceta.value;
      selectReceta.replaceChildren(
        ...lista.map((r) => {
          const opcion = document.createElement('option');
          opcion.value = r.id;
          opcion.textContent = r.nombre;
          return opcion;
        })
      );
      if (lista.some((r) => String(r.id) === anterior)) selectReceta.value = anterior;
      elemento('prod-alcance').textContent = lista.length ? '' : 'No hay recetas activas. Créalas en el módulo Recetas.';
      botonProducir.disabled = lista.length === 0;
      await elegirRecetaProduccion();
    }
  } catch {
    if (carga !== cargaVigente) return;
    estado.textContent = 'No se pudieron cargar las producciones.';
    elemento('reintentar-producciones').hidden = false;
  }
}

function limpiarErroresProduccion() {
  ['error-produccion', 'error-prod-receta_id', 'error-prod-porciones'].forEach((id) => mostrarError(elemento(id), ''));
  formProduccion.querySelectorAll('[aria-invalid]').forEach((campo) => campo.removeAttribute('aria-invalid'));
}

function leerConsumoReal() {
  const errores = [];
  const lineas = [];
  [...elemento('filas-consumo').children].forEach((fila, indice) => {
    const entrada = fila.querySelector('input');
    const ingrediente = recetaProduccion.ingredientes[indice];
    if (entrada.value === '' && !entrada.validity.badInput) return;
    const valor = Number(entrada.value);
    if (entrada.validity.badInput || !Number.isFinite(valor) || valor < 0 || valor > CANTIDAD_MAXIMA) {
      entrada.setAttribute('aria-invalid', 'true');
      errores.push(`El consumo real de ${ingrediente.insumo} debe ser un número entre 0 y ${CANTIDAD_MAXIMA}.`);
      return;
    }
    lineas.push({ producto_id: ingrediente.producto_id, cantidad_real: valor });
  });
  return { errores, lineas };
}

async function registrarProduccion(evento) {
  evento.preventDefault();
  limpiarErroresProduccion();
  mostrarError(elemento('confirmacion-produccion'), '');

  if (!recetaProduccion) {
    mostrarError(elemento('error-prod-receta_id'), 'Elige una receta');
    selectReceta.focus();
    return;
  }
  const porciones = porcionesValidas();
  if (!porciones) {
    mostrarError(elemento('error-prod-porciones'), `Las porciones deben ser un número entero entre 1 y ${PORCIONES_MAXIMAS}`);
    campoPorciones.setAttribute('aria-invalid', 'true');
    campoPorciones.focus();
    return;
  }
  const { errores, lineas } = leerConsumoReal();
  if (errores.length) {
    mostrarError(elemento('error-produccion'), errores.join(' '));
    formProduccion.querySelector('[aria-invalid="true"]').focus();
    return;
  }

  botonProducir.disabled = true;
  botonProducir.textContent = 'Registrando…';
  try {
    const resultado = await pedirApi('/api/produccion', conCuerpo('POST', { receta_id: recetaProduccion.id, porciones, consumo_real: lineas }));
    if (!resultado) return;
    if (!resultado.ok) {
      const { message, code } = resultado.datos.error;
      // 409: el stock cambió o no alcanza. Se refresca para que la vista previa muestre lo real.
      if (code === 'STOCK_INSUFICIENTE' || resultado.status === 409) {
        await cargarStockProduccion();
        actualizarConsumo();
      }
      mostrarError(elemento('error-produccion'), message);
      return;
    }

    const { produccion, saldos } = resultado.datos;
    const enAlerta = saldos.filter((s) => s.en_alerta).map((s) => s.insumo);
    campoPorciones.value = '';
    elemento('filas-consumo').querySelectorAll('input').forEach((entrada) => {
      entrada.value = '';
    });
    await cargarStockProduccion();
    actualizarConsumo();
    produccionVista = produccion.id;
    pintarDetalleProduccion(produccion);
    await cargarHistorial(campoFechaProduccion.dataset.hoy, { conservarDetalle: true });
    mostrarError(
      elemento('confirmacion-produccion'),
      // Evidencia de TC-15: el stock con que queda cada ingrediente, en el mismo mensaje.
      `Registradas ${produccion.porciones} porciones de ${produccion.receta}. Quedan: ${saldos.map((s) => `${s.insumo} ${conUnidadDe(s, s.stock_actual)}`).join(' · ')}.${enAlerta.length ? ` En alerta de stock mínimo: ${enAlerta.join(', ')}.` : ''}`
    );
  } catch {
    mostrarError(elemento('error-produccion'), ERROR_CONEXION);
  } finally {
    botonProducir.disabled = false;
    botonProducir.textContent = 'Registrar producción';
  }
}

/* ---------- Mermas (RF-09, RF-10) ---------- */

const TIPOS_MERMA = { TECNICA: 'Técnica', FACTOR_HUMANO: 'Factor humano' };
const NOTAS_TIPO_MERMA = {
  TECNICA: 'Cáscaras, recortes, semillas: lo que la preparación descarta.',
  FACTOR_HUMANO: 'Derrames, caídas, errores de preparación o de almacenamiento.',
};
const CAMPOS_MERMA = ['producto_id', 'cantidad', 'motivo'];

const formMerma = elemento('form-merma');
const selectMerma = elemento('merma-producto');
const cantidadMerma = elemento('merma-cantidad');
const botonMerma = elemento('boton-merma');
const filtroMermas = elemento('filtro-mermas');

let insumosMerma = [];

// Día de hoy en el navegador, en el formato de <input type="date">.
const hoyIso = () => {
  const hoy = new Date();
  return new Date(hoy.getTime() - hoy.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};
// Primer día del mes en curso: el período por defecto de historiales y reportes.
const inicioDeMes = () => `${hoyIso().slice(0, 8)}01`;

const insumoMerma = () => insumosMerma.find((p) => p.id === Number(selectMerma.value));

function actualizarAyudaMerma() {
  const producto = insumoMerma();
  const tipo = formMerma.elements.tipo.value;
  elemento('nota-tipo-merma').textContent = NOTAS_TIPO_MERMA[tipo];
  elemento('merma-unidad').textContent = producto ? `(${producto.unidad})` : '';
  const ayuda = elemento('merma-disponible');
  if (!producto) {
    ayuda.textContent = '';
    return;
  }
  const cantidad = Number(cantidadMerma.value);
  const valida = cantidadMerma.value !== '' && Number.isFinite(cantidad) && cantidad > 0;
  const saldo = valida ? redondear(producto.stock_actual - cantidad) : null;
  if (saldo === null) ayuda.textContent = `Disponible: ${conUnidadDe(producto, producto.stock_actual)}.`;
  else if (saldo < 0) ayuda.textContent = `Disponible: ${conUnidadDe(producto, producto.stock_actual)}. La merma no puede ser mayor.`;
  else ayuda.textContent = `El stock pasará de ${conUnidadDe(producto, producto.stock_actual)} a ${conUnidadDe(producto, saldo)}.`;
}

function pintarOpcionesMerma() {
  const elegido = selectMerma.value;
  selectMerma.replaceChildren(
    ...insumosMerma.map((p) => {
      const opcion = document.createElement('option');
      opcion.value = p.id;
      opcion.textContent = p.nombre;
      return opcion;
    })
  );
  if (insumosMerma.some((p) => String(p.id) === elegido)) selectMerma.value = elegido;
  actualizarAyudaMerma();
}

function crearFilaMerma(merma) {
  const fila = document.createElement('tr');
  const tipo = crearCelda('', 'Tipo');
  tipo.append(crearPastilla(TIPOS_MERMA[merma.tipo], merma.tipo === 'TECNICA' ? 'pastilla-inactiva' : 'pastilla-aviso'));
  fila.append(
    crearCelda(fechaLocal(merma.fecha), 'Fecha', 'celda-hora'),
    tipo,
    crearCelda(merma.insumo, 'Insumo', 'celda-nombre'),
    crearCelda(conUnidadDe(merma, merma.cantidad), 'Cantidad', 'num'),
    crearCelda(merma.motivo, 'Motivo'),
    crearCelda(merma.usuario ?? 'Sistema', 'Registró', merma.usuario ? '' : 'sin-dato')
  );
  return fila;
}

function crearFilaTotalMerma(total) {
  const fila = document.createElement('tr');
  fila.append(
    crearCelda(total.insumo, 'Insumo', 'celda-nombre'),
    crearCelda(total.tecnica ? conUnidadDe(total, total.tecnica) : '—', 'Técnica', total.tecnica ? 'num' : 'num sin-dato'),
    crearCelda(total.factor_humano ? conUnidadDe(total, total.factor_humano) : '—', 'Factor humano', total.factor_humano ? 'num' : 'num sin-dato'),
    crearCelda(conUnidadDe(total, total.total), 'Total', 'num celda-saldo')
  );
  return fila;
}

async function cargarHistorialMermas() {
  const tablaMermas = elemento('tabla-mermas');
  const estado = elemento('estado-mermas');
  const { desde, hasta } = filtroMermas.elements;
  mostrarError(elemento('error-mermas-filtro'), '');
  elemento('reintentar-mermas').hidden = true;
  estado.hidden = false;
  estado.textContent = 'Cargando mermas…';

  try {
    const consulta = new URLSearchParams({ desde: desde.value, hasta: hasta.value });
    const resultado = await pedirApi(`/api/mermas?${consulta}`);
    if (!resultado) return;
    if (resultado.status === 422) {
      estado.hidden = true;
      mostrarError(elemento('error-mermas-filtro'), resultado.datos.error.details.map((d) => d.mensaje).join(' '));
      return;
    }
    if (!resultado.ok) throw new Error(resultado.datos.error.message);

    const { mermas, total, totales_por_insumo: totales, mensaje } = resultado.datos;
    nota.textContent = `${total} ${total === 1 ? 'merma' : 'mermas'} en el período${puedeEscribir('mermas') ? '' : ' · Solo lectura para tu rol'}`;
    elemento('totales-mermas').hidden = totales.length === 0;
    elemento('filas-totales-mermas').replaceChildren(...totales.map(crearFilaTotalMerma));
    if (total === 0) {
      // TC-25: el período vacío se dice con las palabras del servidor.
      tablaMermas.hidden = true;
      estado.textContent = `${mensaje}.`;
      return;
    }
    // La más reciente arriba: es la que se acaba de registrar.
    elemento('filas-mermas').replaceChildren(...mermas.toReversed().map(crearFilaMerma));
    estado.hidden = true;
    tablaMermas.hidden = false;
  } catch {
    tablaMermas.hidden = true;
    estado.textContent = 'No se pudo cargar el historial de mermas.';
    elemento('reintentar-mermas').hidden = false;
  }
}

async function cargarInsumosMerma() {
  const resultado = await pedirApi('/api/inventario');
  if (!resultado?.ok) return;
  insumosMerma = resultado.datos.productos;
  pintarOpcionesMerma();
}

async function cargarMermas() {
  prepararVista(elemento('vista-mermas'), 'Mermas');
  const escribe = puedeEscribir('mermas');
  formMerma.hidden = !escribe;
  elemento('vista-mermas').classList.toggle('una-columna', !escribe);
  elemento('tabla-mermas').hidden = true;
  elemento('totales-mermas').hidden = true;
  if (!filtroMermas.elements.desde.value) {
    filtroMermas.elements.desde.value = inicioDeMes();
    filtroMermas.elements.hasta.value = hoyIso();
  }
  await Promise.all([cargarHistorialMermas(), escribe ? cargarInsumosMerma() : null]);
}

function limpiarErroresMerma() {
  mostrarError(elemento('error-merma'), '');
  CAMPOS_MERMA.forEach((campo) => {
    mostrarError(elemento(`error-merma-${campo}`), '');
    formMerma.elements[campo].removeAttribute('aria-invalid');
  });
}

function pintarErroresMerma(detalles = [], mensajeGeneral = '') {
  let primero = null;
  detalles.forEach(({ campo, mensaje }) => {
    if (!CAMPOS_MERMA.includes(campo)) return;
    mostrarError(elemento(`error-merma-${campo}`), mensaje);
    formMerma.elements[campo].setAttribute('aria-invalid', 'true');
    primero ??= formMerma.elements[campo];
  });
  if (primero) primero.focus();
  else mostrarError(elemento('error-merma'), mensajeGeneral);
}

function validarMerma() {
  const producto = insumoMerma();
  const errores = [];
  if (!producto) errores.push({ campo: 'producto_id', mensaje: 'Elige un insumo' });
  const cantidad = Number(cantidadMerma.value);
  if (cantidadMerma.value === '' || cantidadMerma.validity.badInput) errores.push({ campo: 'cantidad', mensaje: 'La cantidad es obligatoria' });
  else if (!(redondear(cantidad) > 0)) errores.push({ campo: 'cantidad', mensaje: 'La cantidad debe ser mayor que 0' });
  else if (producto && redondear(cantidad) > producto.stock_actual) {
    errores.push({ campo: 'cantidad', mensaje: `Solo hay ${conUnidadDe(producto, producto.stock_actual)} de ${producto.nombre}` });
  }
  if (!formMerma.elements.motivo.value.trim()) errores.push({ campo: 'motivo', mensaje: 'El motivo es obligatorio' });
  return errores;
}

async function registrarMerma(evento) {
  evento.preventDefault();
  limpiarErroresMerma();
  mostrarError(elemento('confirmacion-merma'), '');
  const errores = validarMerma();
  if (errores.length) {
    pintarErroresMerma(errores);
    return;
  }

  botonMerma.disabled = true;
  botonMerma.textContent = 'Registrando…';
  try {
    const cuerpo = {
      producto_id: Number(selectMerma.value),
      tipo: formMerma.elements.tipo.value,
      cantidad: Number(cantidadMerma.value),
      motivo: formMerma.elements.motivo.value,
    };
    const resultado = await pedirApi('/api/mermas', conCuerpo('POST', cuerpo));
    if (!resultado) return;
    if (!resultado.ok) {
      const { details, message, code } = resultado.datos.error;
      if (code === 'STOCK_INSUFICIENTE') pintarErroresMerma([{ campo: 'cantidad', mensaje: message }]);
      else pintarErroresMerma(details, message);
      if (resultado.status === 409 || resultado.status === 404) await cargarInsumosMerma();
      return;
    }

    const { merma, producto } = resultado.datos;
    cantidadMerma.value = '';
    formMerma.elements.motivo.value = '';
    // La merma recién registrada es de hoy: el filtro se extiende hasta hoy para que se vea.
    if (filtroMermas.elements.hasta.value < hoyIso()) filtroMermas.elements.hasta.value = hoyIso();
    await Promise.all([cargarInsumosMerma(), cargarHistorialMermas()]);
    mostrarError(
      elemento('confirmacion-merma'),
      `Merma registrada: ${conUnidadDe(merma, merma.cantidad)} de ${merma.insumo}. Queda ${conUnidadDe(producto, producto.stock_actual)}${producto.en_alerta ? ', en alerta de stock mínimo' : ''}.`
    );
  } catch {
    mostrarError(elemento('error-merma'), ERROR_CONEXION);
  } finally {
    botonMerma.disabled = false;
    botonMerma.textContent = 'Registrar merma';
    actualizarAyudaMerma();
  }
}

/* ---------- Reportes (RF-11, RF-12) ---------- */

const TIPOS_REPORTE = [
  ['inventario', 'Inventario'],
  ['kardex', 'Kardex por insumo'],
  ['produccion', 'Producción'],
  ['mermas', 'Mermas'],
];
const formReporte = elemento('form-reporte');
const selectTipoReporte = elemento('reporte-tipo');
const selectInsumoReporte = elemento('reporte-insumo');
const formatoPorcentajeReporte = new Intl.NumberFormat('es-SV', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

function textoDeValor(valor, formato) {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (formato === 'cantidad' || formato === 'entero') return formatoCantidad.format(valor);
  if (formato === 'porcentaje') return `${formatoPorcentajeReporte.format(valor)} %`;
  if (formato === 'fechaHora') return fechaLocal(valor);
  return String(valor);
}

const esNumerico = (formato) => ['cantidad', 'entero', 'porcentaje'].includes(formato);

function consultaReporte(formato) {
  const { tipo, desde, hasta } = formReporte.elements;
  const consulta = new URLSearchParams({ desde: desde.value, hasta: hasta.value });
  if (tipo.value === 'kardex') consulta.set('producto_id', selectInsumoReporte.value);
  if (formato) consulta.set('formato', formato);
  return `/api/reportes/${tipo.value}?${consulta}`;
}

// Una tabla por sección, con la misma definición de columnas que usan el PDF y el Excel.
function crearSeccionReporte(seccion) {
  const bloque = document.createElement('section');
  bloque.className = 'reporte-seccion';
  const titulo = document.createElement('h3');
  titulo.textContent = seccion.titulo;
  bloque.append(titulo);

  if (seccion.filas.length === 0) {
    const vacio = document.createElement('p');
    vacio.className = 'estado';
    vacio.textContent = `${seccion.vacio}.`;
    bloque.append(vacio);
    return bloque;
  }

  const tabla = document.createElement('table');
  tabla.className = 'tabla';
  const encabezado = document.createElement('tr');
  seccion.columnas.forEach((c) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = c.titulo;
    if (esNumerico(c.formato)) th.className = 'num';
    encabezado.append(th);
  });
  const thead = document.createElement('thead');
  thead.append(encabezado);
  const tbody = document.createElement('tbody');
  tbody.append(
    ...seccion.filas.map((fila) => {
      const tr = document.createElement('tr');
      seccion.columnas.forEach((c, i) => {
        const valor = fila[c.clave];
        const clases = [esNumerico(c.formato) && 'num', i === 0 && c.formato === 'texto' && 'celda-nombre', valor === 'Bajo mínimo' && 'cifra-alerta', (valor === null || valor === '') && 'sin-dato'];
        tr.append(crearCelda(textoDeValor(valor, c.formato), c.titulo, clases.filter(Boolean).join(' ')));
      });
      return tr;
    })
  );
  tabla.append(thead, tbody);
  bloque.append(tabla);
  return bloque;
}

function pintarReporte(reporte) {
  elemento('reporte-titulo').textContent = reporte.titulo;
  elemento('reporte-periodo').textContent = [`Período: ${reporte.periodo}`, reporte.subtitulo].filter(Boolean).join(' · ');
  elemento('reporte-resumen').replaceChildren(
    ...reporte.resumen.map((r) => {
      const grupo = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = r.etiqueta;
      const dd = document.createElement('dd');
      dd.textContent = `${textoDeValor(r.valor, r.formato ?? 'entero')}${r.unidad ? ` ${r.unidad}` : ''}`;
      grupo.append(dt, dd);
      return grupo;
    })
  );
  if (reporte.sin_registros) {
    // TC-25: un solo aviso con las palabras del servidor, en vez de una tabla vacía por sección.
    // Las descargas siguen disponibles: el PDF y el Excel también dicen "sin registros".
    const aviso = document.createElement('p');
    aviso.className = 'estado';
    aviso.setAttribute('role', 'status');
    aviso.textContent = `${reporte.mensaje} (${reporte.periodo}). Prueba con otro rango de fechas.`;
    elemento('reporte-secciones').replaceChildren(aviso);
  } else {
    elemento('reporte-secciones').replaceChildren(...reporte.secciones.map(crearSeccionReporte));
  }
  // Las descargas piden exactamente el mismo filtro que se está viendo.
  elemento('descargar-pdf').href = consultaReporte('pdf');
  elemento('descargar-xlsx').href = consultaReporte('xlsx');
  elemento('reporte').hidden = false;
}

async function verReporte(evento) {
  evento?.preventDefault();
  mostrarError(elemento('error-reporte'), '');
  const boton = elemento('boton-reporte');
  boton.disabled = true;
  boton.textContent = 'Generando…';
  try {
    const resultado = await pedirApi(consultaReporte());
    if (!resultado) return;
    if (!resultado.ok) {
      const { details, message } = resultado.datos.error;
      elemento('reporte').hidden = true;
      mostrarError(elemento('error-reporte'), details?.map((d) => d.mensaje).join(' ') || message);
      return;
    }
    pintarReporte(resultado.datos.reporte);
  } catch {
    mostrarError(elemento('error-reporte'), ERROR_CONEXION);
  } finally {
    boton.disabled = false;
    boton.textContent = 'Ver reporte';
  }
}

function actualizarFiltroReporte() {
  elemento('campo-reporte-insumo').hidden = selectTipoReporte.value !== 'kardex';
  elemento('reporte').hidden = true;
}

async function cargarReportes() {
  prepararVista(elemento('vista-reportes'), 'Reportes', 'Inventario, kardex, producción y mermas por período, exportables a PDF y Excel.');
  if (!selectTipoReporte.options.length) {
    selectTipoReporte.append(
      ...TIPOS_REPORTE.map(([valor, texto]) => {
        const opcion = document.createElement('option');
        opcion.value = valor;
        opcion.textContent = texto;
        return opcion;
      })
    );
    formReporte.elements.desde.value = inicioDeMes();
    formReporte.elements.hasta.value = hoyIso();
  }
  const resultado = await pedirApi('/api/productos');
  if (resultado?.ok) {
    const elegido = selectInsumoReporte.value;
    selectInsumoReporte.replaceChildren(
      ...resultado.datos.productos.map((p) => {
        const opcion = document.createElement('option');
        opcion.value = p.id;
        opcion.textContent = p.nombre;
        return opcion;
      })
    );
    if (elegido) selectInsumoReporte.value = elegido;
  }
  actualizarFiltroReporte();
  await verReporte();
}

/* ---------- Panel (RF-14) ---------- */

const filtroPanel = elemento('filtro-panel');
const formatoDiaLargo = new Intl.DateTimeFormat('es-SV', { weekday: 'long', day: 'numeric', month: 'long' });

// Celda de acciones sin etiqueta: en el teléfono la acción no necesita un rótulo encima (como en Insumos).
function celdaAcciones(...hijos) {
  const celda = document.createElement('td');
  celda.className = 'col-acciones';
  celda.append(...hijos);
  return celda;
}

// Insumo que se pidió comprar desde el stock crítico: Compras lo deja elegido (TC-31 → RF-13).
let compraPendiente = null;

function pintarCritico({ insumos, total }) {
  const pide = puedeEscribir('compras');
  elemento('panel-critico-total').textContent = total;
  elemento('panel-critico-texto').textContent = total === 1 ? 'insumo en su mínimo o por debajo' : 'insumos en su mínimo o por debajo';
  elemento('panel-critico-total').parentElement.classList.toggle('hay-critico', total > 0);
  elemento('panel-ir-compras').hidden = !pide;
  elemento('col-pedir').hidden = !pide;

  elemento('filas-critico').replaceChildren(
    ...insumos.map((insumo) => {
      const fila = document.createElement('tr');
      fila.className = 'fila-critica';
      fila.append(
        crearCelda(insumo.nombre, 'Insumo', 'celda-nombre'),
        crearCelda(conUnidadDe(insumo, insumo.stock_actual), 'Stock', 'num cifra-critica'),
        crearCelda(conUnidadDe(insumo, insumo.stock_minimo), 'Mínimo', 'num'),
        insumo.faltante > 0
          ? crearCelda(conUnidadDe(insumo, insumo.faltante), 'Falta', 'num')
          : crearCelda('En el mínimo', 'Falta', 'num sin-dato')
      );
      if (pide) {
        fila.append(
          celdaAcciones(
            crearAccion('Pedir', `Pedir compra de ${insumo.nombre}`, 'accion', () => {
              compraPendiente = insumo.id;
              location.hash = '#/compras';
            })
          )
        );
      }
      return fila;
    })
  );
  elemento('tabla-critico').hidden = total === 0;
  elemento('vacio-critico').hidden = total > 0;
}

function pintarProduccionPanel({ producciones, total, total_porciones: porciones }) {
  elemento('panel-porciones').textContent = porciones;
  elemento('panel-porciones-texto').textContent =
    `${porciones === 1 ? 'porción' : 'porciones'} en ${total} ${total === 1 ? 'producción' : 'producciones'}`;
  elemento('panel-ir-produccion').hidden = !modulosPermitidos.get('produccion')?.disponible;

  elemento('lista-produccion-panel').replaceChildren(
    ...producciones.map((p) => {
      const item = document.createElement('li');
      const hora = document.createElement('span');
      hora.className = 'hora';
      hora.textContent = horaLocal(p.fecha);
      const receta = document.createElement('span');
      receta.className = 'receta';
      receta.textContent = p.receta;
      const cantidad = document.createElement('span');
      cantidad.className = 'porciones';
      cantidad.textContent = `${p.porciones} ${p.porciones === 1 ? 'porción' : 'porciones'}`;
      item.append(hora, receta, cantidad);
      return item;
    })
  );
  elemento('lista-produccion-panel').hidden = total === 0;
  elemento('vacio-produccion').hidden = total > 0;
}

function pintarMermasPanel(mermas) {
  const { registros, tecnicas, factor_humano: humano, por_insumo: porInsumo } = mermas;
  elemento('panel-mermas-total').textContent = registros;
  elemento('panel-mermas-texto').textContent =
    registros === 0
      ? 'mermas'
      : `${registros === 1 ? 'merma' : 'mermas'}: ${tecnicas} ${tecnicas === 1 ? 'técnica' : 'técnicas'} y ${humano} por factor humano`;

  elemento('filas-mermas-panel').replaceChildren(
    ...porInsumo.map((t) => {
      const fila = document.createElement('tr');
      // Las cantidades no se suman entre insumos (libras y litros): cada fila con su unidad.
      fila.append(
        crearCelda(t.insumo, 'Insumo', 'celda-nombre'),
        crearCelda(conUnidadDe(t, t.tecnica), 'Técnica', 'num'),
        crearCelda(conUnidadDe(t, t.factor_humano), 'Factor humano', 'num'),
        crearCelda(conUnidadDe(t, t.total), 'Total', 'num celda-saldo'),
        crearCelda(String(t.registros), 'Registros', 'num')
      );
      return fila;
    })
  );
  elemento('tabla-mermas-panel').hidden = registros === 0;
  const vacio = elemento('vacio-mermas-panel');
  vacio.hidden = registros > 0;
  vacio.textContent = `${mermas.mensaje ?? ''}.`;
}

async function cargarDatosPanel() {
  const carga = cargaVigente;
  const estado = elemento('estado-panel');
  const { desde, hasta } = filtroPanel.elements;
  mostrarError(elemento('error-panel'), '');
  elemento('reintentar-panel').hidden = true;

  try {
    const consulta = new URLSearchParams({ desde: desde.value, hasta: hasta.value });
    const resultado = await pedirApi(`/api/dashboard?${consulta}`);
    if (!resultado || carga !== cargaVigente) return;
    if (resultado.status === 422) {
      mostrarError(elemento('error-panel'), resultado.datos.error.details.map((d) => d.mensaje).join(' '));
      return;
    }
    if (!resultado.ok) throw new Error(resultado.datos.error.message);

    const { panel } = resultado.datos;
    const fecha = new Date(`${panel.fecha}T12:00:00`);
    nota.textContent = `Hoy, ${formatoDiaLargo.format(fecha)}${panel.parcial ? ' · Vista parcial para tu rol' : ''}`;
    // Solo se muestran los bloques que el servidor envió para este rol.
    const bloques = { produccion: 'panel-produccion', stock_critico: 'panel-critico', mermas: 'panel-mermas' };
    Object.entries(bloques).forEach(([clave, id]) => {
      elemento(id).hidden = !panel.secciones.includes(clave);
    });
    elemento('vista-dashboard').classList.toggle('panel-un-bloque', panel.secciones.length === 1);
    if (panel.stock_critico) pintarCritico(panel.stock_critico);
    if (panel.produccion) pintarProduccionPanel(panel.produccion);
    if (panel.mermas) pintarMermasPanel(panel.mermas);
    estado.hidden = true;
  } catch {
    if (carga !== cargaVigente) return;
    ['panel-critico', 'panel-produccion', 'panel-mermas'].forEach((id) => {
      elemento(id).hidden = true;
    });
    estado.hidden = false;
    estado.textContent = 'No se pudo cargar el panel.';
    elemento('reintentar-panel').hidden = false;
  }
}

async function cargarPanel() {
  prepararVista(elemento('vista-dashboard'), 'Panel');
  if (!filtroPanel.elements.desde.value) {
    filtroPanel.elements.desde.value = inicioDeMes();
    filtroPanel.elements.hasta.value = hoyIso();
  }
  const estado = elemento('estado-panel');
  if (['panel-critico', 'panel-produccion', 'panel-mermas'].every((id) => elemento(id).hidden)) {
    estado.hidden = false;
    estado.textContent = 'Cargando panel…';
  }
  await cargarDatosPanel();
}

/* ---------- Compras (RF-13) ---------- */

const formRequisicion = elemento('form-requisicion');
const selectFamilia = elemento('req-familia');
const selectInsumoCompra = elemento('req-producto');
const selectProveedor = elemento('req-proveedor');
const cantidadCompra = elemento('req-cantidad');
const CAMPOS_REQUISICION = ['familia', 'producto_id', 'cantidad', 'proveedor_id'];

let insumosCompra = [];
let factorCompra = 3;

const tipoRequisicion = () => formRequisicion.elements.tipo.value;
const insumoCompra = () => insumosCompra.find((p) => p.id === Number(selectInsumoCompra.value));
// Misma fórmula que el servidor (compraService.cantidadAComprar), solo para orientar antes de emitir.
const sugeridaDe = (p) => redondear(Math.max(0, p.stock_minimo * factorCompra - p.stock_actual));

function limpiarErroresRequisicion() {
  mostrarError(elemento('error-requisicion'), '');
  CAMPOS_REQUISICION.forEach((campo) => {
    mostrarError(elemento(`error-req-${campo}`), '');
    formRequisicion.elements[campo].removeAttribute('aria-invalid');
  });
}

function pintarErroresRequisicion(detalles = [], mensajeGeneral = '') {
  limpiarErroresRequisicion();
  const sinCampo = [];
  detalles.forEach(({ campo, mensaje }) => {
    if (!CAMPOS_REQUISICION.includes(campo)) {
      sinCampo.push(mensaje);
      return;
    }
    mostrarError(elemento(`error-req-${campo}`), mensaje);
    formRequisicion.elements[campo].setAttribute('aria-invalid', 'true');
  });
  if (detalles.length) formRequisicion.querySelector('[aria-invalid="true"]')?.focus();
  mostrarError(elemento('error-requisicion'), sinCampo.join(' ') || mensajeGeneral);
}

function actualizarTipoRequisicion() {
  const porFamilia = tipoRequisicion() === 'FAMILIA';
  elemento('campo-req-familia').hidden = !porFamilia;
  elemento('campo-req-producto').hidden = porFamilia;
  elemento('campo-req-cantidad').hidden = porFamilia;
  elemento('nota-tipo-requisicion').textContent = porFamilia
    ? `Pide los insumos de la familia que están por debajo de ${factorCompra} veces su stock mínimo.`
    : 'Pide un solo insumo, con la cantidad sugerida o la que indiques.';
  limpiarErroresRequisicion();
  actualizarAyudaInsumoCompra();
}

function actualizarAyudaInsumoCompra() {
  const insumo = insumoCompra();
  const ayuda = elemento('ayuda-req-producto');
  if (!insumo) {
    ayuda.textContent = '';
    return;
  }
  const sugerida = sugeridaDe(insumo);
  ayuda.textContent = `Stock ${conUnidadDe(insumo, insumo.stock_actual)} · mínimo ${conUnidadDe(insumo, insumo.stock_minimo)} · ${
    sugerida > 0 ? `sugerido ${conUnidadDe(insumo, sugerida)}` : 'stock suficiente: indica la cantidad'
  }`;
}

function opcion(valor, texto, { deshabilitada = false } = {}) {
  const nodo = document.createElement('option');
  nodo.value = valor;
  nodo.textContent = texto;
  nodo.disabled = deshabilitada;
  return nodo;
}

function pintarFamilias(familias) {
  const elegida = selectFamilia.value;
  selectFamilia.replaceChildren(
    ...(familias.length
      ? familias.map((f) => opcion(f.familia, f.por_comprar ? `${f.familia} · ${f.por_comprar} por comprar` : `${f.familia} · al día`))
      : [opcion('', 'Ningún insumo tiene familia', { deshabilitada: true })])
  );
  // Por defecto, la primera familia que de verdad necesita compra.
  const sugerida = familias.find((f) => f.por_comprar > 0)?.familia;
  if (familias.some((f) => f.familia === elegida)) selectFamilia.value = elegida;
  else if (sugerida) selectFamilia.value = sugerida;
}

function pintarInsumosCompra() {
  const elegido = compraPendiente ?? Number(selectInsumoCompra.value);
  selectInsumoCompra.replaceChildren(
    ...insumosCompra.map((p) => opcion(p.id, sugeridaDe(p) > 0 ? `${p.nombre} · por comprar` : p.nombre))
  );
  if (insumosCompra.some((p) => p.id === elegido)) selectInsumoCompra.value = elegido;
  actualizarAyudaInsumoCompra();
  pintarPorComprar();
}

// Elegir un insumo de "Por comprar ahora" prepara una requisición específica con él.
function prepararEspecifica(insumo) {
  formRequisicion.elements.tipo.value = 'ESPECIFICA';
  selectInsumoCompra.value = insumo.id;
  cantidadCompra.value = '';
  actualizarTipoRequisicion();
  selectProveedor.focus();
}

function pintarPorComprar() {
  const pendientes = insumosCompra
    .map((p) => ({ ...p, sugerida: sugeridaDe(p) }))
    .filter((p) => p.sugerida > 0)
    .toSorted((a, b) => b.sugerida / (b.stock_minimo * factorCompra) - a.sugerida / (a.stock_minimo * factorCompra));
  elemento('nota-por-comprar').textContent = `Sugerido = ${factorCompra} × stock mínimo − stock actual.`;
  elemento('filas-por-comprar').replaceChildren(
    ...pendientes.map((p) => {
      const fila = document.createElement('tr');
      const accion = celdaAcciones(crearAccion('Pedir', `Preparar una requisición de ${p.nombre}`, 'accion', () => prepararEspecifica(p)));
      fila.append(
        crearCelda(p.nombre, 'Insumo', 'celda-nombre'),
        crearCelda(p.familia ?? '—', 'Familia', p.familia ? '' : 'sin-dato'),
        crearCelda(conUnidadDe(p, p.stock_actual), 'Stock', p.stock_actual <= p.stock_minimo ? 'num cifra-critica' : 'num'),
        crearCelda(conUnidadDe(p, p.stock_minimo), 'Mínimo', 'num'),
        crearCelda(conUnidadDe(p, p.sugerida), 'Sugerido', 'num celda-saldo'),
        accion
      );
      return fila;
    })
  );
  elemento('tabla-por-comprar').hidden = pendientes.length === 0;
  elemento('vacio-por-comprar').hidden = pendientes.length > 0;
}

function pintarProveedores(proveedores, elegido = Number(selectProveedor.value)) {
  selectProveedor.replaceChildren(
    ...(proveedores.length
      ? proveedores.map((p) => opcion(p.id, p.nombre))
      : [opcion('', 'Agrega un proveedor primero', { deshabilitada: true })])
  );
  if (proveedores.some((p) => p.id === elegido)) selectProveedor.value = elegido;
}

const rutaExportar = (requisicion, formato) => `/api/compras/requisiciones/${requisicion.id}/exportar?formato=${formato}`;
const textoPedido = (r) => (r.tipo === 'FAMILIA' ? `Familia ${r.familia}` : 'Específica');

function crearDescargas(requisicion) {
  const contenedor = document.createElement('span');
  contenedor.className = 'descargas';
  [
    ['csv', 'CSV'],
    ['xlsx', 'Excel'],
  ].forEach(([formato, texto]) => {
    const enlace = document.createElement('a');
    enlace.className = 'enlace';
    enlace.href = rutaExportar(requisicion, formato);
    enlace.download = '';
    enlace.textContent = texto;
    enlace.setAttribute('aria-label', `Descargar ${requisicion.numero_orden} en ${texto}`);
    contenedor.append(enlace);
  });
  return contenedor;
}

function crearFilaRequisicion(r) {
  const fila = document.createElement('tr');
  const descargas = celdaAcciones(crearDescargas(r));
  fila.append(
    crearCelda(r.numero_orden, 'Nº de orden', 'celda-nombre'),
    crearCelda(fechaLocal(r.fecha), 'Fecha', 'celda-hora'),
    crearCelda(textoPedido(r), 'Pedido'),
    crearCelda(r.proveedor, 'Proveedor'),
    crearCelda(String(r.insumos), 'Insumos', 'num'),
    descargas
  );
  return fila;
}

function mostrarOrden(r) {
  elemento('titulo-orden').textContent = `Orden ${r.numero_orden} emitida`;
  elemento('subtitulo-orden').textContent = `${r.proveedor} · ${textoPedido(r)} · ${fechaLocal(r.fecha)}`;
  elemento('orden-csv').href = rutaExportar(r, 'csv');
  elemento('orden-xlsx').href = rutaExportar(r, 'xlsx');
  elemento('filas-orden').replaceChildren(
    ...r.detalle.map((d) => {
      const fila = document.createElement('tr');
      fila.append(
        crearCelda(d.insumo, 'Insumo', 'celda-nombre'),
        crearCelda(conUnidadDe(d, d.stock_actual), 'Stock actual', 'num'),
        crearCelda(conUnidadDe(d, d.stock_minimo), 'Mínimo', 'num'),
        crearCelda(conUnidadDe(d, d.cantidad_sugerida), 'A comprar', 'num celda-saldo')
      );
      return fila;
    })
  );
  const tarjeta = elemento('orden-emitida');
  tarjeta.hidden = false;
  tarjeta.focus({ preventScroll: true });
  tarjeta.scrollIntoView({ block: 'nearest' });
}

async function cargarRequisiciones() {
  const tabla = elemento('tabla-requisiciones');
  const estado = elemento('estado-requisiciones');
  elemento('reintentar-requisiciones').hidden = true;
  try {
    const resultado = await pedirApi('/api/compras/requisiciones');
    if (!resultado) return;
    if (!resultado.ok) throw new Error(resultado.datos.error.message);
    const { requisiciones, total } = resultado.datos;
    elemento('filas-requisiciones').replaceChildren(...requisiciones.map(crearFilaRequisicion));
    tabla.hidden = total === 0;
    estado.hidden = total > 0;
    estado.textContent = 'Aún no se emite ninguna requisición.';
  } catch {
    tabla.hidden = true;
    estado.hidden = false;
    estado.textContent = 'No se pudieron cargar las requisiciones.';
    elemento('reintentar-requisiciones').hidden = false;
  }
}

async function cargarOpcionesCompra() {
  const [familias, productos, proveedores] = await Promise.all([
    pedirApi('/api/compras/familias'),
    pedirApi('/api/productos'),
    pedirApi('/api/compras/proveedores'),
  ]);
  if (familias?.ok) {
    factorCompra = familias.datos.factor_reposicion;
    pintarFamilias(familias.datos.familias);
  }
  if (productos?.ok) {
    insumosCompra = productos.datos.productos;
    pintarInsumosCompra();
  }
  if (proveedores?.ok) pintarProveedores(proveedores.datos.proveedores);
}

async function cargarCompras() {
  prepararVista(elemento('vista-compras'), 'Compras', 'Requisiciones por familia o por insumo, con proveedor y número de orden.');
  elemento('orden-emitida').hidden = true;
  if (compraPendiente) formRequisicion.elements.tipo.value = 'ESPECIFICA';
  await Promise.all([cargarRequisiciones(), cargarOpcionesCompra()]);
  actualizarTipoRequisicion();
  if (compraPendiente) {
    compraPendiente = null;
    selectProveedor.focus();
  }
}

function validarRequisicion() {
  const errores = [];
  if (tipoRequisicion() === 'FAMILIA' && !selectFamilia.value) errores.push({ campo: 'familia', mensaje: 'Elige una familia' });
  if (tipoRequisicion() === 'ESPECIFICA') {
    if (!insumoCompra()) errores.push({ campo: 'producto_id', mensaje: 'Elige un insumo' });
    if (cantidadCompra.validity.badInput) errores.push({ campo: 'cantidad', mensaje: 'La cantidad debe ser un número' });
    else if (cantidadCompra.value !== '' && !(redondear(Number(cantidadCompra.value)) > 0)) {
      errores.push({ campo: 'cantidad', mensaje: 'La cantidad debe ser mayor que 0' });
    }
  }
  if (!selectProveedor.value) errores.push({ campo: 'proveedor_id', mensaje: 'Elige un proveedor' });
  return errores;
}

async function emitirRequisicion(evento) {
  evento.preventDefault();
  const errores = validarRequisicion();
  if (errores.length) {
    pintarErroresRequisicion(errores);
    return;
  }
  limpiarErroresRequisicion();

  const cuerpo =
    tipoRequisicion() === 'FAMILIA'
      ? { tipo: 'FAMILIA', familia: selectFamilia.value, proveedor_id: Number(selectProveedor.value) }
      : {
          tipo: 'ESPECIFICA',
          producto_id: Number(selectInsumoCompra.value),
          proveedor_id: Number(selectProveedor.value),
          ...(cantidadCompra.value !== '' && { cantidad: Number(cantidadCompra.value) }),
        };

  const boton = elemento('boton-requisicion');
  boton.disabled = true;
  boton.textContent = 'Emitiendo…';
  try {
    const resultado = await pedirApi('/api/compras/requisiciones', conCuerpo('POST', cuerpo));
    if (!resultado) return;
    if (!resultado.ok) {
      const { details, message } = resultado.datos.error;
      // 409/404: el mensaje del servidor explica el porqué (p. ej. ningún insumo de la familia necesita compra).
      pintarErroresRequisicion(details ?? [], resultado.status === 422 ? '' : message);
      return;
    }
    mostrarOrden(resultado.datos.requisicion);
    cantidadCompra.value = '';
    await Promise.all([cargarRequisiciones(), cargarOpcionesCompra()]);
  } catch {
    mostrarError(elemento('error-requisicion'), ERROR_CONEXION);
  } finally {
    boton.disabled = false;
    boton.textContent = 'Emitir requisición';
  }
}

async function agregarProveedor() {
  const campo = elemento('prov-nombre');
  const error = elemento('error-prov-nombre');
  mostrarError(error, '');
  if (!campo.value.trim()) {
    mostrarError(error, 'El nombre es obligatorio');
    campo.focus();
    return;
  }
  try {
    const resultado = await pedirApi('/api/compras/proveedores', conCuerpo('POST', { nombre: campo.value }));
    if (!resultado) return;
    if (!resultado.ok) {
      const { details, message } = resultado.datos.error;
      mostrarError(error, details?.[0]?.mensaje ?? message);
      return;
    }
    const lista = await pedirApi('/api/compras/proveedores');
    if (lista?.ok) pintarProveedores(lista.datos.proveedores, resultado.datos.proveedor.id);
    campo.value = '';
    elemento('nuevo-proveedor').open = false;
    selectProveedor.focus();
  } catch {
    mostrarError(error, ERROR_CONEXION);
  }
}

/* ---------- Eventos ---------- */

formLogin.addEventListener('submit', async (evento) => {
  evento.preventDefault();

  const username = campoUsuario.value.trim();
  const password = campoPassword.value;
  const faltantes = [!username && campoUsuario, !password && campoPassword].filter(Boolean);

  mostrarError(avisoLogin, '');

  if (faltantes.length) {
    marcarInvalidos(...faltantes);
    mostrarError(errorLogin, 'Escribe tu usuario y tu contraseña.');
    faltantes[0].focus();
    return;
  }

  marcarInvalidos();
  mostrarError(errorLogin, '');
  botonLogin.disabled = true;
  botonLogin.textContent = 'Verificando…';

  try {
    const { ok, datos } = await pedirJson('/api/auth/login', conCuerpo('POST', { username, password }));

    if (ok) {
      formLogin.reset();
      ocultarClave();
      avisoMayusculas.hidden = true;
      mostrarApp(datos.usuario, datos.menu);
    } else {
      campoPassword.value = '';
      marcarInvalidos(campoUsuario, campoPassword);
      mostrarError(errorLogin, datos.error.message);
      campoPassword.focus();
    }
  } catch {
    mostrarError(errorLogin, ERROR_CONEXION);
  } finally {
    botonLogin.disabled = false;
    botonLogin.textContent = 'Entrar';
  }
});

botonVerClave.addEventListener('click', () => {
  if (campoPassword.type === 'password') {
    campoPassword.type = 'text';
    botonVerClave.textContent = 'Ocultar';
    botonVerClave.setAttribute('aria-pressed', 'true');
    botonVerClave.setAttribute('aria-label', 'Ocultar contraseña');
  } else {
    ocultarClave();
  }
  campoPassword.focus();
});

['keydown', 'keyup'].forEach((tipo) => {
  campoPassword.addEventListener(tipo, (evento) => {
    avisoMayusculas.hidden = !evento.getModifierState?.('CapsLock');
  });
});
campoPassword.addEventListener('blur', () => {
  avisoMayusculas.hidden = true;
});

formInsumo.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  limpiarErroresInsumo();

  const erroresCantidad = validarCantidades();
  if (erroresCantidad.length) {
    pintarErroresInsumo(erroresCantidad);
    return;
  }

  botonGuardar.disabled = true;
  botonGuardar.textContent = 'Guardando…';

  const opciones = insumoEnEdicion
    ? [`/api/productos/${insumoEnEdicion.id}`, conCuerpo('PUT', leerFormularioInsumo())]
    : ['/api/productos', conCuerpo('POST', leerFormularioInsumo())];

  try {
    const resultado = await pedirApi(...opciones);
    if (!resultado) return;

    if (resultado.ok) {
      dialogoInsumo.close();
      await cargarInsumos();
    } else {
      const { details, message } = resultado.datos.error;
      pintarErroresInsumo(details, message);
    }
  } catch {
    mostrarError(errorDialogo, ERROR_CONEXION);
  } finally {
    botonGuardar.disabled = false;
    botonGuardar.textContent = 'Guardar';
  }
});

campoStockInicial.addEventListener('input', alEscribirStockInicial);
formInsumo.elements.unidad.addEventListener('change', actualizarNotaStock);

// Un solo botón "Nuevo" en la cabecera: abre el formulario del módulo visible.
botonNuevo.addEventListener('click', () => {
  if (moduloDeLaRuta() === 'recetas') abrirDialogoReceta(null);
  else abrirNuevo();
});

formMovimiento.addEventListener('submit', registrarMovimiento);
formMovimiento.addEventListener('change', (evento) => {
  if (evento.target.name === 'tipo' || evento.target === selectMovimiento) {
    limpiarErroresMovimiento();
    mostrarError(elemento('confirmacion-movimiento'), '');
    if (evento.target === selectMovimiento) elegirInsumo(Number(selectMovimiento.value));
    actualizarAyudaMovimiento();
  }
});
cantidadMovimiento.addEventListener('input', () => {
  mostrarError(elemento('error-mov-cantidad'), '');
  cantidadMovimiento.removeAttribute('aria-invalid');
  actualizarAyudaMovimiento();
});
elemento('reintentar-existencias').addEventListener('click', cargarKardex);

formReceta.addEventListener('submit', guardarReceta);
elemento('agregar-ingrediente').addEventListener('click', () => agregarIngrediente().querySelector('select').focus());
elemento('cancelar-receta').addEventListener('click', () => dialogoReceta.close());
elemento('reintentar-recetas').addEventListener('click', cargarRecetas);
elemento('boton-confirmar').addEventListener('click', eliminarReceta);

formProduccion.addEventListener('submit', registrarProduccion);
selectReceta.addEventListener('change', () => {
  limpiarErroresProduccion();
  elegirRecetaProduccion();
});
campoPorciones.addEventListener('input', () => {
  mostrarError(elemento('error-prod-porciones'), '');
  campoPorciones.removeAttribute('aria-invalid');
  actualizarConsumo();
});
campoFechaProduccion.addEventListener('change', () => {
  if (campoFechaProduccion.value) cargarHistorial(campoFechaProduccion.value);
});
elemento('reintentar-producciones').addEventListener('click', cargarProduccionVista);

formMerma.addEventListener('submit', registrarMerma);
formMerma.addEventListener('change', (evento) => {
  if (evento.target.name === 'tipo' || evento.target === selectMerma) {
    limpiarErroresMerma();
    actualizarAyudaMerma();
  }
});
cantidadMerma.addEventListener('input', () => {
  mostrarError(elemento('error-merma-cantidad'), '');
  cantidadMerma.removeAttribute('aria-invalid');
  actualizarAyudaMerma();
});
filtroMermas.addEventListener('submit', (evento) => {
  evento.preventDefault();
  cargarHistorialMermas();
});
elemento('reintentar-mermas').addEventListener('click', cargarHistorialMermas);

filtroPanel.addEventListener('submit', (evento) => {
  evento.preventDefault();
  cargarDatosPanel();
});
elemento('reintentar-panel').addEventListener('click', cargarPanel);

formRequisicion.addEventListener('submit', emitirRequisicion);
formRequisicion.addEventListener('change', (evento) => {
  if (evento.target.name === 'tipo') actualizarTipoRequisicion();
  if (evento.target === selectInsumoCompra) actualizarAyudaInsumoCompra();
  if (CAMPOS_REQUISICION.includes(evento.target.name)) {
    mostrarError(elemento(`error-req-${evento.target.name}`), '');
    evento.target.removeAttribute('aria-invalid');
  }
});
elemento('boton-proveedor').addEventListener('click', agregarProveedor);
elemento('prov-nombre').addEventListener('keydown', (evento) => {
  // Enter dentro del formulario emitiría la requisición: aquí agrega el proveedor.
  if (evento.key === 'Enter') {
    evento.preventDefault();
    agregarProveedor();
  }
});
elemento('reintentar-requisiciones').addEventListener('click', cargarRequisiciones);

formReporte.addEventListener('submit', verReporte);
selectTipoReporte.addEventListener('change', actualizarFiltroReporte);
botonReintentar.addEventListener('click', cargarInsumos);
elemento('reintentar-usuarios').addEventListener('click', cargarUsuarios);
elemento('boton-cancelar').addEventListener('click', () => dialogoInsumo.close());

botonAbrirMenu.addEventListener('click', abrirMenu);
elemento('cerrar-menu').addEventListener('click', cerrarMenu);

// Pulsar el módulo ya abierto no cambia la ruta: el menú del teléfono debe cerrarse igual.
menu.addEventListener('click', (evento) => {
  if (evento.target.closest('a')) cerrarMenu();
});

document.addEventListener('keydown', (evento) => {
  if (evento.key === 'Escape') cerrarMenu();
});

window.matchMedia('(min-width: 1001px)').addEventListener('change', cerrarMenu);

// Cada cambio de módulo revalida el rol: si la administración lo cambió, el menú se actualiza ya.
window.addEventListener('hashchange', async () => {
  try {
    await refrescarPermisos();
  } catch {
    // Sin conexión se navega con el menú conocido; cada vista muestra su propio error al cargar.
  }
  navegar();
});

elemento('boton-salir').addEventListener('click', async () => {
  mostrarError(errorApp, '');
  try {
    await pedirJson('/api/auth/logout', { method: 'POST' });
    // La siguiente persona que entre empieza en su propio inicio, no en la ruta anterior.
    history.replaceState(null, '', location.pathname);
    mostrarLogin();
  } catch {
    mostrarError(errorApp, ERROR_CONEXION);
  }
});

async function restaurarSesion() {
  try {
    const { ok, datos } = await pedirJson('/api/auth/me');
    if (ok) mostrarApp(datos.usuario, datos.menu);
    else mostrarLogin();
  } catch {
    mostrarLogin({ error: ERROR_CONEXION });
  }
}

restaurarSesion();
