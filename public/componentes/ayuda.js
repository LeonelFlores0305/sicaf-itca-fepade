// Modo ayuda: Ctrl + Q (o el botón "?" de la esquina) marca con un contorno suave cada elemento
// visible que tenga data-help="Qué hace esto". La explicación no aparece toda a la vez: una sola
// tarjeta oscura, de alto contraste, se muestra al pasar el cursor sobre un elemento marcado (o al
// llegar a él con Tab), junto a ese elemento.
//
// Costo cero mientras está apagado: solo existen un oyente de teclado en window y el botón de la
// esquina (que está en el HTML). La capa, el velo, los marcos y la tarjeta se crean al abrir y se
// destruyen al cerrar; los oyentes de desplazamiento, tamaño y puntero viven solo mientras está
// abierto (los del puntero cuelgan de la propia capa y se van con ella).
// No hay temporizadores, intervalos ni MutationObserver.
//
// La capa usa popover="manual": vive en la capa superior, por encima incluso de un <dialog> modal,
// y no vuelve inerte el resto de la página. Si hay un diálogo modal abierto, solo se explica lo que
// está dentro de él (lo de atrás no se puede usar en ese momento).
(() => {
  const MARGEN = 8;
  const SEPARACION = 8;
  // Un objetivo grande (una tabla, un formulario) lleva la tarjeta dentro de su esquina.
  const GRANDE = { alto: 150, ancho: 220 };

  let activa = null;

  function nodo(etiqueta, clase, texto) {
    const n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  /* ---------- Qué se explica ---------- */

  // El diálogo modal de más arriba, si hay uno: lo demás está inerte mientras siga abierto.
  function raizActual() {
    const modales = [...document.querySelectorAll('dialog[open]')].filter((d) => {
      try {
        return d.matches(':modal');
      } catch {
        return true;
      }
    });
    return modales.at(-1) ?? document;
  }

  // Solo lo que de verdad se ve: ni display:none, ni visibility:hidden, ni cajas de 0×0,
  // ni lo que está fuera de la ventana o dentro de algo inerte.
  function esVisible(el) {
    if (el.closest('[inert]')) return false;
    if (typeof el.checkVisibility === 'function') {
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    } else {
      const estilo = getComputedStyle(el);
      if (estilo.display === 'none' || estilo.visibility === 'hidden' || Number(estilo.opacity) === 0) return false;
    }
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  }

  // De mayor a menor área: un campo dentro de un formulario queda pintado encima del formulario,
  // así el cursor sobre el campo explica el campo y fuera de él, el formulario.
  function objetivos() {
    return [...raizActual().querySelectorAll('[data-help]')]
      .filter((el) => el.dataset.help.trim() && esVisible(el))
      .map((el) => ({ texto: el.dataset.help.trim(), caja: el.getBoundingClientRect() }))
      .sort((a, b) => b.caja.width * b.caja.height - a.caja.width * a.caja.height);
  }

  /* ---------- Colocación de la tarjeta ---------- */

  const seCruzan = (a, b) => a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto && b.y < a.y + a.alto;
  const limitar = (valor, min, max) => Math.min(Math.max(valor, min), Math.max(min, max));

  // Posiciones candidatas en orden de preferencia; cada una se ajusta a los bordes de la ventana.
  function candidatas(caja, ancho, alto) {
    const grande = caja.height >= GRANDE.alto && caja.width >= GRANDE.ancho;
    const dentro = [
      { x: caja.left + 10, y: caja.top + 10 },
      { x: caja.right - ancho - 10, y: caja.top + 10 },
    ];
    const fuera = [
      { x: caja.left, y: caja.bottom + SEPARACION },
      { x: caja.left, y: caja.top - alto - SEPARACION },
      { x: caja.right + SEPARACION, y: caja.top },
      { x: caja.left - ancho - SEPARACION, y: caja.top },
    ];
    return (grande ? [...dentro, ...fuera] : [...fuera, ...dentro]).map(({ x, y }) => ({
      x: limitar(x, MARGEN, innerWidth - ancho - MARGEN),
      y: limitar(y, MARGEN, innerHeight - alto - MARGEN),
      ancho,
      alto,
    }));
  }

  // La tarjeta no tapa la barra inferior ni el elemento que explica (si cabe fuera de él).
  function colocar(tarjeta, caja) {
    const ancho = tarjeta.offsetWidth;
    const alto = tarjeta.offsetHeight;
    const barra = activa.barra.getBoundingClientRect();
    const ocupadas = [{ x: barra.left, y: barra.top, ancho: barra.width, alto: barra.height }];
    const elegida = candidatas(caja, ancho, alto).find((o) => !ocupadas.some((b) => seCruzan(o, b))) ?? candidatas(caja, ancho, alto)[0];
    tarjeta.style.setProperty('--x', `${Math.round(elegida.x)}px`);
    tarjeta.style.setProperty('--y', `${Math.round(elegida.y)}px`);
  }

  /* ---------- Tarjeta: una sola, se muestra al pasar el cursor o al enfocar ---------- */

  function mostrar(marco, { animar = true } = {}) {
    if (!activa || !marco) return;
    const { tarjeta, texto } = activa;
    activa.actual?.classList.remove('activo');
    activa.actual = marco;
    marco.classList.add('activo');
    texto.textContent = marco.dataset.texto;
    tarjeta.hidden = false;
    // Reinicia la entrada suave en cada elemento nuevo (no al recolocar la misma tarjeta).
    if (animar) {
      tarjeta.classList.remove('entra');
      void tarjeta.offsetWidth;
      tarjeta.classList.add('entra');
    }
    colocar(tarjeta, marco.caja);
  }

  function ocultar(marco) {
    if (!activa || (marco && marco !== activa.actual)) return;
    activa.actual?.classList.remove('activo');
    activa.actual = null;
    activa.tarjeta.hidden = true;
  }

  // Delegación en la lista: un oyente para todos los marcos.
  const marcoDe = (evento) => evento.target.closest?.('.ayuda-marco');

  function alEntrar(evento) {
    const marco = marcoDe(evento);
    if (marco) mostrar(marco);
  }

  function alSalir(evento) {
    const marco = marcoDe(evento);
    if (!marco) return;
    // Pasar a un marco anidado o volver al de fuera ya lo resuelve el "over" siguiente.
    const hacia = evento.relatedTarget?.closest?.('.ayuda-marco');
    if (!hacia && document.activeElement !== marco) ocultar(marco);
  }

  /* ---------- Pintado de los contornos ---------- */

  function pintar() {
    if (!activa) return;
    const { lista, vacio, contador } = activa;
    const encontrados = objetivos();
    vacio.hidden = encontrados.length > 0;
    contador.textContent =
      encontrados.length === 1 ? '1 elemento con ayuda.' : `${encontrados.length} elementos con ayuda.`;
    // Al desplazar o cambiar el tamaño, la tarjeta abierta sigue a su elemento (si sigue a la vista).
    const leyendo = activa.actual?.dataset.texto;
    const conFoco = activa.actual && document.activeElement === activa.actual;
    ocultar();

    const marcos = encontrados.map(({ texto, caja }) => {
      // Un botón por elemento: se alcanza con Tab y el lector de pantalla lee la explicación.
      const marco = nodo('button', 'ayuda-marco');
      marco.type = 'button';
      marco.setAttribute('aria-label', texto);
      marco.dataset.texto = texto;
      marco.caja = caja;
      if (caja.left < 10 || caja.top < 10) marco.classList.add('en-borde');
      marco.style.setProperty('--x', `${Math.round(caja.left)}px`);
      marco.style.setProperty('--y', `${Math.round(caja.top)}px`);
      marco.style.setProperty('--ancho', `${Math.round(caja.width)}px`);
      marco.style.setProperty('--alto', `${Math.round(caja.height)}px`);
      const item = nodo('li', 'ayuda-item');
      item.append(marco);
      return item;
    });
    lista.replaceChildren(...marcos);
    if (leyendo === undefined) return;
    const mismo = [...lista.querySelectorAll('.ayuda-marco')].find((m) => m.dataset.texto === leyendo);
    if (!mismo) return;
    if (conFoco) mismo.focus({ preventScroll: true });
    mostrar(mismo, { animar: false });
  }

  // Desplazar o cambiar el tamaño recoloca, como mucho una vez por cuadro.
  function programarPintado() {
    if (!activa || activa.cuadro) return;
    activa.cuadro = requestAnimationFrame(() => {
      if (!activa) return;
      activa.cuadro = 0;
      pintar();
    });
  }

  /* ---------- Abrir y cerrar ---------- */

  function abrir() {
    if (activa) return;
    const capa = nodo('div', 'ayuda-capa');
    capa.setAttribute('role', 'dialog');
    capa.setAttribute('aria-label', 'Modo ayuda');
    const velo = nodo('div', 'ayuda-velo');
    velo.addEventListener('click', cerrar);

    const contador = nodo('span', 'ayuda-barra-contador');
    const barra = nodo('div', 'ayuda-barra');
    const textoBarra = nodo('p', 'ayuda-barra-texto');
    textoBarra.append(contador, ' Pasa el cursor sobre uno (o recórrelos con Tab) para leer qué hace. Ctrl + Q o Esc para salir.');
    barra.append(nodo('p', 'ayuda-barra-titulo', 'Modo ayuda'), textoBarra);
    const cerrarBoton = nodo('button', 'boton-ayuda boton-ayuda-activo', '×');
    cerrarBoton.type = 'button';
    cerrarBoton.setAttribute('aria-label', 'Cerrar el modo ayuda');
    cerrarBoton.title = 'Cerrar ayuda (Esc)';
    cerrarBoton.addEventListener('click', cerrar);

    const lista = nodo('ul', 'ayuda-lista');
    lista.setAttribute('aria-label', 'Elementos con ayuda en esta pantalla');
    lista.addEventListener('pointerover', alEntrar);
    lista.addEventListener('pointerout', alSalir);
    lista.addEventListener('focusin', alEntrar);
    lista.addEventListener('focusout', (evento) => {
      if (!evento.relatedTarget?.closest?.('.ayuda-marco')) ocultar(marcoDe(evento));
    });

    const tarjeta = nodo('div', 'ayuda-tarjeta');
    tarjeta.setAttribute('role', 'tooltip');
    tarjeta.setAttribute('aria-hidden', 'true'); // El marco ya lleva el texto en su aria-label.
    tarjeta.hidden = true;
    const texto = nodo('p', 'ayuda-tarjeta-texto');
    tarjeta.append(texto);

    const vacio = nodo('p', 'ayuda-vacio', 'Esta pantalla no tiene ayudas. Prueba en otro módulo.');
    vacio.hidden = true;
    capa.append(velo, lista, tarjeta, vacio, barra, cerrarBoton);

    // popover="manual" la sube a la capa superior (sobre diálogos modales); sin soporte, z-index alto.
    const conPopover = typeof capa.showPopover === 'function';
    if (conPopover) capa.popover = 'manual';
    (raizActual() === document ? document.body : raizActual()).append(capa);
    if (conPopover) capa.showPopover();

    activa = { capa, lista, vacio, barra, contador, tarjeta, texto, actual: null, cuadro: 0, foco: document.activeElement };
    document.documentElement.classList.add('ayuda-abierta');
    window.addEventListener('scroll', programarPintado, { capture: true, passive: true });
    window.addEventListener('resize', programarPintado, { passive: true });
    window.addEventListener('hashchange', cerrar);
    alternar.boton?.setAttribute('aria-expanded', 'true');
    pintar();
    cerrarBoton.focus({ preventScroll: true });
  }

  function cerrar() {
    if (!activa) return;
    const { capa, cuadro, foco } = activa;
    activa = null;
    cancelAnimationFrame(cuadro);
    window.removeEventListener('scroll', programarPintado, { capture: true });
    window.removeEventListener('resize', programarPintado);
    window.removeEventListener('hashchange', cerrar);
    document.documentElement.classList.remove('ayuda-abierta');
    if (capa.matches?.(':popover-open')) capa.hidePopover();
    capa.remove();
    alternar.boton?.setAttribute('aria-expanded', 'false');
    // El foco vuelve a donde estaba (si sigue en la página).
    if (foco?.isConnected && typeof foco.focus === 'function') foco.focus({ preventScroll: true });
  }

  function alternar() {
    if (activa) cerrar();
    else abrir();
  }

  /* ---------- Lo único que existe con la ayuda apagada ---------- */

  // Fase de captura: Esc cierra la ayuda sin cerrar también el diálogo o el menú que haya debajo.
  window.addEventListener(
    'keydown',
    (evento) => {
      const esQ = evento.code === 'KeyQ' || evento.key === 'q' || evento.key === 'Q';
      if (evento.ctrlKey && !evento.altKey && !evento.shiftKey && esQ) {
        evento.preventDefault();
        alternar();
        return;
      }
      if (activa && evento.key === 'Escape') {
        evento.preventDefault();
        evento.stopPropagation();
        cerrar();
      }
    },
    true
  );

  // El botón de la esquina ya está en el HTML: solo se le da su acción.
  function enlazarBoton() {
    alternar.boton = document.getElementById('boton-ayuda');
    alternar.boton?.addEventListener('click', alternar);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enlazarBoton, { once: true });
  else enlazarBoton();

  window.Ayuda = { abrir, cerrar, alternar, activa: () => Boolean(activa) };
})();
