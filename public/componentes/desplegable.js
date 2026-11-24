// Menús desplegables con el lenguaje del calendario: superficie flotante redondeada, encabezado,
// y cada opción con una marca discreta a la izquierda, título en negrita y una línea de descripción.
//
// La marca es neutra: un cuadro con borde fino y la inicial del registro (dos si el nombre tiene
// varias palabras), en el gris de los textos secundarios. Los insumos son la excepción: llevan el
// icono de línea de su categoría, con el color de esa familia. Si la opción lleva data-nivel
// (limite, bajo, agotado), la marca suma un punto en el tono de ese estado.
//
// Se monta sobre el <select> nativo, que queda oculto como fuente de verdad: los formularios,
// la validación y los oyentes de "change" de app.js siguen funcionando igual.
// Una <option> puede llevar data-descripcion (segunda línea), data-nivel (estado de stock) y
// data-categoria (icono de la familia del insumo, componentes/categorias.js).
(() => {
  const valorNativo = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  const instancias = new WeakMap();
  let abierto = null;
  let siguienteId = 0;
  const NIVELES = new Set(['limite', 'bajo', 'agotado']);
  // Palabras que no cuentan para las iniciales: "Arroz con pollo" → "AP".
  const MENORES = new Set(['a', 'al', 'con', 'de', 'del', 'el', 'en', 'la', 'las', 'los', 'para', 'por', 'sin', 'y']);

  /** Iniciales de un nombre: una letra si es una palabra, dos si son varias. */
  function inicialesDe(texto) {
    const palabras = String(texto ?? '')
      .trim()
      .split(/\s+/)
      .filter((p) => p && !MENORES.has(p.toLowerCase()));
    const letra = (p) => (p.match(/[\p{L}\p{N}]/u)?.[0] ?? '').toUpperCase();
    if (!palabras.length) return '';
    return palabras.length === 1 ? letra(palabras[0]) : letra(palabras[0]) + letra(palabras[1]);
  }

  /**
   * Marca del registro. Reutilizable fuera de los menús (recetas, gráficos, tablas).
   * Sin categoría: neutra, con las iniciales. Con categoría (insumos, ver componentes/categorias.js):
   * el icono de línea de esa categoría, en su color y sobre su tinte.
   */
  function crearMarca(texto, { tamano = '', nivel = '', categoria = '' } = {}) {
    const marca = document.createElement('span');
    marca.setAttribute('aria-hidden', 'true');
    pintarMarca(marca, texto, { tamano, nivel, categoria });
    return marca;
  }

  function pintarMarca(marca, texto, { tamano = '', nivel = '', categoria = '' } = {}) {
    const conIcono = Boolean(categoria) && Boolean(window.Categorias?.existe(categoria));
    marca.className = [
      'marca-item',
      tamano && `marca-item-${tamano}`,
      conIcono && `marca-categoria marca-cat-${categoria}`,
      NIVELES.has(nivel) && `marca-${nivel}`,
    ]
      .filter(Boolean)
      .join(' ');
    if (conIcono) marca.replaceChildren(window.Categorias.icono(categoria));
    else marca.textContent = inicialesDe(texto);
  }

  function nodo(etiqueta, clase, texto) {
    const n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  // La opción vacía ("Elige un insumo") es un marcador, no un registro: sin ficha.
  const esMarcador = (opcion) => !opcion || opcion.value === '';

  function mejorar(select) {
    if (!select || instancias.has(select)) return instancias.get(select);
    siguienteId += 1;
    const id = select.id || `desplegable-${siguienteId}`;
    if (!select.id) select.id = id;

    const etiqueta = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    const raiz = nodo('div', 'desplegable');
    select.before(raiz);
    raiz.append(select);
    select.classList.add('desplegable-nativo');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');

    const boton = nodo('button', 'desplegable-boton');
    boton.type = 'button';
    boton.id = `${id}-boton`;
    boton.setAttribute('aria-haspopup', 'listbox');
    boton.setAttribute('aria-expanded', 'false');
    const describe = select.getAttribute('aria-describedby');
    if (describe) boton.setAttribute('aria-describedby', describe);
    // La etiqueta pasa a nombrar el botón: pulsarla abre el menú, como con el campo nativo.
    if (etiqueta) {
      etiqueta.htmlFor = boton.id;
      if (!etiqueta.id) etiqueta.id = `${id}-etiqueta`;
    }
    const fichaBoton = crearMarca('');
    const textos = nodo('span', 'desplegable-textos');
    const titulo = nodo('span', 'desplegable-titulo');
    const descripcion = nodo('span', 'desplegable-descripcion');
    textos.append(titulo, descripcion);
    const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    chevron.setAttribute('class', 'icono desplegable-chevron');
    chevron.setAttribute('aria-hidden', 'true');
    const uso = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    uso.setAttribute('href', '#i-chevron-abajo');
    chevron.append(uso);
    boton.append(fichaBoton, textos, chevron);
    raiz.append(boton);
    if (etiqueta) boton.setAttribute('aria-labelledby', `${etiqueta.id} ${boton.id}`);

    let panel = null;
    let lista = null;
    let activa = -1;
    let busqueda = '';
    let relojBusqueda = 0;

    const opciones = () => [...select.options];
    const elegida = () => select.options[select.selectedIndex];

    /* ---------- Botón: refleja la opción elegida ---------- */

    function pintarBoton() {
      const opcion = elegida();
      const sinOpciones = select.options.length === 0;
      fichaBoton.hidden = esMarcador(opcion);
      if (!fichaBoton.hidden) pintarMarca(fichaBoton, opcion.textContent, { nivel: opcion.dataset.nivel, categoria: opcion.dataset.categoria });
      titulo.textContent = sinOpciones ? 'Sin opciones' : opcion?.textContent ?? '';
      titulo.classList.toggle('vacio', sinOpciones || esMarcador(opcion));
      descripcion.textContent = opcion?.dataset.descripcion ?? '';
      descripcion.hidden = !descripcion.textContent;
      boton.disabled = select.disabled || sinOpciones;
      if (select.getAttribute('aria-invalid') === 'true') boton.setAttribute('aria-invalid', 'true');
      else boton.removeAttribute('aria-invalid');
    }

    /* ---------- Panel flotante ---------- */

    function crearPanel() {
      panel = nodo('div', 'desplegable-panel');
      if (etiqueta) {
        const cabecera = nodo('p', 'desplegable-cabecera', etiqueta.textContent.replace(/\(opcional\)/i, '').trim());
        cabecera.id = `${id}-cabecera`;
        panel.append(cabecera);
      }
      lista = nodo('ul', 'desplegable-lista');
      lista.id = `${id}-lista`;
      lista.setAttribute('role', 'listbox');
      lista.tabIndex = -1;
      if (etiqueta) lista.setAttribute('aria-labelledby', `${id}-cabecera`);
      const vacia = opciones().length === 0;
      if (vacia) lista.append(nodo('li', 'desplegable-vacio', 'No hay opciones disponibles.'));
      opciones().forEach((opcion, i) => {
        const item = nodo('li', 'desplegable-opcion');
        item.id = `${id}-opcion-${i}`;
        item.setAttribute('role', 'option');
        item.dataset.indice = i;
        item.setAttribute('aria-selected', String(i === select.selectedIndex));
        if (opcion.disabled) item.setAttribute('aria-disabled', 'true');
        if (esMarcador(opcion)) item.classList.add('es-marcador');
        else item.append(crearMarca(opcion.textContent, { nivel: opcion.dataset.nivel, categoria: opcion.dataset.categoria }));
        const textosOpcion = nodo('span', 'desplegable-opcion-textos');
        textosOpcion.append(nodo('span', 'desplegable-opcion-titulo', opcion.textContent));
        if (opcion.dataset.descripcion) textosOpcion.append(nodo('span', 'desplegable-opcion-descripcion', opcion.dataset.descripcion));
        item.append(textosOpcion);
        lista.append(item);
      });
      panel.append(lista);

      // Dentro de un <dialog> modal el panel vive en el diálogo: fuera de él quedaría inerte.
      (select.closest('dialog') ?? document.body).append(panel);

      lista.addEventListener('pointermove', (evento) => {
        const item = evento.target.closest('.desplegable-opcion');
        if (item && Number(item.dataset.indice) !== activa) marcarActiva(Number(item.dataset.indice), { desplazar: false });
      });
      lista.addEventListener('click', (evento) => {
        const item = evento.target.closest('.desplegable-opcion');
        if (item) elegir(Number(item.dataset.indice));
      });
      lista.addEventListener('keydown', alTeclear);
      lista.addEventListener('focusout', (evento) => {
        const destino = evento.relatedTarget;
        if (destino && !panel?.contains(destino) && destino !== boton) cerrar();
      });
    }

    function marcarActiva(indice, { desplazar = true } = {}) {
      if (!lista) return;
      lista.querySelector('.activa')?.classList.remove('activa');
      activa = indice;
      const item = lista.querySelector(`[data-indice="${indice}"]`);
      if (!item) {
        lista.removeAttribute('aria-activedescendant');
        return;
      }
      item.classList.add('activa');
      lista.setAttribute('aria-activedescendant', item.id);
      if (desplazar) item.scrollIntoView({ block: 'nearest' });
    }

    // Próxima opción habilitada en la dirección indicada; se queda en el borde si no hay más.
    function mover(desde, paso) {
      const todas = opciones();
      for (let i = desde + paso; i >= 0 && i < todas.length; i += paso) if (!todas[i].disabled) return i;
      return desde;
    }

    function posicionar() {
      if (!panel) return;
      const hoja = window.matchMedia('(max-width: 640px)').matches;
      panel.classList.toggle('como-hoja', hoja);
      if (hoja) {
        ['left', 'top', 'width'].forEach((p) => panel.style.removeProperty(p));
        return;
      }
      const r = boton.getBoundingClientRect();
      const ancho = Math.max(r.width, 280);
      panel.style.width = `${ancho}px`;
      const alto = panel.offsetHeight;
      const margen = 8;
      const izquierda = Math.max(margen, Math.min(r.left, window.innerWidth - ancho - margen));
      const abajo = r.bottom + 6;
      const arriba = r.top - alto - 6;
      const top = abajo + alto <= window.innerHeight - margen || arriba < margen ? Math.min(abajo, Math.max(margen, window.innerHeight - alto - margen)) : arriba;
      panel.style.left = `${izquierda}px`;
      panel.style.top = `${top}px`;
    }

    function abrir() {
      if (boton.disabled || panel) return;
      if (abierto && abierto !== instancia) abierto.cerrar();
      abierto = instancia;
      window.Calendario?.cerrarTodos();
      crearPanel();
      boton.setAttribute('aria-expanded', 'true');
      boton.setAttribute('aria-controls', lista.id);
      posicionar();
      marcarActiva(select.selectedIndex >= 0 ? select.selectedIndex : mover(-1, 1));
      lista.focus({ preventScroll: true });
      document.addEventListener('pointerdown', fuera, true);
      window.addEventListener('scroll', posicionar, { capture: true, passive: true });
      window.addEventListener('resize', posicionar, { passive: true });
    }

    function cerrar({ devolverFoco = false } = {}) {
      if (!panel) return;
      panel.remove();
      panel = null;
      lista = null;
      activa = -1;
      boton.setAttribute('aria-expanded', 'false');
      boton.removeAttribute('aria-controls');
      if (abierto === instancia) abierto = null;
      document.removeEventListener('pointerdown', fuera, true);
      window.removeEventListener('scroll', posicionar, { capture: true });
      window.removeEventListener('resize', posicionar);
      if (devolverFoco) boton.focus();
    }

    function fuera(evento) {
      if (!panel?.contains(evento.target) && !boton.contains(evento.target)) cerrar();
    }

    function elegir(indice) {
      const opcion = select.options[indice];
      if (!opcion || opcion.disabled) return;
      const cambio = select.selectedIndex !== indice;
      select.selectedIndex = indice;
      pintarBoton();
      cerrar({ devolverFoco: true });
      // Igual que un <select> nativo: change solo si el valor cambió.
      if (cambio) {
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    // Escribir letras salta a la opción que empieza así (como en un menú nativo).
    function buscarPorTexto(caracter) {
      clearTimeout(relojBusqueda);
      busqueda += caracter.toLocaleLowerCase('es');
      relojBusqueda = setTimeout(() => {
        busqueda = '';
      }, 600);
      const todas = opciones();
      const normal = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
      const objetivo = normal(busqueda);
      const desde = busqueda.length === 1 ? activa + 1 : activa;
      for (let k = 0; k < todas.length; k += 1) {
        const i = (desde + k + todas.length) % todas.length;
        if (!todas[i].disabled && normal(todas[i].textContent).startsWith(objetivo)) return i;
      }
      return -1;
    }

    function alTeclear(evento) {
      const ultima = select.options.length - 1;
      const acciones = {
        ArrowDown: () => marcarActiva(mover(activa, 1)),
        ArrowUp: () => marcarActiva(mover(activa, -1)),
        Home: () => marcarActiva(mover(-1, 1)),
        End: () => marcarActiva(mover(ultima + 1, -1)),
        PageDown: () => marcarActiva(Math.min(ultima, activa + 8)),
        PageUp: () => marcarActiva(Math.max(0, activa - 8)),
        Enter: () => elegir(activa),
        ' ': () => (busqueda ? buscarPorTexto(' ') : elegir(activa)),
        Escape: () => cerrar({ devolverFoco: true }),
        Tab: () => cerrar(),
      };
      if (acciones[evento.key]) {
        if (evento.key !== 'Tab') evento.preventDefault();
        acciones[evento.key]();
        return;
      }
      if (evento.key.length === 1 && !evento.ctrlKey && !evento.metaKey && !evento.altKey) {
        const i = buscarPorTexto(evento.key);
        if (i >= 0) marcarActiva(i);
      }
    }

    /* ---------- Eventos del botón y sincronía con el <select> ---------- */

    boton.addEventListener('click', () => (panel ? cerrar() : abrir()));
    boton.addEventListener('keydown', (evento) => {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(evento.key)) {
        evento.preventDefault();
        abrir();
      }
    });

    // app.js enfoca el <select> al marcar un error: el foco pasa al botón visible.
    select.addEventListener('focus', () => boton.focus());
    // Un cambio hecho por código (o por el navegador al autocompletar) también se refleja.
    select.addEventListener('change', pintarBoton);

    // select.value = '3' desde app.js: se intercepta para repintar el botón sin avisar desde cada pantalla.
    Object.defineProperty(select, 'value', {
      configurable: true,
      get() {
        return valorNativo.get.call(this);
      },
      set(v) {
        valorNativo.set.call(this, v);
        pintarBoton();
      },
    });
    // Opciones nuevas, errores (aria-invalid) o deshabilitado: el botón se repinta.
    new MutationObserver(pintarBoton).observe(select, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['disabled', 'aria-invalid', 'data-descripcion', 'selected'],
    });
    // form.reset() cambia la selección sin pasar por value: se repinta al terminar.
    select.form?.addEventListener('reset', () => setTimeout(pintarBoton));

    pintarBoton();
    const instancia = { cerrar, abrir, refrescar: pintarBoton, boton };
    instancias.set(select, instancia);
    return instancia;
  }

  function iniciar(raiz = document) {
    raiz.querySelectorAll('select').forEach(mejorar);
  }

  const cerrarTodos = () => abierto?.cerrar();
  window.addEventListener('hashchange', cerrarTodos);

  window.Desplegable = { iniciar, mejorar, cerrarTodos, crearMarca, inicialesDe };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => iniciar());
  else iniciar();
})();
