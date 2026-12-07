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

const VISTAS = ['vista-dashboard', 'vista-compras', 'vista-insumos', 'vista-movimientos', 'vista-recetas', 'vista-receta', 'vista-produccion', 'vista-mermas', 'vista-reportes', 'vista-usuarios', 'vista-proximo', 'vista-sin-acceso'].map(elemento);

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

// Fallos que no pertenecen a un campo (una carga, la conexión): aviso flotante, no texto en la página.
const avisarError = (titulo, mensaje = 'Inténtalo de nuevo en unos segundos.') => Avisos.error(titulo, mensaje);

// Toda escritura en la base pasa por una confirmación con el registro a la vista. Si se cancela,
// el mismo espacio del formulario lo dice en rojo y vuelve tal como estaba.
async function confirmarEscritura(contenedor, { cancelado = 'No se guardó ningún cambio.', ...opciones }) {
  const confirmado = await Avisos.confirmar(opciones);
  if (!confirmado) Avisos.sellar(contenedor, 'cancelado', { mensaje: cancelado });
  return confirmado;
}

// Escritura aceptada: el formulario se cubre en verde mientras se limpia detrás.
const sellarAceptado = (contenedor, mensaje) => Avisos.sellar(contenedor, 'aceptado', { mensaje });

function crearNodo(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined) nodo.textContent = texto;
  return nodo;
}

