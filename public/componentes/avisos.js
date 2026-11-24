// Avisos flotantes y confirmaciones: reemplazan alert() y confirm() del navegador.
// - Avisos.exito / aviso / error / info: tarjetas flotantes que se cierran solas (los errores no).
// - Avisos.confirmar({...}): diálogo que nombra la acción y el registro afectado; devuelve una promesa.
// Solo usa nodos del DOM y clases: la política de seguridad no admite estilos en línea.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const MAXIMO_VISIBLES = 4;
  // Los errores se quedan hasta que la persona los cierra (WCAG 2.2.1): pueden explicar qué corregir.
  const DURACION = { exito: 5000, info: 5000, aviso: 8000, error: 0 };
  const ICONO = { exito: 'i-ok', info: 'i-info', aviso: 'i-alerta', error: 'i-error' };
  const TITULO = { exito: 'Listo', info: 'Aviso', aviso: 'Atención', error: 'Algo salió mal' };

  const $ = (id) => document.getElementById(id);

  function icono(id, clase = 'icono') {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', clase);
    svg.setAttribute('aria-hidden', 'true');
    const uso = document.createElementNS(NS, 'use');
    uso.setAttribute('href', `#${id}`);
    svg.append(uso);
    return svg;
  }

  function nodo(etiqueta, clase, texto) {
    const n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  /* ---------- Avisos flotantes ---------- */

  // El lector de pantalla recibe el texto por regiones vivas fijas del HTML: un nodo recién
  // insertado con role="status" no siempre se anuncia.
  function anunciar(tono, texto) {
    const region = $(tono === 'error' ? 'anuncio-urgente' : 'anuncio-cortes');
    if (!region) return;
    region.textContent = '';
    // Vaciar y volver a escribir en otro ciclo hace que el mismo mensaje se anuncie dos veces seguidas.
    requestAnimationFrame(() => {
      region.textContent = texto;
    });
  }

  function cerrarAviso(tarjeta) {
    if (tarjeta.dataset.cerrando) return;
    tarjeta.dataset.cerrando = '1';
    clearTimeout(tarjeta._temporizador);
    tarjeta.classList.add('saliendo');
    // Sin animación (movimiento reducido) el evento no llega: el respaldo retira la tarjeta igual.
    const retirar = () => tarjeta.remove();
    tarjeta.addEventListener('animationend', retirar, { once: true });
    setTimeout(retirar, 400);
  }

  // Pasar el puntero o el foco por encima pausa la cuenta: nadie pierde un mensaje mientras lo lee.
  function programarCierre(tarjeta, duracion) {
    if (!duracion) return;
    let restante = duracion;
    let inicio = 0;
    const correr = () => {
      inicio = Date.now();
      tarjeta.classList.remove('pausado');
      tarjeta._temporizador = setTimeout(() => cerrarAviso(tarjeta), restante);
    };
    const pausar = () => {
      if (tarjeta.classList.contains('pausado')) return;
      clearTimeout(tarjeta._temporizador);
      restante -= Date.now() - inicio;
      tarjeta.classList.add('pausado');
    };
    const reanudar = () => {
      if (tarjeta.matches(':hover') || tarjeta.contains(document.activeElement)) return;
      correr();
    };
    tarjeta.addEventListener('pointerenter', pausar);
    tarjeta.addEventListener('pointerleave', reanudar);
    tarjeta.addEventListener('focusin', pausar);
    tarjeta.addEventListener('focusout', () => setTimeout(reanudar));
    tarjeta.style.setProperty('--duracion', `${duracion}ms`);
    correr();
  }

  function mostrar({ tono = 'info', titulo = TITULO[tono], mensaje = '', duracion = DURACION[tono] } = {}) {
    const pila = $('avisos');
    if (!pila) return null;

    const tarjeta = nodo('div', `aviso-flotante aviso-${tono}`);
    const cuerpo = nodo('div', 'aviso-cuerpo');
    cuerpo.append(nodo('p', 'aviso-titulo', titulo));
    if (mensaje) cuerpo.append(nodo('p', 'aviso-mensaje', mensaje));

    const cerrar = nodo('button', 'aviso-cerrar');
    cerrar.type = 'button';
    cerrar.setAttribute('aria-label', 'Cerrar aviso');
    cerrar.append(icono('i-cerrar'));
    cerrar.addEventListener('click', () => cerrarAviso(tarjeta));

    tarjeta.append(icono(ICONO[tono], 'icono aviso-icono'), cuerpo, cerrar);
    if (duracion) tarjeta.append(nodo('span', 'aviso-tiempo'));

    // El más nuevo arriba; los más viejos se retiran para no tapar la pantalla.
    pila.prepend(tarjeta);
    [...pila.children].filter((t) => !t.dataset.cerrando).slice(MAXIMO_VISIBLES).forEach(cerrarAviso);

    programarCierre(tarjeta, duracion);
    anunciar(tono, `${titulo}. ${mensaje}`);
    return tarjeta;
  }

  // Al cerrar sesión no deben quedar mensajes de la persona anterior.
  function limpiar() {
    $('avisos')?.replaceChildren();
  }

  /* ---------- Confirmaciones ---------- */

  const TONOS_CONFIRMAR = {
    peligro: { icono: 'i-alerta', boton: 'boton-peligro' },
    aviso: { icono: 'i-alerta', boton: 'boton-advertencia' },
    info: { icono: 'i-info', boton: '' },
  };

  let pendiente = null;

  function pintarFicha(lista, ficha) {
    lista.replaceChildren(
      ...ficha.map(([termino, valor, clase]) => {
        const grupo = nodo('div', clase);
        grupo.append(nodo('dt', '', termino), nodo('dd', '', valor));
        return grupo;
      })
    );
    lista.hidden = ficha.length === 0;
  }

  /**
   * Pide confirmación antes de una operación sensible.
   * @param {object} o
   * @param {'peligro'|'aviso'|'info'} o.tono      Gravedad: cambia el color, el icono y el botón.
   * @param {string} o.titulo                       La pregunta, con el nombre del registro.
   * @param {string} o.mensaje                      Qué va a pasar.
   * @param {Array<[string,string,string?]>} o.ficha Datos del registro afectado (término, valor, clase).
   * @param {string} o.nota                         Consecuencia destacada (p. ej. "quedará bajo el mínimo").
   * @param {string} o.verificacion                 Si existe, una casilla que hay que marcar antes de confirmar.
   * @param {() => Promise<string|void>} o.ejecutar  Corre con el diálogo abierto; si devuelve texto, es el error.
   * @returns {Promise<boolean>} true si se confirmó (y, con ejecutar, si terminó sin error).
   */
  function confirmar({
    tono = 'aviso',
    titulo,
    mensaje = '',
    ficha = [],
    nota = '',
    verificacion = '',
    textoConfirmar = 'Confirmar',
    textoCargando = 'Procesando…',
    textoCancelar = 'Cancelar',
    ejecutar = null,
  }) {
    const dialogo = $('dialogo-confirmar');
    const boton = $('boton-confirmar');
    const cancelar = $('boton-cancelar-confirmar');
    const casilla = $('confirmar-casilla');
    const error = $('error-confirmar');
    const estilo = TONOS_CONFIRMAR[tono] ?? TONOS_CONFIRMAR.aviso;

    // Una confirmación abierta se da por cancelada si llega otra.
    pendiente?.(false);

    dialogo.className = `dialogo dialogo-confirmar confirmar-${tono}`;
    $('confirmar-icono').replaceChildren(icono(estilo.icono, 'icono'));
    $('confirmar-titulo').textContent = titulo;
    $('confirmar-texto').textContent = mensaje;
    $('confirmar-texto').hidden = !mensaje;
    pintarFicha($('confirmar-ficha'), ficha);
    $('confirmar-nota').textContent = nota;
    $('confirmar-nota').hidden = !nota;
    $('confirmar-verificacion').hidden = !verificacion;
    $('confirmar-verificacion-texto').textContent = verificacion;
    casilla.checked = false;
    error.hidden = true;
    boton.className = `boton boton-auto ${estilo.boton}`.trim();
    boton.textContent = textoConfirmar;
    boton.disabled = Boolean(verificacion);
    cancelar.textContent = textoCancelar;
    cancelar.disabled = false;

    return new Promise((resolver) => {
      const terminar = (valor) => {
        if (pendiente !== terminar) return;
        pendiente = null;
        boton.removeEventListener('click', alConfirmar);
        cancelar.removeEventListener('click', alCancelar);
        casilla.removeEventListener('change', alMarcar);
        dialogo.removeEventListener('cancel', alEscape);
        dialogo.removeEventListener('close', alCerrar);
        if (dialogo.open) dialogo.close();
        resolver(valor);
      };

      async function alConfirmar() {
        if (verificacion && !casilla.checked) return;
        if (!ejecutar) {
          terminar(true);
          return;
        }
        boton.disabled = true;
        cancelar.disabled = true;
        boton.textContent = textoCargando;
        error.hidden = true;
        let fallo = '';
        try {
          fallo = (await ejecutar()) || '';
        } catch {
          fallo = 'No se pudo conectar con el servidor. Inténtalo de nuevo.';
        }
        if (pendiente !== terminar) return;
        if (fallo) {
          // El error se queda dentro del diálogo: la persona ve qué falló sin perder el contexto.
          error.textContent = fallo;
          error.hidden = false;
          boton.disabled = false;
          cancelar.disabled = false;
          boton.textContent = textoConfirmar;
          return;
        }
        terminar(true);
      }

      const alCancelar = () => terminar(false);
      const alMarcar = () => {
        boton.disabled = !casilla.checked;
      };
      // Escape no interrumpe una operación en curso.
      const alEscape = (evento) => {
        if (cancelar.disabled) evento.preventDefault();
      };
      // El evento close de una confirmación anterior llega tarde: si el diálogo ya se reabrió, no aplica.
      const alCerrar = () => {
        if (!dialogo.open) terminar(false);
      };

      pendiente = terminar;
      boton.addEventListener('click', alConfirmar);
      cancelar.addEventListener('click', alCancelar);
      casilla.addEventListener('change', alMarcar);
      dialogo.addEventListener('cancel', alEscape);
      dialogo.addEventListener('close', alCerrar);

      dialogo.showModal();
      // En lo destructivo, el foco empieza en Cancelar: un Enter impulsivo no borra nada.
      (tono === 'peligro' ? (verificacion ? casilla : cancelar) : boton).focus();
    });
  }

  /* ---------- Sello en el lugar: el resultado se dice en el mismo espacio del formulario ---------- */

  const SELLOS = {
    aceptado: { icono: 'i-ok', titulo: 'Aceptado', duracion: 1800, anuncio: 'exito' },
    cancelado: { icono: 'i-cerrar', titulo: 'Proceso cancelado', duracion: 1600, anuncio: 'info' },
  };

  /**
   * Cubre el contenedor (formulario, tarjeta o lista) con un estado verde ("Aceptado") o rojo
   * ("Proceso cancelado") que entra con una transición suave, se sostiene un momento y se retira.
   * Lo de debajo no se toca: al aceptar, el formulario se limpia detrás del sello; al cancelar,
   * reaparece tal como estaba. Un clic en el sello lo retira antes.
   * El nodo se crea al llamar y se destruye al terminar: no queda nada oculto en el DOM.
   * @returns {Promise<void>} se cumple cuando el sello ya no está.
   */
  function sellar(contenedor, estado, { titulo, mensaje = '', duracion } = {}) {
    const conf = SELLOS[estado];
    if (!contenedor || !conf || !contenedor.isConnected) return Promise.resolve();
    contenedor._sello?.retirar(true);

    const textoTitulo = titulo ?? conf.titulo;
    const sello = nodo('div', `sello sello-${estado}`);
    // El lector de pantalla lo recibe por la región viva fija: el nodo nuevo no siempre se anuncia.
    sello.setAttribute('aria-hidden', 'true');
    const caja = nodo('div', 'sello-caja');
    const marca = nodo('span', 'sello-marca');
    marca.append(icono(conf.icono, 'icono'));
    caja.append(marca, nodo('p', 'sello-titulo', textoTitulo));
    if (mensaje) caja.append(nodo('p', 'sello-mensaje', mensaje));
    sello.append(caja);

    contenedor.classList.add('con-sello', `con-sello-${estado}`);
    contenedor.append(sello);
    anunciar(conf.anuncio, mensaje ? `${textoTitulo}. ${mensaje}` : textoTitulo);

    return new Promise((resolver) => {
      let temporizador = 0;
      const control = {
        retirar(inmediato = false) {
          clearTimeout(temporizador);
          if (contenedor._sello !== control) return;
          contenedor._sello = null;
          let hecho = false;
          const fin = () => {
            if (hecho) return;
            hecho = true;
            sello.remove();
            // Si ya entró otro sello, el contenedor conserva su estado.
            if (!contenedor._sello) contenedor.classList.remove('con-sello', 'con-sello-aceptado', 'con-sello-cancelado');
            resolver();
          };
          if (inmediato) {
            fin();
            return;
          }
          sello.classList.add('saliendo');
          sello.addEventListener('animationend', fin, { once: true });
          // Sin animación (movimiento reducido) el evento no llega: el respaldo retira el sello igual.
          setTimeout(fin, 420);
        },
      };
      contenedor._sello = control;
      temporizador = setTimeout(() => control.retirar(), duracion ?? conf.duracion);
      sello.addEventListener('click', () => control.retirar(), { once: true });
    });
  }

  window.Avisos = {
    mostrar,
    limpiar,
    confirmar,
    sellar,
    exito: (titulo, mensaje, opciones) => mostrar({ tono: 'exito', titulo, mensaje, ...opciones }),
    info: (titulo, mensaje, opciones) => mostrar({ tono: 'info', titulo, mensaje, ...opciones }),
    aviso: (titulo, mensaje, opciones) => mostrar({ tono: 'aviso', titulo, mensaje, ...opciones }),
    error: (titulo, mensaje, opciones) => mostrar({ tono: 'error', titulo, mensaje, ...opciones }),
  };
})();
