const ROLES = {
  ADMINISTRADOR: 'Administrador',
  BODEGUERO: 'Bodeguero',
  COCINERO: 'Cocinero',
  CAJERO: 'Cajero',
};

// Solo decide qué se muestra; el backend aplica el permiso real.
const ROLES_ESCRITURA = ['ADMINISTRADOR', 'BODEGUERO'];

const CAMPOS_INSUMO = ['nombre', 'unidad', 'familia', 'stock_inicial', 'stock_minimo'];
const ERROR_CONEXION = 'No se pudo conectar con el servidor. Inténtalo de nuevo.';
const SESION_EXPIRADA = 'Tu sesión expiró. Vuelve a iniciar sesión.';

const formatoCantidad = new Intl.NumberFormat('es-SV', { maximumFractionDigits: 4 });

const elemento = (id) => document.getElementById(id);

const vistaLogin = elemento('vista-login');
const vistaApp = elemento('vista-app');
const formLogin = elemento('form-login');
const campoUsuario = elemento('username');
const campoPassword = elemento('password');
const botonLogin = elemento('boton-login');
const errorLogin = elemento('error-login');
const errorApp = elemento('error-app');
const botonNuevo = elemento('boton-nuevo');
const tabla = elemento('tabla-insumos');
const filas = elemento('filas-insumos');
const estadoInsumos = elemento('estado-insumos');
const botonReintentar = elemento('boton-reintentar');
const resumen = elemento('resumen-insumos');
const dialogoInsumo = elemento('dialogo-insumo');
const formInsumo = elemento('form-insumo');
const botonGuardar = elemento('boton-guardar');
const errorDialogo = elemento('error-dialogo');
const dialogoEliminar = elemento('dialogo-eliminar');
const errorEliminar = elemento('error-eliminar');
const botonConfirmar = elemento('boton-eliminar-confirmar');

let usuarioActual = null;
let insumoEnEdicion = null;
let insumoPorEliminar = null;

const puedeEscribir = () => ROLES_ESCRITURA.includes(usuarioActual?.rol);

function mostrarError(nodo, mensaje) {
  nodo.textContent = mensaje;
  nodo.hidden = !mensaje;
}

function marcarInvalidos(...campos) {
  [campoUsuario, campoPassword].forEach((campo) => {
    if (campos.includes(campo)) campo.setAttribute('aria-invalid', 'true');
    else campo.removeAttribute('aria-invalid');
  });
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

function mostrarLogin(mensaje = '') {
  usuarioActual = null;
  if (dialogoInsumo.open) dialogoInsumo.close();
  if (dialogoEliminar.open) dialogoEliminar.close();
  document.title = 'Iniciar sesión · SICAF';
  vistaApp.hidden = true;
  vistaLogin.hidden = false;
  filas.replaceChildren();
  mostrarError(errorLogin, mensaje);
  campoUsuario.focus();
}

// Pide a la API y devuelve al login si la sesión ya no es válida.
async function pedirApi(ruta, opciones) {
  const resultado = await pedirJson(ruta, opciones);
  if (resultado.status === 401) {
    mostrarLogin(SESION_EXPIRADA);
    return null;
  }
  return resultado;
}

function mostrarApp(usuario) {
  usuarioActual = usuario;
  document.title = 'Insumos · SICAF';
  elemento('sesion-datos').textContent = `${usuario.username} · ${ROLES[usuario.rol] ?? usuario.rol}`;
  botonNuevo.hidden = !puedeEscribir();
  elemento('columna-acciones').hidden = !puedeEscribir();
  vistaLogin.hidden = true;
  vistaApp.hidden = false;
  cargarInsumos();
}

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

function crearFila(insumo) {
  const fila = document.createElement('tr');
  fila.append(
    crearCelda(insumo.nombre, 'Insumo', 'celda-nombre'),
    crearCelda(insumo.familia ?? '—', 'Familia', insumo.familia ? '' : 'sin-dato'),
    crearCelda(insumo.unidad, 'Unidad'),
    crearCelda(formatoCantidad.format(insumo.stock_actual), 'Stock actual', 'num'),
    crearCelda(formatoCantidad.format(insumo.stock_minimo), 'Stock mínimo', 'num')
  );

  if (puedeEscribir()) {
    const acciones = document.createElement('td');
    acciones.className = 'col-acciones';
    acciones.append(
      crearAccion('Editar', `Editar ${insumo.nombre}`, 'accion', () => abrirEdicion(insumo)),
      crearAccion('Eliminar', `Eliminar ${insumo.nombre}`, 'accion accion-peligro', () => abrirEliminar(insumo))
    );
    fila.append(acciones);
  }
  return fila;
}

function mostrarEstado(mensaje, conReintento = false) {
  tabla.hidden = true;
  estadoInsumos.textContent = mensaje;
  estadoInsumos.hidden = false;
  botonReintentar.hidden = !conReintento;
}

function pintarInsumos(insumos, total) {
  resumen.textContent = `${total} ${total === 1 ? 'insumo activo' : 'insumos activos'}${puedeEscribir() ? '' : ' · Solo lectura para tu rol'}`;

  if (total === 0) {
    filas.replaceChildren();
    mostrarEstado(puedeEscribir() ? 'Todavía no hay insumos. Crea el primero con Nuevo insumo.' : 'Todavía no hay insumos.');
    return;
  }

  filas.replaceChildren(...insumos.map(crearFila));
  estadoInsumos.hidden = true;
  botonReintentar.hidden = true;
  tabla.hidden = false;
}

async function cargarInsumos() {
  mostrarEstado('Cargando insumos…');
  try {
    const resultado = await pedirApi('/api/productos');
    if (!resultado) return;
    if (!resultado.ok) throw new Error(resultado.datos.error.message);
    pintarInsumos(resultado.datos.productos, resultado.datos.total);
  } catch {
    resumen.textContent = '';
    mostrarEstado('No se pudieron cargar los insumos.', true);
  }
}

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
}