// Vuelve a disparar la animación de "registro recién elegido" aunque ya estuviera puesta.
function resaltar(nodo) {
  nodo.classList.remove('recien');
  void nodo.offsetWidth;
  nodo.classList.add('recien');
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
  document.body.classList.remove('modo-pantalla');
  cerrarMenu();
  [dialogoInsumo, dialogoReceta, dialogoConfirmar, elemento('dialogo-ver-receta')].forEach((dialogo) => dialogo.open && dialogo.close());
  Calendario.cerrarTodos();
  Desplegable.cerrarTodos();
  Avisos.limpiar();
  document.title = 'Iniciar sesión · SICAF';
  vistaApp.hidden = true;
  vistaLogin.hidden = false;
  filas.replaceChildren();
  elemento('filas-usuarios').replaceChildren();
  ['filas-existencias', 'filas-historial', 'filas-movimientos-general', 'filas-recetas', 'receta-ingredientes', 'filas-consumo', 'filas-producciones', 'filas-detalle-produccion', 'filas-mermas', 'filas-totales-mermas', 'reporte-secciones', 'reporte-resumen'].forEach((id) => elemento(id).replaceChildren());
  existencias = [];
  recetas = [];
  // Búsquedas vacías: la siguiente persona que entre ve las listas completas.
  Buscador.limpiarTodos();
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
// '#/recetas/12' → módulo 'recetas' y parámetro '12': la receta tiene dirección propia (pestaña nueva).
const segmentosDeRuta = () => location.hash.replace(/^#\/?/, '').split('/');
const moduloDeLaRuta = () => segmentosDeRuta()[0];
// Una dirección mal escrita (#/recetas/%E0) no rompe la navegación: se entrega tal cual y la vista
// de receta la rechaza con su propio mensaje.
function parametroDeRuta() {
  const crudo = segmentosDeRuta()[1] ?? '';
  try {
    return decodeURIComponent(crudo);
  } catch {
    return crudo;
  }
}

function prepararVista(vista, texto, subtitulo = '') {
  VISTAS.forEach((nodo) => {
    nodo.hidden = nodo !== vista;
  });
  document.title = `${texto} · SICAF`;
  titulo.textContent = texto;
  nota.textContent = subtitulo;
  botonNuevo.hidden = true;
  Calendario.cerrarTodos();
  Desplegable.cerrarTodos();
  // Un diálogo de receta abierto no sobrevive a un cambio de pantalla.
  if (elemento('dialogo-ver-receta').open) elemento('dialogo-ver-receta').close();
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
  const [, parametro, modo] = segmentosDeRuta();
  document.body.classList.toggle('modo-pantalla', ruta === 'recetas' && Boolean(parametro) && modo === 'pantalla');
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
    else if (modulo.id === 'recetas' && parametroDeRuta()) cargarRecetaPagina(parametroDeRuta());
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

/* ---------- Nivel de stock, fichas y selección por fila: compartidos por todas las pantallas ---------- */

// Agotado y bajo mínimo piden acción (rojo); en el mínimo es el aviso previo (ámbar); lo suficiente, verde.
const CLASE_NIVEL = { agotado: 'pastilla-alerta', bajo: 'pastilla-alerta', limite: 'pastilla-aviso', ok: 'pastilla-activa' };
const nivelDe = (producto) => Graficos.nivelStock(producto);
const enAlertaStock = (producto) => nivelDe(producto) !== 'ok';

// Icono de línea de la categoría del insumo (componentes/categorias.js), en el color de su familia.
const categoriaDe = (insumo) => Categorias.de(insumo?.familia, insumo?.nombre ?? insumo?.insumo);
const marcaInsumo = (insumo, opciones = {}) => Desplegable.crearMarca(insumo?.nombre ?? '', { ...opciones, categoria: categoriaDe(insumo) });

function pastillaNivel(producto) {
  const nivel = nivelDe(producto);
  return crearPastilla(Graficos.TEXTO_NIVEL[nivel], `${CLASE_NIVEL[nivel]} pastilla-punto`);
}

// Lo que falta para volver al mínimo, en palabras: "faltan 11 lb" o "justo en el mínimo".
function textoFaltante(producto) {
  const falta = redondear(producto.stock_minimo - producto.stock_actual);
  if (falta > 0) return `faltan ${conUnidadDe(producto, falta)} para el mínimo`;
  if (falta === 0) return 'justo en el mínimo';
  return `${conUnidadDe(producto, -falta)} sobre el mínimo`;
}

/**
 * Ficha del registro con que se trabaja en un panel lateral: qué es, su identificador y sus datos clave.
 * Cada vez que cambia el registro se resalta un instante, para que el cambio no pase inadvertido.
 */
function pintarFicha(contenedor, { etiqueta, nombre, codigo = '', meta = [], producto = null, datos = [] }) {
  const cabecera = crearNodo('div', 'ficha-cabecera');
  const textos = crearNodo('div', 'ficha-textos');
  textos.append(crearNodo('p', 'ficha-etiqueta', etiqueta), crearNodo('p', 'ficha-nombre', nombre));
  cabecera.append(textos);
  if (codigo) cabecera.append(crearNodo('span', 'ficha-codigo', codigo));
  const partes = [cabecera];
  const lineaMeta = meta.filter(Boolean).join(' · ');
  if (lineaMeta) partes.push(crearNodo('p', 'ficha-meta', lineaMeta));

  if (producto) {
    const stock = crearNodo('div', 'ficha-stock');
    const cifra = crearNodo('p', 'ficha-cifra');
    cifra.append(crearNodo('span', 'ficha-cifra-etiqueta', 'Stock actual'), crearNodo('strong', 'ficha-cifra-valor', conUnidadDe(producto, producto.stock_actual)));
    const fila = crearNodo('div', 'ficha-stock-fila');
    fila.append(cifra, pastillaNivel(producto));
    stock.append(
      fila,
      Graficos.medidor({ actual: producto.stock_actual, minimo: producto.stock_minimo, unidad: producto.unidad }),
      crearNodo('p', 'ficha-stock-nota', `Mínimo ${conUnidadDe(producto, producto.stock_minimo)} · ${textoFaltante(producto)}`)
    );
    partes.push(stock);
  }

  if (datos.length) {
    const lista = crearNodo('dl', 'ficha-datos');
    datos.forEach(([termino, valor]) => {
      const grupo = crearNodo('div');
      grupo.append(crearNodo('dt', '', termino), crearNodo('dd', '', valor));
      lista.append(grupo);
    });
    partes.push(lista);
  }

  const clave = `${etiqueta}|${codigo || nombre}`;
  const cambio = contenedor.dataset.registro && contenedor.dataset.registro !== clave;
  contenedor.replaceChildren(...partes);
  contenedor.dataset.registro = clave;
  contenedor.hidden = false;
  if (cambio) resaltar(contenedor);
}

/**
 * <option> de un insumo para los menús desplegables: el título es el nombre y la segunda línea dice
 * lo que se necesita para elegir bien (stock con unidad, nivel y familia). Su ficha es el icono de la
 * categoría de su familia (componentes/categorias.js): el mismo insumo se ve igual en todos los menús.
 */
function opcionInsumo(p, { texto = p.nombre, extra = '' } = {}) {
  const nodo = document.createElement('option');
  nodo.value = p.id;
  nodo.textContent = texto;
  const partes = [];
  if (p.stock_actual !== undefined) {
    const nivel = nivelDe(p);
    partes.push(`${conUnidadDe(p, p.stock_actual)}${nivel === 'ok' ? '' : ` · ${Graficos.TEXTO_NIVEL[nivel]}`}`);
    if (nivel !== 'ok') nodo.dataset.nivel = nivel;
  } else if (p.unidad) {
    partes.push(p.unidad);
  }
  if (extra) partes.push(extra);
  if (p.familia) partes.push(p.familia);
  nodo.dataset.descripcion = partes.join(' · ');
  nodo.dataset.categoria = categoriaDe(p);
  return nodo;
}

function fichaInsumo(contenedor, producto, etiqueta = 'Insumo seleccionado') {
  pintarFicha(contenedor, {
    etiqueta,
    nombre: producto.nombre,
    codigo: `ID ${producto.id}`,
    meta: [producto.familia ? `Familia ${producto.familia}` : 'Sin familia', `Unidad: ${producto.unidad}`],
    producto,
  });
}

function ocultarFicha(contenedor) {
  contenedor.hidden = true;
  contenedor.replaceChildren();
  delete contenedor.dataset.registro;
}

// La fila entera elige su registro; los botones y enlaces que contiene conservan su propia acción.
// Para teclado y lector de pantalla sigue estando el botón de la fila: la fila no se vuelve un control.
function filaSeleccionable(fila, alElegir) {
  fila.classList.add('fila-seleccionable');
  fila.addEventListener('click', (evento) => {
    if (evento.target.closest('button, a, input, select, textarea, label')) return;
    // Seleccionar texto para copiarlo no cambia el registro elegido.
    if (window.getSelection()?.toString()) return;
    alElegir();
  });
}

// En una sola columna el formulario queda arriba, fuera de la vista: se lleva hasta él.
function llevarAlPanel(panel) {
  if (!window.matchMedia('(max-width: 1000px)').matches) return;
  panel.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

function crearFilaInsumo(insumo) {
  const fila = document.createElement('tr');
  const escribe = puedeEscribirInsumos();
  const alerta = enAlertaStock(insumo);
  if (alerta) fila.classList.add('fila-en-alerta');

  // El nivel va junto al nombre: se lee de un vistazo sin columna extra.
  const nombre = crearCelda('', 'Insumo', 'celda-nombre');
  const contenido = crearNodo('span', 'celda-con-ficha');
  const textos = crearNodo('span');
  textos.append(crearNodo('span', 'nombre-texto', insumo.nombre));
  if (alerta) textos.append(' ', pastillaNivel(insumo));
  contenido.append(marcaInsumo(insumo), textos);
  nombre.append(contenido);

  fila.append(
    nombre,
    crearCelda(insumo.familia ?? '—', 'Familia', insumo.familia ? '' : 'sin-dato'),
    crearCelda(insumo.unidad, 'Unidad'),
    crearCelda(formatoCantidad.format(insumo.stock_actual), 'Stock actual', alerta ? 'num cifra-alerta' : 'num'),
    crearCelda(formatoCantidad.format(insumo.stock_minimo), 'Stock mínimo', 'num')
  );

  if (escribe) {
    const acciones = document.createElement('td');
    acciones.className = 'col-acciones';
    acciones.append(crearAccion('Editar', `Editar ${insumo.nombre}`, 'accion', () => abrirEdicion(insumo)));
    fila.append(acciones);
    filaSeleccionable(fila, () => abrirEdicion(insumo));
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
  const enAlerta = insumos.filter(enAlertaStock).length;
  if (enAlerta) nota.textContent += ` · ${enAlerta} en su mínimo o por debajo`;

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
  ocultarFicha(elemento('ficha-insumo'));
  actualizarNotaStock();
  dialogoInsumo.showModal();
  formInsumo.elements.nombre.focus();
}

function abrirEdicion(insumo) {
  insumoEnEdicion = insumo;
  formInsumo.reset();
  limpiarErroresInsumo();
  elemento('dialogo-titulo').textContent = 'Editar insumo';
  fichaInsumo(elemento('ficha-insumo'), insumo, 'Estás editando');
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
  fila.dataset.id = producto.id;

  // Estado: la pastilla nombra el nivel y el medidor muestra cuánto falta o sobra contra el mínimo.
  const estado = crearCelda('', 'Estado', 'celda-estado');
  estado.append(pastillaNivel(producto), Graficos.medidor({ actual: producto.stock_actual, minimo: producto.stock_minimo, unidad: producto.unidad }));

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
  // Elegir la fila deja el insumo listo en "Registrar movimiento" y abre su historial debajo.
  filaSeleccionable(fila, () => {
    elegirInsumo(producto.id, { desplazar: formMovimiento.hidden });
    if (!formMovimiento.hidden) llevarAlPanel(formMovimiento);
  });
  return fila;
}

// RF-05: la alerta se ve antes que la tabla y nombra cada insumo con su nivel, su saldo y lo que falta.
// El tono sigue al caso más grave: rojo si alguno está por debajo, ámbar si todos están justo en el mínimo.
function pintarAvisoStock() {
  const enAlerta = existencias.filter((p) => p.en_alerta);
  const aviso = elemento('aviso-stock');
  aviso.hidden = enAlerta.length === 0;
  if (aviso.hidden) return;

  const graves = enAlerta.filter((p) => nivelDe(p) !== 'limite').length;
  aviso.classList.toggle('alerta-grave', graves > 0);
  const escribe = !formMovimiento.hidden;
  elemento('aviso-stock-titulo').textContent =
    enAlerta.length === 1 ? '1 insumo en el stock mínimo o por debajo' : `${enAlerta.length} insumos en el stock mínimo o por debajo`;
  elemento('aviso-stock-texto').textContent = [
    graves ? `${graves} por debajo del mínimo` : 'Todos están justo en su mínimo',
    escribe ? 'elige uno para registrar su entrada' : 'elige uno para ver su historial',
  ].join(' · ');

  // Primero lo más grave: agotado, bajo mínimo y luego en el mínimo.
  const orden = { agotado: 0, bajo: 1, limite: 2 };
  elemento('aviso-stock-lista').replaceChildren(
    ...enAlerta
      .toSorted((a, b) => orden[nivelDe(a)] - orden[nivelDe(b)] || a.stock_actual / (a.stock_minimo || 1) - b.stock_actual / (b.stock_minimo || 1))
      .map((p) => {
        const boton = crearAccion('', `${p.nombre}: ${Graficos.TEXTO_NIVEL[nivelDe(p)]}, quedan ${conUnidadDe(p, p.stock_actual)} de un mínimo de ${conUnidadDe(p, p.stock_minimo)}`, 'alerta-item', () => {
          // Reponer es lo que pide la alerta: el formulario pasa a "Entrada" con este insumo.
          if (escribe) {
            formMovimiento.elements.tipo.value = 'entradas';
            limpiarErroresMovimiento();
          }
          elegirInsumo(p.id, { desplazar: !escribe });
          if (escribe) {
            llevarAlPanel(formMovimiento);
            cantidadMovimiento.focus({ preventScroll: true });
          }
        });
        const cabecera = crearNodo('span', 'alerta-item-cabecera');
        const nombreAlerta = crearNodo('span', 'alerta-item-nombre celda-con-ficha');
        nombreAlerta.append(marcaInsumo(p), crearNodo('span', '', p.nombre));
        cabecera.append(nombreAlerta, pastillaNivel(p));
        const cifras = crearNodo('span', 'alerta-item-cifras');
        cifras.append(crearNodo('strong', '', conUnidadDe(p, p.stock_actual)), ` de ${conUnidadDe(p, p.stock_minimo)}`);
        boton.append(cabecera, Graficos.medidor({ actual: p.stock_actual, minimo: p.stock_minimo, unidad: p.unidad }), cifras, crearNodo('span', 'alerta-item-falta', textoFaltante(p)));
        const item = document.createElement('li');
        item.append(boton);
        return item;
      })
  );
}

// Ficha del panel "Registrar movimiento": el insumo elegido con su stock y su nivel.
function pintarFichaMovimiento() {
  const producto = productoSeleccionado();
  if (producto) fichaInsumo(elemento('ficha-movimiento'), producto);
  else ocultarFicha(elemento('ficha-movimiento'));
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

// El formulario sigue siempre a la fila resaltada (insumoKardex): tabla, historial y formulario
// hablan del mismo insumo, también al llegar desde el panel.
function pintarOpcionesMovimiento() {
  const elegido = insumoKardex === null ? selectMovimiento.value : String(insumoKardex);
  selectMovimiento.replaceChildren(...existencias.map((p) => opcionInsumo(p)));
  selectMovimiento.value = elegido && existencias.some((p) => String(p.id) === elegido) ? elegido : '';
  actualizarAyudaMovimiento();
}

// La salida muestra cuánto hay: así nadie intenta sacar más de lo disponible (TC-12).
function actualizarAyudaMovimiento() {
  const producto = productoSeleccionado();
  const salida = tipoMovimiento() === 'salidas';
  elemento('mov-unidad').textContent = producto ? `(${producto.unidad})` : '';
  botonMovimiento.textContent = salida ? 'Registrar salida' : 'Registrar entrada';
  pintarFichaMovimiento();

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
      : `El stock pasará de ${conUnidadDe(producto, producto.stock_actual)} a ${conUnidadDe(producto, saldo)}.${
          salida && saldo <= producto.stock_minimo ? ' Quedará en su mínimo o por debajo.' : ''
        }`;
  ayuda.classList.toggle('nota-aviso', saldo < 0 || (salida && saldo <= producto.stock_minimo));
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
  // Visible antes de dibujar: el gráfico mide el ancho real de su contenedor.
  elemento('historial-detalle').hidden = false;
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

  // El saldo después de cada movimiento, contra el mínimo: muestra cuándo y por qué se acercó a él.
  elemento('figura-saldo').hidden = movimientos.length === 0;
  if (movimientos.length) {
    Graficos.saldo(elemento('grafico-saldo'), {
      puntos: movimientos.map((m) => ({ fecha: new Date(`${String(m.fecha).replace(' ', 'T')}Z`), valor: m.saldo_resultante })),
      minimo: producto.stock_minimo,
      unidad: producto.unidad,
      nombre: producto.nombre,
    });
  }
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
    avisarError('No se pudo cargar el kardex');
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
    // El historial general maneja sus propios errores: si falla, el kardex del insumo igual se ve.
    await Promise.all([insumoKardex ? cargarKardexDe(insumoKardex) : null, iniciarHistorialGeneral()]);
  } catch {
    if (carga !== cargaVigente) return;
    nota.textContent = '';
    estado.hidden = false;
    estado.textContent = 'No se pudieron cargar las existencias.';
    elemento('reintentar-existencias').hidden = false;
  }
}

/* ---------- Historial general de movimientos: todos los insumos, con filtros ---------- */

const filtroMovimientos = elemento('filtro-movimientos');
const selectTipoHistorial = elemento('movgen-tipo');
const selectInsumoHistorial = elemento('movgen-producto');
const selectUsuarioHistorial = elemento('movgen-usuario');

// Por defecto, la última semana: lo recién registrado (una merma, una producción) siempre se ve.
const haceDias = (dias) => {
  const [anio, mes, dia] = hoyIso().split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia - dias)).toISOString().slice(0, 10);
};

function periodoPorDefectoHistorial() {
  filtroMovimientos.elements.desde.value = haceDias(6);
  filtroMovimientos.elements.hasta.value = hoyIso();
}

// Rellena un <select> con «Todos» y las opciones dadas, conservando la elección si sigue existiendo.
function pintarOpcionesFiltro(select, opciones) {
  const elegido = select.value;
  const todos = new Option('Todos', '');
  select.replaceChildren(todos, ...opciones.map(([valor, texto]) => new Option(texto, String(valor))));
  select.value = opciones.some(([valor]) => String(valor) === elegido) ? elegido : '';
}

function crearFilaMovimientoGeneral(movimiento) {
  const fila = document.createElement('tr');
  const cantidad = conUnidadDe(movimiento, movimiento.cantidad);
  const detalle = movimiento.observacion ?? REFERENCIAS[movimiento.referencia_tipo] ?? '—';
  const celdaInsumo = document.createElement('td');
  celdaInsumo.dataset.etiqueta = 'Insumo';
  celdaInsumo.className = 'celda-nombre';
  // El nombre abre el kardex de ese insumo, arriba, con su saldo en el tiempo.
  celdaInsumo.append(
    crearAccion(movimiento.insumo, `Ver el kardex de ${movimiento.insumo}`, 'accion enlace-insumo', () =>
      elegirInsumo(movimiento.producto_id, { desplazar: true })
    )
  );
  fila.append(
    crearCelda(fechaLocal(movimiento.fecha), 'Fecha'),
    celdaInsumo,
    crearCelda(TIPOS_MOVIMIENTO[movimiento.tipo] ?? movimiento.tipo, 'Movimiento', `tipo-movimiento tipo-${movimiento.tipo.toLowerCase()}`),
    crearCelda(movimiento.sentido === 1 ? cantidad : '—', 'Entrada', movimiento.sentido === 1 ? 'num' : 'num sin-dato'),
    crearCelda(movimiento.sentido === -1 ? cantidad : '—', 'Salida', movimiento.sentido === -1 ? 'num' : 'num sin-dato'),
    crearCelda(conUnidadDe(movimiento, movimiento.saldo_resultante), 'Saldo', 'num celda-saldo'),
    crearCelda(movimiento.usuario ?? 'Sistema', 'Usuario', movimiento.usuario ? '' : 'sin-dato'),
    crearCelda(detalle, 'Detalle', detalle === '—' ? 'sin-dato' : '')
  );
  return fila;
}

async function cargarHistorialGeneral() {
  const carga = cargaVigente;
  const tabla = elemento('tabla-movimientos-general');
  const estado = elemento('estado-movimientos-general');
  const notaHistorial = elemento('nota-historial-general');
  mostrarError(elemento('error-filtro-movimientos'), '');
  elemento('reintentar-movimientos-general').hidden = true;
  estado.hidden = false;
  estado.textContent = 'Cargando movimientos…';

  // Solo los filtros con valor: los vacíos significan «todos».
  const consulta = new URLSearchParams();
  for (const [campo, valor] of new FormData(filtroMovimientos)) {
    if (String(valor).trim()) consulta.set(campo, String(valor).trim());
  }

  try {
    const resultado = await pedirApi(`/api/inventario/movimientos?${consulta}`);
    if (!resultado || carga !== cargaVigente) return;
    if (resultado.status === 422) {
      estado.hidden = true;
      tabla.hidden = true;
      mostrarError(elemento('error-filtro-movimientos'), resultado.datos.error.details.map((d) => d.mensaje).join(' '));
      return;
    }
    if (!resultado.ok) throw new Error(resultado.datos.error.message);

    const { movimientos, total, limite, usuarios } = resultado.datos;
    pintarOpcionesFiltro(selectUsuarioHistorial, usuarios.map((u) => [u, u]));
    notaHistorial.textContent =
      total > movimientos.length
        ? `${total} movimientos · se muestran los ${limite} más recientes; acota el período o los filtros para ver el resto.`
        : `${plural(total, 'movimiento', 'movimientos')} en el período`;
    elemento('filas-movimientos-general').replaceChildren(...movimientos.map(crearFilaMovimientoGeneral));
    tabla.hidden = total === 0;
    estado.hidden = total > 0;
    estado.textContent = 'No hay movimientos con esos filtros en el período.';
  } catch {
    if (carga !== cargaVigente) return;
    tabla.hidden = true;
    notaHistorial.textContent = '';
    estado.textContent = 'No se pudo cargar el historial de movimientos.';
    elemento('reintentar-movimientos-general').hidden = false;
  }
}

// Al entrar al Kardex: período por defecto la primera vez y la lista de insumos al día.
async function iniciarHistorialGeneral() {
  elemento('historial-general').hidden = false;
  if (!filtroMovimientos.elements.desde.value) periodoPorDefectoHistorial();
  pintarOpcionesFiltro(selectInsumoHistorial, existencias.map((p) => [p.id, p.nombre]));
  await cargarHistorialGeneral();
}

function limpiarFiltroMovimientos() {
  periodoPorDefectoHistorial();
  selectTipoHistorial.value = '';
  selectInsumoHistorial.value = '';
  selectUsuarioHistorial.value = '';
  filtroMovimientos.elements.buscar.value = '';
  cargarHistorialGeneral();
}

async function registrarMovimiento(evento) {
  evento.preventDefault();
  limpiarErroresMovimiento();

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

  // Entradas y salidas cambian el stock y quedan en el kardex: se confirman con el saldo a la vista.
  // La salida va en tono de aviso (descuenta y no se deshace sola); la entrada, informativo.
  const producto = productoSeleccionado();
  const esSalida = tipo === 'salidas';
  const saldo = redondear(producto.stock_actual + (esSalida ? -cuerpo.cantidad : cuerpo.cantidad));
  const confirmado = await confirmarEscritura(formMovimiento, {
    tono: esSalida ? 'aviso' : 'info',
    titulo: `¿Registrar la ${esSalida ? 'salida' : 'entrada'} de ${producto.nombre}?`,
    mensaje: esSalida
      ? 'La cantidad se descuenta del inventario y queda en el kardex del insumo.'
      : 'La cantidad se suma al inventario y queda en el kardex del insumo.',
    ficha: [
      ['Insumo', `${producto.nombre} · ID ${producto.id}`],
      [esSalida ? 'Salida' : 'Entrada', conUnidadDe(producto, cuerpo.cantidad)],
      ['Stock actual', `${conUnidadDe(producto, producto.stock_actual)} → ${conUnidadDe(producto, saldo)}`, 'ficha-destacada'],
      ...(cuerpo.observacion.trim() ? [['Observación', cuerpo.observacion.trim()]] : []),
    ],
    nota: esSalida && saldo <= producto.stock_minimo ? `Quedará en su stock mínimo o por debajo (${conUnidadDe(producto, producto.stock_minimo)}).` : '',
    textoConfirmar: esSalida ? 'Registrar salida' : 'Registrar entrada',
    cancelado: `No se registró la ${esSalida ? 'salida' : 'entrada'}. El stock de ${producto.nombre} no cambió.`,
  });
  if (!confirmado) return;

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

    const { producto: guardado, movimiento } = resultado.datos;
    const mensaje = `${guardado.nombre} queda en ${conUnidadDe(guardado, guardado.stock_actual)}.`;
    sellarAceptado(formMovimiento, `${TIPOS_MOVIMIENTO[movimiento.tipo]} registrada. ${mensaje}`);
    cantidadMovimiento.value = '';
    formMovimiento.elements.observacion.value = '';
    insumoKardex = guardado.id;
    await cargarExistencias();
    pintarExistencias();
    pintarOpcionesMovimiento();
    await Promise.all([cargarKardexDe(guardado.id), cargarHistorialGeneral()]);
    // Si el insumo quedó en alerta, el aviso flotante lo dice en su propio tono: pide la siguiente acción.
    if (guardado.en_alerta) Avisos.aviso(`${TIPOS_MOVIMIENTO[movimiento.tipo]} registrada · stock mínimo`, `${mensaje} Está en su mínimo o por debajo.`);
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
  const cambio = recetaVista !== null && recetaVista !== receta.id;
  recetaVista = receta.id;
  elemento('receta-nombre').textContent = receta.nombre;
  const n = receta.ingredientes.length;
  elemento('receta-meta').textContent = `ID ${receta.id} · ${n} ${n === 1 ? 'ingrediente' : 'ingredientes'} por porción`;
  elemento('receta-nueva-pestana').href = rutaRecetaPantalla(receta.id);
  elemento('receta-nueva-pestana').setAttribute('aria-label', `Abrir ${receta.nombre} en una nueva pestaña`);
  if (cambio) resaltar(elemento('ficha-receta'));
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
    avisarError('No se pudo cargar la receta');
  }
}

/* ---------- Vista completa de una receta: diálogo grande y página #/recetas/<id> ---------- */

const rutaReceta = (id) => `#/recetas/${id}`;
// Pantalla completa (pestaña nueva): solo la receta, sin menú lateral ni barra superior.
const rutaRecetaPantalla = (id) => `#/recetas/${id}/pantalla`;
const esModoPantalla = () => document.body.classList.contains('modo-pantalla');
// Receta elegida con "Producir": Producción la deja seleccionada al abrir.
let recetaPorProducir = null;
let siguienteVistaReceta = 0;

// Existencias para la disponibilidad; null si el rol no consulta el inventario (la sección no se muestra).
async function stockParaReceta() {
  if (!modulosPermitidos.get('inventario')?.disponible) return null;
  const resultado = await pedirApi('/api/inventario');
  return resultado?.ok ? new Map(resultado.datos.productos.map((p) => [p.producto_id ?? p.id, p])) : null;
}

/**
 * Vista de la receta, igual en el diálogo y en la página: cabecera con su ficha de color, resumen,
 * ingredientes con calculadora de porciones y, si hay stock a la vista, cuántas porciones permite
 * cada ingrediente. enPagina: el nombre ya es el título (h1) de la pantalla.
 * pantalla: vista sin el marco de la app; el nombre va como h1 dentro de la propia receta.
 */
function construirVistaReceta(receta, stock, { enPagina = false, pantalla = false } = {}) {
  siguienteVistaReceta += 1;
  const n = receta.ingredientes.length;
  const raiz = crearNodo('article', `receta-vista${enPagina ? ' receta-vista-pagina' : ''}`);

  /* Cabecera */
  const cabecera = crearNodo('header', 'receta-vista-cabecera');
  const textos = crearNodo('div', 'receta-vista-textos');
  textos.append(crearNodo('p', 'receta-vista-etiqueta', `Receta · ID ${receta.id}`));
  if (pantalla) {
    textos.append(crearNodo('h1', 'receta-vista-nombre receta-vista-nombre-pantalla', receta.nombre));
  } else if (!enPagina) {
    const nombre = crearNodo('h2', 'receta-vista-nombre', receta.nombre);
    nombre.id = 'ver-receta-titulo';
    textos.append(nombre);
  }
  textos.append(crearNodo('p', 'receta-vista-meta', `${n} ${n === 1 ? 'ingrediente' : 'ingredientes'} por porción`));
  const acciones = crearNodo('div', 'receta-vista-acciones');
  if (puedeEscribir('produccion')) {
    acciones.append(
      crearAccion('Producir', `Registrar producción de ${receta.nombre}`, 'boton boton-auto', () => {
        recetaPorProducir = receta.id;
        location.hash = '#/produccion';
      })
    );
  }
  if (puedeEscribir('recetas')) {
    acciones.append(
      crearAccion('Editar', `Editar ${receta.nombre}`, 'boton boton-auto boton-secundario', () => {
        const dialogo = elemento('dialogo-ver-receta');
        if (dialogo.open) dialogo.close();
        abrirEdicionReceta(receta.id);
      })
    );
  }
  cabecera.append(Desplegable.crearMarca(receta.nombre, { tamano: 'grande' }), textos);
  if (acciones.children.length) cabecera.append(acciones);
  raiz.append(cabecera);

  /* Disponibilidad: el ingrediente que menos rinde manda (misma regla que Producción, TC-17). */
  const rinde = (i) => {
    const disponible = stock?.get(i.producto_id)?.stock_actual ?? 0;
    return Math.floor(redondear(disponible / i.cantidad_por_porcion) + 1e-9);
  };
  const resumen = crearNodo('dl', 'hallazgos');
  const dato = (termino, valor, nota = '', clase = '') => {
    const grupo = crearNodo('div', clase);
    const dd = crearNodo('dd', '', valor);
    if (nota) dd.append(crearNodo('span', 'hallazgo-nota', nota));
    grupo.append(crearNodo('dt', '', termino), dd);
    resumen.append(grupo);
  };
  dato('Ingredientes', String(n), 'por porción');
  if (stock && n) {
    const limitante = receta.ingredientes.reduce((min, i) => (rinde(i) < rinde(min) ? i : min));
    const maximo = rinde(limitante);
    dato('Rinde con el stock actual', `${formatoCantidad.format(maximo)} ${maximo === 1 ? 'porción' : 'porciones'}`, `limita ${limitante.insumo}`, maximo === 0 ? 'hallazgo-alerta' : '');
    const enAlerta = receta.ingredientes.filter((i) => stock.get(i.producto_id)?.en_alerta).length;
    dato('Ingredientes en su mínimo', String(enAlerta), enAlerta ? 'conviene reponer' : 'todo sobre el mínimo', enAlerta ? 'hallazgo-aviso' : '');
  }
  raiz.append(resumen);

  /* Ingredientes con calculadora de porciones */
  const seccion = crearNodo('section', 'receta-vista-seccion');
  const cabeceraSeccion = crearNodo('div', 'receta-vista-seccion-cabecera');
  const tituloSeccion = crearNodo(enPagina ? 'h2' : 'h3', '', 'Ingredientes');
  const calculadora = crearNodo('div', 'receta-calculadora');
  const idPorciones = `receta-porciones-${siguienteVistaReceta}`;
  const etiqueta = crearNodo('label', '', 'Calcular para');
  etiqueta.htmlFor = idPorciones;
  const porciones = document.createElement('input');
  Object.assign(porciones, { id: idPorciones, type: 'number', min: '1', max: String(PORCIONES_MAXIMAS), step: '1', value: '1', inputMode: 'numeric' });
  calculadora.append(etiqueta, porciones, crearNodo('span', 'unidad-campo', 'porciones'));
  cabeceraSeccion.append(tituloSeccion, calculadora);
  seccion.append(cabeceraSeccion);

  if (!n) {
    seccion.append(crearNodo('p', 'vacio-bloque', 'Esta receta no tiene ingredientes registrados.'));
    raiz.append(seccion);
    return raiz;
  }

  const tabla = crearNodo('table', 'tabla receta-vista-tabla');
  const thead = crearNodo('thead');
  const encabezados = ['Ingrediente', 'Por porción', 'Para 1 porción', ...(stock ? ['Disponible', 'Estado'] : [])];
  const filaTitulos = crearNodo('tr');
  encabezados.forEach((texto, i) => {
    const th = crearNodo('th', i > 0 && i < 4 ? 'num' : '', texto);
    th.scope = 'col';
    filaTitulos.append(th);
  });
  thead.append(filaTitulos);
  const tbody = crearNodo('tbody');
  const celdasCalculo = receta.ingredientes.map((i) => {
    const fila = crearNodo('tr');
    const nombre = crearCelda('', 'Ingrediente', 'celda-nombre');
    const contenido = crearNodo('span', 'celda-con-ficha');
    const textosNombre = crearNodo('span');
    textosNombre.append(crearNodo('span', 'nombre-texto', i.insumo));
    const familia = stock?.get(i.producto_id)?.familia;
    if (familia) textosNombre.append(crearNodo('span', 'nota-celda', familia));
    contenido.append(Desplegable.crearMarca(i.insumo, { categoria: Categorias.de(familia, i.insumo) }), textosNombre);
    nombre.append(contenido);
    const total = crearCelda('', 'Para 1 porción', 'num celda-saldo');
    fila.append(nombre, crearCelda(conUnidadDe(i, i.cantidad_por_porcion), 'Por porción', 'num'), total);
    let estado = null;
    if (stock) {
      const existencia = stock.get(i.producto_id);
      fila.append(crearCelda(existencia ? conUnidadDe(i, existencia.stock_actual) : '—', 'Disponible', existencia ? 'num' : 'num sin-dato'));
      estado = crearCelda('', 'Estado');
      fila.append(estado);
    }
    tbody.append(fila);
    return { i, total, estado, fila };
  });
  tabla.append(thead, tbody);
  seccion.append(tabla);
  raiz.append(seccion);

  // La calculadora rehace solo las celdas que dependen de las porciones.
  const recalcular = () => {
    const valor = Number(porciones.value);
    const cuantas = Number.isInteger(valor) && valor >= 1 && valor <= PORCIONES_MAXIMAS ? valor : 1;
    // Un valor fuera de rango no se usa: se calcula para 1 y el campo lo señala.
    if (porciones.value !== '' && cuantas !== valor) porciones.setAttribute('aria-invalid', 'true');
    else porciones.removeAttribute('aria-invalid');
    filaTitulos.children[2].textContent = `Para ${formatoCantidad.format(cuantas)} ${cuantas === 1 ? 'porción' : 'porciones'}`;
    celdasCalculo.forEach(({ i, total, estado, fila }) => {
      const necesario = redondear(i.cantidad_por_porcion * cuantas);
      total.textContent = conUnidadDe(i, necesario);
      if (!estado) return;
      const disponible = stock.get(i.producto_id)?.stock_actual ?? 0;
      const falta = redondear(necesario - disponible);
      estado.replaceChildren(falta > 0 ? crearPastilla(`Faltan ${conUnidadDe(i, falta)}`, 'pastilla-alerta pastilla-punto') : crearPastilla('Alcanza', 'pastilla-activa pastilla-punto'));
      fila.classList.toggle('fila-falta', falta > 0);
    });
  };
  porciones.addEventListener('input', recalcular);
  recalcular();

  /* Gráfico: cuántas porciones permite cada ingrediente, del más limitante al más holgado. */
  if (stock) {
    const disponibilidad = crearNodo('section', 'receta-vista-seccion');
    disponibilidad.append(crearNodo(enPagina ? 'h2' : 'h3', '', 'Porciones que permite cada ingrediente'));
    const lienzo = crearNodo('div', 'grafico-lienzo');
    const filas = receta.ingredientes
      .map((i) => ({ etiqueta: i.insumo, valor: rinde(i) }))
      .toSorted((a, b) => a.valor - b.valor);
    const minimo = filas[0].valor;
    Graficos.barras(
      lienzo,
      filas.map((f) => ({ ...f, texto: `${formatoCantidad.format(f.valor)} ${f.valor === 1 ? 'porción' : 'porciones'}`, nivel: f.valor === minimo ? 'bajo' : '' })),
      { descripcion: 'Porciones que permite el stock de cada ingrediente', ordenar: false }
    );
    disponibilidad.append(lienzo, crearNodo('p', 'nota-grafico', 'En rojo, el ingrediente que limita la producción.'));
    raiz.append(disponibilidad);
  }
  return raiz;
}

// "Ver": la receta en grande sin salir del listado; la pestaña nueva usa su dirección propia.
async function abrirVistaReceta(id) {
  try {
    const [receta, stock] = await Promise.all([pedirReceta(id), stockParaReceta()]);
    if (!receta) return;
    pintarDetalleReceta(receta);
    elemento('ver-receta-cuerpo').replaceChildren(construirVistaReceta(receta, stock));
    elemento('ver-receta-pestana').href = rutaRecetaPantalla(receta.id);
    const dialogo = elemento('dialogo-ver-receta');
    if (!dialogo.open) dialogo.showModal();
    elemento('cerrar-ver-receta').focus();
  } catch (error) {
    avisarError('No se pudo abrir la receta', error.message || ERROR_CONEXION);
  }
}

// Estado vacío o de error de la página de receta: dice qué pasó y ofrece el camino de vuelta.
function pintarEstadoReceta(tituloEstado, texto, reintentar = null) {
  titulo.textContent = tituloEstado;
  document.title = `${tituloEstado} · SICAF`;
  nota.textContent = '';
  const bloque = crearNodo('div', 'tarjeta tarjeta-angosta receta-estado');
  if (esModoPantalla()) bloque.append(crearNodo('h1', 'receta-estado-titulo', tituloEstado));
  bloque.append(crearNodo('p', 'tarjeta-texto', texto));
  const acciones = crearNodo('div', 'tarjeta-acciones');
  if (reintentar) acciones.append(crearAccion('Reintentar', 'Reintentar la carga de la receta', 'boton boton-auto boton-secundario', reintentar));
  const volver = crearNodo('a', 'enlace', 'Ir al listado de recetas');
  volver.href = '#/recetas';
  acciones.append(volver);
  bloque.append(acciones);
  elemento('receta-pagina').replaceChildren(bloque);
}

// Página #/recetas/<id>: carga sola, así funciona al abrirla en una pestaña nueva o al recargar.
async function cargarRecetaPagina(parametro) {
  const carga = cargaVigente;
  prepararVista(elemento('vista-receta'), 'Receta');
  const pagina = elemento('receta-pagina');
  // Solo enteros positivos: "abc", "0" o "-3" no llegan al servidor.
  if (!/^[1-9]\d{0,8}$/.test(parametro)) {
    pintarEstadoReceta('Dirección no válida', `"${parametro}" no es un número de receta. Las direcciones de receta tienen la forma #/recetas/12.`);
    return;
  }
  const id = Number(parametro);
  pagina.replaceChildren(crearNodo('p', 'estado', 'Cargando receta…'));
  try {
    const [resultado, stock] = await Promise.all([pedirApi(`/api/recetas/${id}`), stockParaReceta()]);
    if (!resultado || carga !== cargaVigente) return;
    if (resultado.status === 403) {
      await refrescarPermisos();
      navegar();
      return;
    }
    if (resultado.status === 404) {
      pintarEstadoReceta('No encontramos esta receta', `La receta N.º ${id} no existe o fue eliminada. Las producciones que la usaron conservan su registro.`);
      return;
    }
    if (!resultado.ok) throw new Error(resultado.datos?.error?.message);
    const { receta } = resultado.datos;
    recetaVista = receta.id;
    titulo.textContent = receta.nombre;
    document.title = `${receta.nombre} · Recetas · SICAF`;
    nota.textContent = puedeEscribir('recetas') ? '' : 'Solo lectura para tu rol';
    const pantalla = esModoPantalla();
    elemento('pantalla-en-sicaf').href = rutaReceta(receta.id);
    pagina.replaceChildren(construirVistaReceta(receta, stock, { enPagina: true, pantalla }));
    if (pantalla) pagina.querySelector('h1')?.focus({ preventScroll: true });
  } catch {
    if (carga !== cargaVigente) return;
    pintarEstadoReceta('No se pudo cargar la receta', ERROR_CONEXION, () => cargarRecetaPagina(parametro));
  }
}

function crearFilaReceta(receta) {
  const fila = document.createElement('tr');
  if (receta.id === recetaVista) fila.className = 'fila-elegida';
  filaSeleccionable(fila, () => {
    verReceta(receta.id);
    llevarAlPanel(elemento('tarjeta-receta'));
  });
  const acciones = document.createElement('td');
  acciones.className = 'col-acciones';
  acciones.append(crearAccion('Ver', `Ver la receta completa de ${receta.nombre}`, 'accion', () => abrirVistaReceta(receta.id)));
  if (puedeEscribir('recetas')) {
    acciones.append(
      crearAccion('Editar', `Editar ${receta.nombre}`, 'accion', () => abrirEdicionReceta(receta.id)),
      crearAccion('Eliminar', `Eliminar ${receta.nombre}`, 'accion accion-peligro', () => confirmarEliminarReceta(receta))
    );
  }
  // La marca neutra con la inicial ayuda a ubicar la receta al recorrer la lista.
  const nombre = crearCelda('', 'Receta', 'celda-nombre');
  const contenido = crearNodo('span', 'celda-con-ficha');
  contenido.append(Desplegable.crearMarca(receta.nombre), crearNodo('span', 'nombre-texto', receta.nombre));
  nombre.append(contenido);
  fila.append(nombre, crearCelda(String(receta.total_ingredientes), 'Ingredientes', 'num'), acciones);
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
    ...insumosReceta.map((p) => opcionInsumo(p, { texto: `${p.nombre} (${p.unidad})` }))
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
  // El menú se monta ya en el documento: necesita encontrar su etiqueta.
  Desplegable.mejorar(fila.querySelector('select'));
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
    avisarError('No se pudieron cargar los insumos para la receta');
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
    avisarError('No se pudo cargar la receta');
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

  // Crear o cambiar una receta cambia lo que Producción descuenta: se confirma con sus ingredientes.
  const nombreReceta = datos.nombre.trim();
  const ingredientesTexto = [...listaIngredientes.children].map((fila, i) => {
    const select = fila.querySelector('[name="producto_id"]');
    const insumo = select.selectedOptions[0]?.textContent ?? '';
    const producto = insumosReceta.find((p) => p.id === datos.ingredientes[i].producto_id);
    const cantidad = datos.ingredientes[i].cantidad_por_porcion;
    return producto ? `${producto.nombre} ${conUnidadDe(producto, cantidad)}` : `${insumo} ${formatoCantidad.format(cantidad)}`;
  });
  const confirmado = await confirmarEscritura(formReceta, {
    tono: 'info',
    titulo: recetaEnEdicion ? `¿Guardar los cambios de ${recetaEnEdicion.nombre}?` : `¿Crear la receta ${nombreReceta}?`,
    mensaje: recetaEnEdicion
      ? 'Las próximas producciones descontarán los ingredientes nuevos. Las ya registradas no cambian.'
      : 'La receta quedará disponible para registrar producción.',
    ficha: [
      ['Receta', recetaEnEdicion && recetaEnEdicion.nombre !== nombreReceta ? `${recetaEnEdicion.nombre} → ${nombreReceta}` : nombreReceta],
      ['Ingredientes por porción', ingredientesTexto.join(' · '), 'ficha-destacada'],
    ],
    textoConfirmar: recetaEnEdicion ? 'Guardar cambios' : 'Crear receta',
    cancelado: 'La receta no se guardó. Tus datos siguen en el formulario.',
  });
  if (!confirmado) return;

  botonGuardarReceta.disabled = true;
  botonGuardarReceta.textContent = 'Guardando…';
  const opciones = recetaEnEdicion
    ? [`/api/recetas/${recetaEnEdicion.id}`, conCuerpo('PUT', datos)]
    : ['/api/recetas', conCuerpo('POST', datos)];

  try {
    const resultado = await pedirApi(...opciones);
    if (!resultado) return;
    if (resultado.ok) {
      const { receta } = resultado.datos;
      recetaVista = receta.id;
      // El verde se ve en el mismo diálogo; después se cierra solo.
      await sellarAceptado(formReceta, `${recetaEnEdicion ? 'Receta actualizada' : 'Receta creada'}: ${receta.nombre}.`);
      if (dialogoReceta.open) dialogoReceta.close();
      // Editada desde su página (#/recetas/<id>), se queda en ella con los datos nuevos.
      if (moduloDeLaRuta() === 'recetas' && parametroDeRuta()) await cargarRecetaPagina(parametroDeRuta());
      else await cargarRecetas();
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

// Eliminar es lo único destructivo del sistema: doble confirmación (diálogo y casilla) con la receta a la vista.
async function confirmarEliminarReceta(receta) {
  let sesionCerrada = false;
  const listado = elemento('tabla-recetas').parentElement;
  const eliminada = await confirmarEscritura(listado, {
    tono: 'peligro',
    titulo: `¿Eliminar la receta ${receta.nombre}?`,
    mensaje: 'Dejará de aparecer en el listado y ya no se podrá producir. Las producciones que ya la usaron conservan su registro.',
    ficha: [
      ['Receta', `${receta.nombre} · ID ${receta.id}`],
      ['Ingredientes', String(receta.total_ingredientes)],
    ],
    verificacion: `Sí, quiero eliminar ${receta.nombre}`,
    textoConfirmar: 'Eliminar receta',
    cancelado: `${receta.nombre} sigue en el listado.`,
    textoCargando: 'Eliminando…',
    ejecutar: async () => {
      const resultado = await pedirApi(`/api/recetas/${receta.id}`, { method: 'DELETE' });
      if (!resultado) {
        sesionCerrada = true;
        return '';
      }
      return resultado.ok ? '' : resultado.datos.error.message;
    },
  });
  if (!eliminada || sesionCerrada) return;
  if (recetaVista === receta.id) recetaVista = null;
  sellarAceptado(listado, `Receta eliminada: ${receta.nombre} ya no aparece en el listado.`);
  await cargarRecetas();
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
      fila.classList.remove('fila-falta', 'fila-quedara-minimo');
      return;
    }
    const quedara = redondear(disponible - consumoDe(fila, teorica));
    const minimo = stockProduccion.get(ingrediente.producto_id)?.stock_minimo ?? 0;
    // Avisa antes de registrar qué ingredientes quedarán en alerta: así no sorprende después.
    const bajoMinimo = quedara >= 0 && quedara <= minimo;
    celdas[4].replaceChildren(quedara < 0 ? `Faltan ${conUnidadDe(ingrediente, -quedara)}` : conUnidadDe(ingrediente, quedara));
    if (bajoMinimo) celdas[4].append(crearNodo('span', 'nota-celda nota-celda-aviso', 'en su mínimo o por debajo'));
    fila.classList.toggle('fila-falta', quedara < 0);
    fila.classList.toggle('fila-quedara-minimo', bajoMinimo);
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
  filaSeleccionable(fila, () => {
    verProduccion(produccion.id);
    llevarAlPanel(elemento('tarjeta-produccion'));
  });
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
  const cambio = produccionVista !== null && produccionVista !== produccion.id;
  produccionVista = produccion.id;
  elemento('produccion-titulo').textContent = `${produccion.receta} · ${produccion.porciones} ${produccion.porciones === 1 ? 'porción' : 'porciones'}`;
  elemento('produccion-subtitulo').textContent = `N.º ${produccion.id} · Registró ${produccion.usuario ?? 'el sistema'} · ${fechaLocal(produccion.fecha)}`;
  if (cambio) resaltar(elemento('ficha-produccion'));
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
    avisarError('No se pudo cargar el detalle de la producción');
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
        ...lista.map((r) =>
          opcion(r.id, r.nombre, { descripcion: `${r.total_ingredientes} ${r.total_ingredientes === 1 ? 'ingrediente' : 'ingredientes'} por porción` })
        )
      );
      if (lista.some((r) => String(r.id) === anterior)) selectReceta.value = anterior;
      // Llegada desde "Producir" en la vista de una receta: queda elegida.
      if (recetaPorProducir && lista.some((r) => r.id === recetaPorProducir)) selectReceta.value = String(recetaPorProducir);
      recetaPorProducir = null;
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

  // Registrar descuenta todos los ingredientes a la vez: se confirma con la receta y su efecto a la vista.
  const filasConsumo = [...elemento('filas-consumo').children];
  const quedanEnAlerta = recetaProduccion.ingredientes.filter((_, i) => filasConsumo[i]?.classList.contains('fila-quedara-minimo')).map((i) => i.insumo);
  const confirmado = await confirmarEscritura(formProduccion, {
    tono: 'aviso',
    cancelado: `No se registró la producción. El inventario no cambió.`,
    titulo: `¿Registrar ${porciones} ${porciones === 1 ? 'porción' : 'porciones'} de ${recetaProduccion.nombre}?`,
    mensaje: 'Se descuentan del inventario todos los ingredientes de la receta en un solo movimiento: si alguno no alcanza, no se descuenta ninguno.',
    ficha: [
      ['Receta', `${recetaProduccion.nombre} · ID ${recetaProduccion.id}`],
      ['Porciones', String(porciones)],
      ['Ingredientes', `${recetaProduccion.ingredientes.length}${lineas.length ? ` · ${lineas.length} con consumo real` : ''}`],
    ],
    nota: quedanEnAlerta.length ? `Quedarán en su stock mínimo o por debajo: ${quedanEnAlerta.join(', ')}.` : '',
    textoConfirmar: 'Registrar producción',
  });
  if (!confirmado) return;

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
    // Al abrir el Kardex se verá el primer ingrediente descontado; todos aparecen en el historial general.
    insumoKardex = saldos[0]?.producto_id ?? insumoKardex;
    const enAlerta = saldos.filter((s) => s.en_alerta).map((s) => s.insumo);
    sellarAceptado(formProduccion, `Registradas ${plural(produccion.porciones, 'porción', 'porciones')} de ${produccion.receta}.`);
    campoPorciones.value = '';
    elemento('filas-consumo').querySelectorAll('input').forEach((entrada) => {
      entrada.value = '';
    });
    await cargarStockProduccion();
    actualizarConsumo();
    produccionVista = produccion.id;
    pintarDetalleProduccion(produccion);
    await cargarHistorial(campoFechaProduccion.dataset.hoy, { conservarDetalle: true });
    // Evidencia de TC-15: el stock con que queda cada ingrediente, en el mismo mensaje.
    // Dura más que un aviso corto: es una lista que se lee y se compara.
    const titulo = `Registradas ${produccion.porciones} porciones de ${produccion.receta}`;
    const mensaje = `Quedan: ${saldos.map((s) => `${s.insumo} ${conUnidadDe(s, s.stock_actual)}`).join(' · ')}.${enAlerta.length ? ` En alerta de stock mínimo: ${enAlerta.join(', ')}.` : ''}`;
    if (enAlerta.length) Avisos.aviso(titulo, mensaje, { duracion: 15000 });
    else Avisos.info(titulo, mensaje, { duracion: 12000 });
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
    ocultarFicha(elemento('ficha-merma'));
    return;
  }
  fichaInsumo(elemento('ficha-merma'), producto);
  const cantidad = Number(cantidadMerma.value);
  const valida = cantidadMerma.value !== '' && Number.isFinite(cantidad) && cantidad > 0;
  const saldo = valida ? redondear(producto.stock_actual - cantidad) : null;
  if (saldo === null) ayuda.textContent = `Disponible: ${conUnidadDe(producto, producto.stock_actual)}.`;
  else if (saldo < 0) ayuda.textContent = `Disponible: ${conUnidadDe(producto, producto.stock_actual)}. La merma no puede ser mayor.`;
  else {
    ayuda.textContent = `El stock pasará de ${conUnidadDe(producto, producto.stock_actual)} a ${conUnidadDe(producto, saldo)}.${
      saldo <= producto.stock_minimo ? ' Quedará en su mínimo o por debajo.' : ''
    }`;
  }
  ayuda.classList.toggle('nota-aviso', saldo !== null && saldo <= producto.stock_minimo);
}

// Elegir un registro del historial o de los totales deja su insumo listo en "Registrar merma".
function elegirInsumoMerma(productoId) {
  if (formMerma.hidden || !insumosMerma.some((p) => p.id === productoId)) return;
  selectMerma.value = String(productoId);
  limpiarErroresMerma();
  actualizarAyudaMerma();
  llevarAlPanel(formMerma);
}

function pintarOpcionesMerma() {
  const elegido = selectMerma.value;
  selectMerma.replaceChildren(...insumosMerma.map((p) => opcionInsumo(p)));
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
  if (!formMerma.hidden) filaSeleccionable(fila, () => elegirInsumoMerma(merma.producto_id));
  return fila;
}

function crearFilaTotalMerma(total) {
  const fila = document.createElement('tr');
  if (!formMerma.hidden) filaSeleccionable(fila, () => elegirInsumoMerma(total.producto_id));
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
      // Sin filas viejas: el buscador se oculta y no cuenta mermas de otro período.
      elemento('filas-mermas').replaceChildren();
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
  const errores = validarMerma();
  if (errores.length) {
    pintarErroresMerma(errores);
    return;
  }

  // Una merma descuenta stock y queda en el historial del período: se confirma con todos sus datos.
  const producto = insumoMerma();
  const cantidad = Number(cantidadMerma.value);
  const saldo = redondear(producto.stock_actual - cantidad);
  const confirmado = await confirmarEscritura(formMerma, {
    tono: 'aviso',
    cancelado: `No se registró la merma. El stock de ${producto.nombre} no cambió.`,
    titulo: `¿Registrar la merma de ${producto.nombre}?`,
    mensaje: 'La cantidad se descuenta del inventario y cuenta en los totales de mermas del período.',
    ficha: [
      ['Insumo', `${producto.nombre} · ID ${producto.id}`],
      ['Tipo', TIPOS_MERMA[formMerma.elements.tipo.value]],
      ['Cantidad', conUnidadDe(producto, cantidad)],
      ['Motivo', formMerma.elements.motivo.value.trim()],
      ['Stock actual', `${conUnidadDe(producto, producto.stock_actual)} → ${conUnidadDe(producto, saldo)}`, 'ficha-destacada'],
    ],
    nota: saldo <= producto.stock_minimo ? `Quedará en su stock mínimo o por debajo (${conUnidadDe(producto, producto.stock_minimo)}).` : '',
    textoConfirmar: 'Registrar merma',
  });
  if (!confirmado) return;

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

    const { merma, producto: guardado } = resultado.datos;
    // Al abrir el Kardex se verá este insumo con la merma arriba (y en el historial general).
    insumoKardex = guardado.id;
    const mensaje = `${conUnidadDe(merma, merma.cantidad)} de ${merma.insumo}. Queda ${conUnidadDe(guardado, guardado.stock_actual)}.`;
    sellarAceptado(formMerma, `Merma registrada: ${mensaje}`);
    cantidadMerma.value = '';
    formMerma.elements.motivo.value = '';
    // La merma recién registrada es de hoy: el filtro se extiende hasta hoy para que se vea.
    if (filtroMermas.elements.hasta.value < hoyIso()) filtroMermas.elements.hasta.value = hoyIso();
    await Promise.all([cargarInsumosMerma(), cargarHistorialMermas()]);
    if (guardado.en_alerta) Avisos.aviso('Merma registrada · stock mínimo', `${mensaje} Está en su mínimo o por debajo.`);
  } catch {
    mostrarError(elemento('error-merma'), ERROR_CONEXION);
  } finally {
    botonMerma.disabled = false;
    botonMerma.textContent = 'Registrar merma';
    actualizarAyudaMerma();
  }
}

/* ---------- Reportes (RF-11, RF-12) ---------- */

const DESCRIPCION_REPORTE = {
  inventario: 'Saldo inicial, movimientos y saldo final de cada insumo',
  kardex: 'Cada movimiento de un insumo con su saldo',
  produccion: 'Porciones, consumo teórico contra real y desviación',
  mermas: 'Técnicas y por factor humano, con totales por insumo',
};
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
      ...TIPOS_REPORTE.map(([valor, texto]) => opcion(valor, texto, { descripcion: DESCRIPCION_REPORTE[valor] }))
    );
    formReporte.elements.desde.value = inicioDeMes();
    formReporte.elements.hasta.value = hoyIso();
  }
  const resultado = await pedirApi('/api/productos');
  if (resultado?.ok) {
    const elegido = selectInsumoReporte.value;
    selectInsumoReporte.replaceChildren(
      ...resultado.datos.productos.map((p) => opcionInsumo(p))
    );
    if (elegido) selectInsumoReporte.value = elegido;
  }
  actualizarFiltroReporte();
  await verReporte();
}