function abrirNuevo() {
  insumoEnEdicion = null;
  formInsumo.reset();
  limpiarErroresInsumo();
  elemento('dialogo-titulo').textContent = 'Nuevo insumo';
  elemento('grupo-stock-inicial').hidden = false;
  elemento('grupo-stock-actual').hidden = true;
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
  elemento('grupo-stock-inicial').hidden = true;
  elemento('grupo-stock-actual').hidden = false;
  elemento('valor-stock-actual').textContent = `${formatoCantidad.format(insumo.stock_actual)} ${insumo.unidad}`;
  dialogoInsumo.showModal();
  formInsumo.elements.nombre.focus();
}

function abrirEliminar(insumo) {
  insumoPorEliminar = insumo;
  mostrarError(errorEliminar, '');
  elemento('eliminar-titulo').textContent = `¿Eliminar ${insumo.nombre}?`;
  dialogoEliminar.showModal();
}

const numeroOVacio = (valor) => (valor === '' ? undefined : Number(valor));

function leerFormularioInsumo() {
  const { nombre, unidad, familia, stock_inicial: stockInicial, stock_minimo: stockMinimo } = formInsumo.elements;
  const datos = {
    nombre: nombre.value,
    unidad: unidad.value,
    familia: familia.value,
    stock_minimo: numeroOVacio(stockMinimo.value),
  };
  if (!insumoEnEdicion) datos.stock_inicial = numeroOVacio(stockInicial.value);
  return datos;
}

formLogin.addEventListener('submit', async (evento) => {
  evento.preventDefault();

  const username = campoUsuario.value.trim();
  const password = campoPassword.value;
  const faltantes = [!username && campoUsuario, !password && campoPassword].filter(Boolean);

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
      mostrarApp(datos.usuario);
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

formInsumo.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  limpiarErroresInsumo();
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

botonConfirmar.addEventListener('click', async () => {
  mostrarError(errorEliminar, '');
  botonConfirmar.disabled = true;
  try {
    const resultado = await pedirApi(`/api/productos/${insumoPorEliminar.id}`, { method: 'DELETE' });
    if (!resultado) return;

    if (resultado.ok) {
      dialogoEliminar.close();
      await cargarInsumos();
    } else {
      mostrarError(errorEliminar, resultado.datos.error.message);
    }
  } catch {
    mostrarError(errorEliminar, ERROR_CONEXION);
  } finally {
    botonConfirmar.disabled = false;
  }
});

botonNuevo.addEventListener('click', abrirNuevo);
botonReintentar.addEventListener('click', cargarInsumos);
elemento('boton-cancelar').addEventListener('click', () => dialogoInsumo.close());
elemento('boton-eliminar-cancelar').addEventListener('click', () => dialogoEliminar.close());

elemento('boton-salir').addEventListener('click', async () => {
  mostrarError(errorApp, '');
  try {
    await pedirJson('/api/auth/logout', { method: 'POST' });
    mostrarLogin();
  } catch {
    mostrarError(errorApp, ERROR_CONEXION);
  }
});

async function restaurarSesion() {
  try {
    const { ok, datos } = await pedirJson('/api/auth/me');
    if (ok) mostrarApp(datos.usuario);
  } catch {
    mostrarError(errorLogin, ERROR_CONEXION);
  }
}

restaurarSesion();