/* ---------- Panel (RF-14) ---------- */

const filtroPeriodo = elemento('filtro-periodo');
// Período del panel: lo que se pide al servidor y cómo se nombra en pantalla.
const PERIODOS_PANEL = {
  hoy: { nombre: 'Hoy', ritmo: 'de hoy' },
  '14d': { nombre: 'Últimos 14 días', ritmo: 'de los últimos 14 días' },
  '1m': { nombre: 'Último mes', ritmo: 'del último mes' },
  '2m': { nombre: 'Últimos 2 meses', ritmo: 'de los últimos 2 meses' },
  '3m': { nombre: 'Últimos 3 meses', ritmo: 'de los últimos 3 meses' },
};
const periodoPanel = () => filtroPeriodo.querySelector('input:checked')?.value ?? '14d';
// Cambiar de período rápido cancela la consulta anterior: solo se pinta la última.
let consultaPanel = null;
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

  const veKardex = Boolean(modulosPermitidos.get('inventario')?.disponible);
  elemento('filas-critico').replaceChildren(
    ...insumos.map((insumo) => {
      const fila = document.createElement('tr');
      fila.className = 'fila-critica';
      const nombre = crearCelda('', 'Insumo', 'celda-nombre');
      nombre.append(crearNodo('span', 'nombre-texto', insumo.nombre), ' ', pastillaNivel(insumo));
      const cobertura = crearCelda('', 'Cobertura', 'col-medidor');
      cobertura.append(Graficos.medidor({ actual: insumo.stock_actual, minimo: insumo.stock_minimo, unidad: insumo.unidad }));
      fila.append(
        nombre,
        crearCelda(conUnidadDe(insumo, insumo.stock_actual), 'Stock', 'num cifra-critica'),
        crearCelda(conUnidadDe(insumo, insumo.stock_minimo), 'Mínimo', 'num'),
        insumo.faltante > 0
          ? crearCelda(conUnidadDe(insumo, insumo.faltante), 'Falta', 'num')
          : crearCelda('En el mínimo', 'Falta', 'num sin-dato'),
        cobertura
      );
      // Elegir la fila abre las existencias con el insumo listo para registrar su entrada.
      if (veKardex) {
        filaSeleccionable(fila, () => {
          insumoKardex = insumo.id;
          location.hash = '#/inventario';
        });
      }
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
  elemento('titulo-lista-produccion').hidden = total === 0;
  elemento('vacio-produccion').hidden = total > 0;

  // ¿Qué se produjo? Porciones sumadas por receta, de mayor a menor (las porciones sí se suman).
  const porReceta = new Map();
  producciones.forEach((p) => porReceta.set(p.receta, (porReceta.get(p.receta) ?? 0) + p.porciones));
  elemento('figura-produccion').hidden = porReceta.size === 0;
  if (porReceta.size) {
    Graficos.barras(
      elemento('grafico-produccion'),
      [...porReceta].map(([receta, suma]) => ({ etiqueta: receta, valor: suma, texto: `${suma} ${suma === 1 ? 'porción' : 'porciones'}` })),
      { descripcion: 'Porciones producidas hoy por receta' }
    );
  }
}

/* ---------- Tendencias del período: hallazgos y gráficos del panel ---------- */

const formatoDiaCorto = new Intl.DateTimeFormat('es-SV', { day: 'numeric', month: 'short' });
const formatoDiaMedio = new Intl.DateTimeFormat('es-SV', { weekday: 'short', day: 'numeric', month: 'short' });
const diaDeIso = (iso) => new Date(`${iso}T12:00:00`);
const textoDia = (iso) => formatoDiaCorto.format(diaDeIso(iso)).replace('.', '');
const textoDiaMedio = (iso) => formatoDiaMedio.format(diaDeIso(iso)).replaceAll('.', '');
const RECETAS_EN_ANILLO = 3;
// La receta líder en el color de dato; las siguientes en grises que se aclaran; el resto, el neutro.
const COLORES_RECETA = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)'];
const DIAS_TOPE = 30;
const plural = (n, uno, varios) => `${formatoCantidad.format(n)} ${n === 1 ? uno : varios}`;
const hora2 = (h) => String(h).padStart(2, '0');

// Cómo se nombra cada punto de la serie: el día, o la franja horaria si el período es "Hoy".
function rotulosSerie(t) {
  if (t.granularidad === 'hora') {
    return {
      eje: (p) => `${hora2(p.hora)} h`,
      globo: (p) => `${hora2(p.hora)}:00–${hora2((p.hora + 1) % 24)}:00`,
      unidad: 'hora',
    };
  }
  return { eje: (p) => textoDia(p.fecha), globo: (p) => textoDiaMedio(p.fecha), unidad: 'día' };
}

// Hallazgos: una cifra que responde una pregunta concreta, con su contexto en gris debajo.
function pintarHallazgos(t) {
  const lista = elemento('tendencias-hallazgos');
  const hallazgo = (termino, valor, notaTexto, clase = '') => {
    const grupo = crearNodo('div', clase);
    const dd = crearNodo('dd', '', valor);
    dd.append(crearNodo('span', 'hallazgo-nota', notaTexto));
    grupo.append(crearNodo('dt', '', termino), dd);
    return grupo;
  };
  const enPeriodo = t.granularidad === 'hora' ? 'hoy' : `en ${PERIODOS_PANEL[t.periodo]?.nombre.toLowerCase() ?? 'el período'}`;
  const primero = t.cobertura.find((c) => c.dias_cobertura !== null);
  const recetaTop = t.por_receta[0];
  const porciones = t.serie.reduce((s, d) => s + d.porciones, 0);
  const entradas = t.serie.reduce((s, d) => s + d.entradas, 0);
  const salidas = t.serie.reduce((s, d) => s + d.salidas, 0);
  const enAlerta = t.cobertura.filter((c) => c.en_alerta).length;
  const promedio = Math.round((porciones / t.dias) * 10) / 10;

  lista.replaceChildren(
    primero
      ? hallazgo(
          'Se acaba primero',
          primero.nombre,
          `en ${plural(primero.dias_cobertura, 'día', 'días')} al ritmo ${PERIODOS_PANEL[t.periodo]?.ritmo ?? 'del período'}`,
          primero.dias_cobertura <= 3 ? 'hallazgo-alerta' : primero.dias_cobertura <= 7 ? 'hallazgo-aviso' : ''
        )
      : hallazgo('Se acaba primero', '—', `sin consumo ${enPeriodo}`),
    recetaTop
      ? hallazgo('Receta más producida', recetaTop.receta, `${plural(recetaTop.porciones, 'porción', 'porciones')} en ${plural(recetaTop.producciones, 'producción', 'producciones')}`)
      : hallazgo('Receta más producida', '—', `aún no hay producción ${enPeriodo}`),
    hallazgo(
      'Porciones producidas',
      formatoCantidad.format(porciones),
      t.dias === 1 ? 'en lo que va del día' : `${formatoCantidad.format(promedio)} por día en promedio`
    ),
    hallazgo('Movimientos de inventario', formatoCantidad.format(entradas + salidas), `${plural(entradas, 'entrada', 'entradas')} · ${plural(salidas, 'salida', 'salidas')}`),
    hallazgo('Insumos en su mínimo', formatoCantidad.format(enAlerta), `de ${plural(t.cobertura.length, 'insumo', 'insumos')} · ahora`, enAlerta ? 'hallazgo-alerta' : '')
  );
}

function pintarTendencias(t) {
  const nombre = PERIODOS_PANEL[t.periodo]?.nombre ?? `Últimos ${t.dias} días`;
  const rango = t.desde === t.hasta ? `Hoy, ${textoDia(t.hasta)}, por hora` : `Del ${textoDia(t.desde)} al ${textoDia(t.hasta)}`;
  elemento('titulo-tendencias').textContent = nombre;
  elemento('tendencias-periodo').textContent = rango;
  pintarHallazgos(t);
  const rotulo = rotulosSerie(t);
  const etiquetas = t.serie.map(rotulo.eje);
  const porUnidad = `por ${rotulo.unidad}`;
  elemento('nombre-movimientos').textContent = `Entradas y salidas ${porUnidad}`;
  elemento('nombre-porciones').textContent = `Porciones producidas ${porUnidad}`;
  elemento('nota-dias').textContent = `Stock ÷ consumo diario ${PERIODOS_PANEL[t.periodo]?.ritmo ?? 'del período'}.`;

  // Barras divergentes: entradas arriba, salidas abajo, en una sola escala.
  Graficos.divergente(elemento('grafico-movimientos'), {
    etiquetas,
    arriba: t.serie.map((d) => d.entradas),
    abajo: t.serie.map((d) => d.salidas),
    nombreArriba: 'Entradas',
    nombreAbajo: 'Salidas (incluye producción y mermas)',
    detalle: (i) => `${rotulo.globo(t.serie[i])}: ${plural(t.serie[i].entradas, 'entrada', 'entradas')} · ${plural(t.serie[i].salidas, 'salida', 'salidas')}`,
    descripcion: `Entradas y salidas de inventario ${porUnidad}. ${rango}.`,
  });

  // Columnas: porciones por día (o por hora).
  Graficos.columnas(elemento('grafico-porciones'), {
    etiquetas,
    valores: t.serie.map((d) => d.porciones),
    detalle: (i) => `${rotulo.globo(t.serie[i])}: ${plural(t.serie[i].porciones, 'porción', 'porciones')}${t.serie[i].mermas ? ` · ${plural(t.serie[i].mermas, 'merma', 'mermas')}` : ''}`,
    descripcion: `Porciones producidas ${porUnidad}. ${rango}.`,
  });

  // Anillo: parte de la producción por receta. La líder en color de dato; las demás en grises.
  const principales = t.por_receta.slice(0, RECETAS_EN_ANILLO);
  const otras = t.por_receta.slice(RECETAS_EN_ANILLO).reduce((s, r) => s + r.porciones, 0);
  const totalPorciones = t.por_receta.reduce((s, r) => s + r.porciones, 0);
  Graficos.anillo(
    elemento('grafico-recetas'),
    [
      ...principales.map((r, i) => ({ etiqueta: r.receta, valor: r.porciones, color: COLORES_RECETA[i] })),
      ...(otras ? [{ etiqueta: 'Otras recetas', valor: otras, color: 'var(--chart-muted)' }] : []),
    ],
    {
      centro: formatoCantidad.format(totalPorciones),
      subcentro: totalPorciones === 1 ? 'porción' : 'porciones',
      descripcion: totalPorciones ? undefined : `Sin producción: ${nombre.toLowerCase()}.`,
    }
  );
  if (!t.por_receta.length) elemento('grafico-recetas').append(crearNodo('p', 'nota-grafico', `Aún no hay producción en el período (${nombre.toLowerCase()}).`));

  // Anillo: insumos por nivel. Gris lo suficiente; color solo lo que pide acción.
  const conteo = { ok: 0, limite: 0, bajo: 0, agotado: 0 };
  t.cobertura.forEach((c) => {
    conteo[nivelDe(c)] += 1;
  });
  Graficos.anillo(
    elemento('grafico-estado'),
    [
      { etiqueta: 'Suficiente', valor: conteo.ok, color: 'var(--chart-muted)' },
      { etiqueta: 'En el mínimo', valor: conteo.limite, color: 'var(--pill-warning-ink)' },
      { etiqueta: 'Bajo mínimo', valor: conteo.bajo, color: 'var(--pill-negative-ink)' },
      { etiqueta: 'Agotado', valor: conteo.agotado, color: 'var(--chart-agotado)' },
    ],
    { centro: formatoCantidad.format(t.cobertura.length), subcentro: t.cobertura.length === 1 ? 'insumo' : 'insumos' }
  );

  // Días de cobertura: cuándo se acaba cada insumo si se sigue consumiendo igual. El dato más accionable.
  const conRitmo = t.cobertura.filter((c) => c.dias_cobertura !== null).slice(0, 8);
  const lienzoDias = elemento('grafico-dias');
  const ritmo = PERIODOS_PANEL[t.periodo]?.ritmo ?? 'del período';
  if (!conRitmo.length) {
    lienzoDias.replaceChildren(crearNodo('p', 'vacio-bloque', `Sin salidas en el período (${nombre.toLowerCase()}): no hay ritmo de consumo para calcular la cobertura.`));
  } else {
    Graficos.barras(
      lienzoDias,
      conRitmo.map((c) => ({
        etiqueta: c.nombre,
        valor: Math.min(c.dias_cobertura, DIAS_TOPE),
        texto: c.dias_cobertura > DIAS_TOPE ? `más de ${DIAS_TOPE} días` : plural(c.dias_cobertura, 'día', 'días'),
        nivel: c.dias_cobertura <= 3 ? 'bajo' : c.dias_cobertura <= 7 ? 'limite' : 'ok',
      })),
      { descripcion: `Días de cobertura de cada insumo al ritmo de consumo ${ritmo}`, maximo: DIAS_TOPE, ordenar: false }
    );
    const sinRitmo = t.cobertura.length - conRitmo.length;
    lienzoDias.append(
      crearNodo(
        'p',
        'nota-grafico',
        `Barra completa: ${DIAS_TOPE} días o más. Rojo: 3 días o menos; ámbar: una semana o menos.${sinRitmo > 0 ? ` ${plural(sinRitmo, 'insumo', 'insumos')} más no aparecen.` : ''}`
      )
    );
  }
}

// Cobertura del inventario: cada insumo contra su mínimo, del más comprometido al más holgado.
// Gris lo que está bien y rojo/ámbar solo lo que pide acción, como en el resto de la app.
const COBERTURA_VISIBLES = 8;

async function cargarCobertura() {
  const bloque = elemento('panel-cobertura');
  if (!modulosPermitidos.get('inventario')?.disponible) {
    bloque.hidden = true;
    return;
  }
  const carga = cargaVigente;
  try {
    const resultado = await pedirApi('/api/inventario');
    if (!resultado || carga !== cargaVigente || !resultado.ok) {
      if (resultado && !resultado.ok) bloque.hidden = true;
      return;
    }
    pintarCobertura(resultado.datos.productos);
  } catch {
    // El panel principal ya avisa si falla la conexión; este bloque simplemente no aparece.
    bloque.hidden = true;
  }
}

function pintarCobertura(productos) {
  const bloque = elemento('panel-cobertura');
  bloque.hidden = productos.length === 0;
  if (!productos.length) return;

  const razon = (p) => (p.stock_minimo > 0 ? p.stock_actual / p.stock_minimo : Infinity);
  const ordenados = productos.toSorted((a, b) => razon(a) - razon(b) || a.nombre.localeCompare(b.nombre, 'es'));
  const sobre = productos.filter((p) => !p.en_alerta).length;
  elemento('panel-cobertura-total').textContent = `${sobre} de ${productos.length}`;
  elemento('panel-cobertura-texto').textContent = sobre === 1 ? 'insumo sobre su mínimo' : 'insumos sobre su mínimo';

  elemento('lista-cobertura').replaceChildren(
    ...ordenados.slice(0, COBERTURA_VISIBLES).map((p) => {
      const item = crearNodo('li', `cobertura-fila cobertura-${nivelDe(p)}`);
      const valor = crearNodo('span', 'cobertura-valor');
      valor.append(
        crearNodo('strong', '', conUnidadDe(p, p.stock_actual)),
        crearNodo('span', 'cobertura-razon', p.stock_minimo > 0 ? ` · ${formatoCantidad.format(Math.round(razon(p) * 100))} % del mínimo` : ' · sin mínimo')
      );
      item.append(crearNodo('span', 'cobertura-nombre', p.nombre), Graficos.medidor({ actual: p.stock_actual, minimo: p.stock_minimo, unidad: p.unidad }), valor);
      return item;
    })
  );
  const ocultos = productos.length - COBERTURA_VISIBLES;
  elemento('nota-cobertura').textContent = `La marca de cada barra es el stock mínimo; la barra completa, el doble.${
    ocultos > 0 ? ` Se muestran los ${COBERTURA_VISIBLES} más comprometidos; ${ocultos} más en Existencias.` : ''
  }`;
}

function pintarMermasPanel(mermas) {
  const { registros, tecnicas, factor_humano: humano, por_insumo: porInsumo } = mermas;
  elemento('panel-mermas-total').textContent = registros;
  elemento('panel-mermas-texto').textContent =
    registros === 0
      ? 'mermas'
      : `${registros === 1 ? 'merma' : 'mermas'}: ${tecnicas} ${tecnicas === 1 ? 'técnica' : 'técnicas'} y ${humano} por factor humano`;

  // Reparto de los registros por tipo: cuentas, no cantidades, así sí se pueden sumar entre insumos.
  const grafico = elemento('grafico-mermas');
  grafico.hidden = registros === 0;
  if (registros) {
    grafico.replaceChildren(
      Graficos.proporcion([
        { etiqueta: 'Técnica', valor: tecnicas, texto: String(tecnicas), clase: 'parte-neutra' },
        { etiqueta: 'Factor humano', valor: humano, texto: String(humano), clase: 'parte-acento' },
      ])
    );
  }

  elemento('filas-mermas-panel').replaceChildren(
    ...porInsumo.map((t) => {
      const fila = document.createElement('tr');
      // Las cantidades no se suman entre insumos (libras y litros): cada fila con su unidad,
      // y su composición como proporción dentro de la misma fila.
      const composicion = crearCelda('', 'Composición', 'col-medidor');
      composicion.append(
        Graficos.proporcion(
          [
            { etiqueta: 'Técnica', valor: t.tecnica, texto: conUnidadDe(t, t.tecnica), clase: 'parte-neutra' },
            { etiqueta: 'Factor humano', valor: t.factor_humano, texto: conUnidadDe(t, t.factor_humano), clase: 'parte-acento' },
          ],
          { compacta: true }
        )
      );
      fila.append(
        crearCelda(t.insumo, 'Insumo', 'celda-nombre'),
        crearCelda(conUnidadDe(t, t.tecnica), 'Técnica', 'num'),
        crearCelda(conUnidadDe(t, t.factor_humano), 'Factor humano', 'num'),
        crearCelda(conUnidadDe(t, t.total), 'Total', 'num celda-saldo'),
        composicion,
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
  mostrarError(elemento('error-panel'), '');
  elemento('reintentar-panel').hidden = true;
  consultaPanel?.abort();
  const control = new AbortController();
  consultaPanel = control;
  const vista = elemento('vista-dashboard');
  // Mientras llega el período nuevo, los bloques que dependen de él se atenúan (sin saltos de altura).
  vista.classList.add('panel-actualizando');
  vista.setAttribute('aria-busy', 'true');

  try {
    const consulta = new URLSearchParams({ periodo: periodoPanel() });
    const resultado = await pedirApi(`/api/dashboard?${consulta}`, { signal: control.signal });
    if (!resultado || carga !== cargaVigente || control.signal.aborted) return;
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
    elemento('panel-tendencias').hidden = !panel.tendencias;
    if (panel.tendencias) pintarTendencias(panel.tendencias);
    pintarRangoPanel(panel);
    estado.hidden = true;
  } catch {
    if (carga !== cargaVigente || control.signal.aborted) return;
    ['panel-critico', 'panel-produccion', 'panel-mermas', 'panel-tendencias'].forEach((id) => {
      elemento(id).hidden = true;
    });
    estado.hidden = false;
    estado.textContent = 'No se pudo cargar el panel.';
    elemento('reintentar-panel').hidden = false;
  } finally {
    if (consultaPanel === control) {
      consultaPanel = null;
      vista.classList.remove('panel-actualizando');
      vista.removeAttribute('aria-busy');
    }
  }
}

// Texto del rango elegido, junto al selector y en las mermas: el período siempre se lee con fechas.
function pintarRangoPanel(panel) {
  const rango = panel.tendencias ?? panel.mermas;
  const texto = !rango ? '' : rango.desde === rango.hasta ? `Hoy, ${textoDia(rango.hasta)}` : `Del ${textoDia(rango.desde)} al ${textoDia(rango.hasta)}`;
  elemento('periodo-rango').textContent = texto;
  const nombre = PERIODOS_PANEL[periodoPanel()].nombre;
  elemento('panel-mermas-periodo').textContent = !panel.mermas ? '' : texto.startsWith(nombre) ? texto : `${nombre} · ${texto}`;
}

async function cargarPanel() {
  prepararVista(elemento('vista-dashboard'), 'Panel');
  const estado = elemento('estado-panel');
  if (['panel-critico', 'panel-produccion', 'panel-mermas'].every((id) => elemento(id).hidden)) {
    estado.hidden = false;
    estado.textContent = 'Cargando panel…';
  }
  // La cobertura no depende del período de mermas: se pide a la vez y no se repite al consultar.
  await Promise.all([cargarDatosPanel(), cargarCobertura()]);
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

let familiasCompra = [];

// Ficha de la requisición: el insumo (específica) o la familia (por familia) que se va a pedir.
function pintarFichaRequisicion() {
  const ficha = elemento('ficha-requisicion');
  if (tipoRequisicion() === 'ESPECIFICA') {
    const insumo = insumoCompra();
    if (!insumo) {
      ocultarFicha(ficha);
      return;
    }
    fichaInsumo(ficha, insumo, 'Insumo a pedir');
    return;
  }
  const familia = familiasCompra.find((f) => f.familia === selectFamilia.value);
  if (!familia) {
    ocultarFicha(ficha);
    return;
  }
  const insumos = insumosCompra.filter((p) => p.familia === familia.familia);
  pintarFicha(ficha, {
    etiqueta: 'Familia a pedir',
    nombre: familia.familia,
    codigo: `${insumos.length} ${insumos.length === 1 ? 'insumo' : 'insumos'}`,
    meta: [familia.por_comprar ? `${familia.por_comprar} por comprar ahora` : 'Ningún insumo bajo su nivel de reposición'],
    datos: insumos
      .filter((p) => sugeridaDe(p) > 0)
      .map((p) => [p.nombre, `sugerido ${conUnidadDe(p, sugeridaDe(p))}`]),
  });
}

function actualizarAyudaInsumoCompra() {
  const insumo = insumoCompra();
  const ayuda = elemento('ayuda-req-producto');
  pintarFichaRequisicion();
  // La fila del insumo elegido se marca también en "Por comprar ahora".
  pintarPorComprar();
  if (!insumo) {
    ayuda.textContent = '';
    return;
  }
  const sugerida = sugeridaDe(insumo);
  ayuda.textContent = `Stock ${conUnidadDe(insumo, insumo.stock_actual)} · mínimo ${conUnidadDe(insumo, insumo.stock_minimo)} · ${
    sugerida > 0 ? `sugerido ${conUnidadDe(insumo, sugerida)}` : 'stock suficiente: indica la cantidad'
  }`;
}

// descripcion: segunda línea en el menú desplegable.
function opcion(valor, texto, { deshabilitada = false, descripcion = '' } = {}) {
  const nodo = document.createElement('option');
  nodo.value = valor;
  nodo.textContent = texto;
  nodo.disabled = deshabilitada;
  if (descripcion) nodo.dataset.descripcion = descripcion;
  return nodo;
}

function pintarFamilias(familias) {
  familiasCompra = familias;
  const elegida = selectFamilia.value;
  selectFamilia.replaceChildren(
    ...(familias.length
      ? familias.map((f) => {
          const nodo = opcion(f.familia, f.familia, { descripcion: f.por_comprar ? `${f.por_comprar} por comprar ahora` : 'Al día: nada bajo su nivel de reposición' });
          nodo.dataset.categoria = Categorias.de(f.familia);
          return nodo;
        })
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
    ...insumosCompra.map((p) => opcionInsumo(p, { extra: sugeridaDe(p) > 0 ? `sugerido ${conUnidadDe(p, sugeridaDe(p))}` : '' }))
  );
  if (insumosCompra.some((p) => p.id === elegido)) selectInsumoCompra.value = elegido;
  actualizarAyudaInsumoCompra();
}

// Elegir un insumo de "Por comprar ahora" prepara una requisición específica con él.
function prepararEspecifica(insumo) {
  formRequisicion.elements.tipo.value = 'ESPECIFICA';
  selectInsumoCompra.value = insumo.id;
  cantidadCompra.value = '';
  actualizarTipoRequisicion();
  llevarAlPanel(formRequisicion);
  selectProveedor.focus({ preventScroll: true });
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
      if (Number(selectInsumoCompra.value) === p.id && tipoRequisicion() === 'ESPECIFICA') fila.classList.add('fila-elegida');
      filaSeleccionable(fila, () => prepararEspecifica(p));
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
      ? proveedores.map((p) => opcion(p.id, p.nombre, { descripcion: `Proveedor N.º ${p.id}` }))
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
    enlace.className = 'enlace enlace-descarga';
    enlace.href = rutaExportar(requisicion, formato);
    enlace.download = '';
    enlace.append(crearIcono('descarga'), texto);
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

  // Emitir guarda una orden con número propio: se confirma con lo que se va a pedir y a quién.
  const proveedor = selectProveedor.selectedOptions[0]?.textContent ?? '';
  const porFamilia = cuerpo.tipo === 'FAMILIA';
  const insumo = insumoCompra();
  const pedido = porFamilia
    ? [['Familia', cuerpo.familia], ['Insumos', `${insumosCompra.filter((p) => p.familia === cuerpo.familia && sugeridaDe(p) > 0).length} por comprar`]]
    : [['Insumo', insumo.nombre], ['Cantidad', conUnidadDe(insumo, cuerpo.cantidad ?? sugeridaDe(insumo)) + (cuerpo.cantidad === undefined ? ' (sugerida)' : '')]];
  const confirmado = await confirmarEscritura(formRequisicion, {
    tono: 'info',
    titulo: `¿Emitir la requisición a ${proveedor}?`,
    mensaje: 'Se guarda una orden de compra con número propio, lista para descargar. No cambia el inventario.',
    ficha: [['Pedido', porFamilia ? 'Por familia' : 'Específica'], ...pedido, ['Proveedor', proveedor, 'ficha-destacada']],
    textoConfirmar: 'Emitir requisición',
    cancelado: 'No se emitió ninguna orden.',
  });
  if (!confirmado) return;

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
    const { requisicion } = resultado.datos;
    sellarAceptado(formRequisicion, `Orden ${requisicion.numero_orden} emitida: ${requisicion.proveedor} · ${plural(requisicion.detalle.length, 'insumo', 'insumos')}. Ya puedes descargarla.`);
    mostrarOrden(requisicion);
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
  const bloque = elemento('nuevo-proveedor');
  const nombre = campo.value.trim();
  const confirmado = await confirmarEscritura(bloque, {
    tono: 'info',
    titulo: `¿Agregar el proveedor ${nombre}?`,
    mensaje: 'Quedará en la lista de proveedores y elegido para esta requisición.',
    ficha: [['Proveedor', nombre]],
    textoConfirmar: 'Agregar proveedor',
    cancelado: 'No se agregó el proveedor.',
  });
  if (!confirmado) return;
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
    await sellarAceptado(bloque, `${resultado.datos.proveedor.nombre} ya está elegido en la requisición.`);
    campo.value = '';
    bloque.open = false;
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

  // Crear o editar un insumo siempre se confirma, con los cambios campo por campo.
  // Cambiar el stock inicial mueve el stock actual (y deja un ajuste en el kardex): tono de aviso.
  const editado = insumoEnEdicion;
  const datos = leerFormularioInsumo();
  const nombreNuevo = datos.nombre.trim();
  // Sin nombre no hay nada que confirmar: el error va junto al campo (el servidor valida lo mismo).
  if (!nombreNuevo) {
    pintarErroresInsumo([{ campo: 'nombre', mensaje: 'El nombre es obligatorio' }]);
    return;
  }
  const conUnidadNueva = (valor) => `${formatoCantidad.format(valor ?? 0)} ${datos.unidad}`;
  const resultante = stockActualResultante();
  const mueveStock = Boolean(editado) && resultante !== null && resultante !== editado.stock_actual;
  const minimo = Number(datos.stock_minimo);

  let ficha;
  if (editado) {
    const conUnidadAnterior = (valor) => `${formatoCantidad.format(valor ?? 0)} ${editado.unidad}`;
    const cambios = [
      ['Nombre', editado.nombre, nombreNuevo],
      ['Unidad', editado.unidad, datos.unidad],
      ['Familia', editado.familia ?? '—', datos.familia.trim() || '—'],
      ['Stock mínimo', conUnidadAnterior(editado.stock_minimo), conUnidadNueva(datos.stock_minimo)],
      ['Stock inicial', conUnidadAnterior(editado.stock_inicial), conUnidadNueva(datos.stock_inicial)],
    ].filter(([, antes, despues]) => antes !== despues);
    // Sin cambios no hay nada que escribir: no se pide confirmación ni se llama al servidor.
    if (!cambios.length) {
      dialogoInsumo.close();
      Avisos.info('Sin cambios', `${editado.nombre} sigue igual.`);
      return;
    }
    ficha = [
      ['Insumo', `${editado.nombre} · ID ${editado.id}`],
      ...cambios.map(([campo, antes, despues]) => [campo, `${antes} → ${despues}`]),
      ...(mueveStock ? [['Stock actual', `${conUnidadAnterior(editado.stock_actual)} → ${conUnidadNueva(resultante)}`, 'ficha-destacada']] : []),
    ];
  } else {
    ficha = [
      ['Insumo', nombreNuevo],
      ['Unidad', datos.unidad],
      ...(datos.familia.trim() ? [['Familia', datos.familia.trim()]] : []),
      ['Stock inicial', conUnidadNueva(datos.stock_inicial), 'ficha-destacada'],
      ['Stock mínimo', conUnidadNueva(datos.stock_minimo)],
    ];
  }
  const confirmado = await confirmarEscritura(formInsumo, {
    tono: mueveStock ? 'aviso' : 'info',
    titulo: !editado ? `¿Crear el insumo ${nombreNuevo}?` : mueveStock ? `¿Cambiar el stock de ${editado.nombre}?` : `¿Guardar los cambios de ${editado.nombre}?`,
    mensaje: !editado
      ? 'El insumo entra al inventario con su stock inicial como primer movimiento del kardex.'
      : mueveStock
        ? 'Al cambiar el stock inicial, el stock actual se desplaza en la misma cantidad y queda un ajuste en el historial del insumo.'
        : 'Los cambios se ven de inmediato en existencias, recetas y reportes.',
    ficha,
    nota: mueveStock && resultante <= minimo ? `Quedará en su stock mínimo o por debajo (${conUnidadNueva(minimo)}).` : '',
    textoConfirmar: !editado ? 'Crear insumo' : mueveStock ? 'Guardar y ajustar stock' : 'Guardar cambios',
    cancelado: 'El insumo no se guardó. Tus datos siguen en el formulario.',
  });
  if (!confirmado) return;

  botonGuardar.disabled = true;
  botonGuardar.textContent = 'Guardando…';

  const opciones = insumoEnEdicion
    ? [`/api/productos/${insumoEnEdicion.id}`, conCuerpo('PUT', leerFormularioInsumo())]
    : ['/api/productos', conCuerpo('POST', leerFormularioInsumo())];

  try {
    const resultado = await pedirApi(...opciones);
    if (!resultado) return;

    if (resultado.ok) {
      const eraEdicion = Boolean(insumoEnEdicion);
      await sellarAceptado(formInsumo, `${eraEdicion ? 'Insumo actualizado' : 'Insumo creado'}: ${nombreNuevo}.`);
      if (dialogoInsumo.open) dialogoInsumo.close();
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
// Pantalla completa de receta: imprime solo la receta (estilos.css oculta todo lo demás al imprimir).
elemento('pantalla-imprimir').addEventListener('click', () => window.print());
elemento('agregar-ingrediente').addEventListener('click', () => agregarIngrediente().querySelector('select').focus());
elemento('cancelar-receta').addEventListener('click', () => dialogoReceta.close());
elemento('reintentar-recetas').addEventListener('click', cargarRecetas);
elemento('receta-ver-completa').addEventListener('click', () => recetaVista && abrirVistaReceta(recetaVista));
elemento('cerrar-ver-receta').addEventListener('click', () => elemento('dialogo-ver-receta').close());
// Pulsar fuera de la vista grande (en el fondo) la cierra, como en cualquier hoja flotante.
elemento('dialogo-ver-receta').addEventListener('click', (evento) => {
  if (evento.target === evento.currentTarget) evento.currentTarget.close();
});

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

filtroMovimientos.addEventListener('submit', (evento) => {
  evento.preventDefault();
  cargarHistorialGeneral();
});
// Tipo, insumo y usuario consultan al elegirlos; el texto, al pulsar Enter o «Consultar».
[selectTipoHistorial, selectInsumoHistorial, selectUsuarioHistorial].forEach((select) => select.addEventListener('change', cargarHistorialGeneral));
elemento('limpiar-filtro-movimientos').addEventListener('click', limpiarFiltroMovimientos);
elemento('reintentar-movimientos-general').addEventListener('click', cargarHistorialGeneral);

// Cada período se pide al elegirlo: no hace falta un botón "Consultar".
filtroPeriodo.addEventListener('change', cargarDatosPanel);
elemento('reintentar-panel').addEventListener('click', cargarPanel);

formRequisicion.addEventListener('submit', emitirRequisicion);
formRequisicion.addEventListener('change', (evento) => {
  if (evento.target.name === 'tipo') actualizarTipoRequisicion();
  if (evento.target === selectInsumoCompra || evento.target === selectFamilia) actualizarAyudaInsumoCompra();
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
  try {
    await pedirJson('/api/auth/logout', { method: 'POST' });
    // La siguiente persona que entre empieza en su propio inicio, no en la ruta anterior.
    history.replaceState(null, '', location.pathname);
    mostrarLogin();
  } catch {
    avisarError('No se pudo cerrar la sesión', ERROR_CONEXION);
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
