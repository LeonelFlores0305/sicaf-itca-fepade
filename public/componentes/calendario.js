// Calendario propio para todos los campos de fecha: atajos a la izquierda, mes a la derecha.
// Se monta sobre <div data-calendario="dia|rango" data-id="…" data-desde="…" data-hasta="…">:
// el valor vive en los <input type="hidden"> nombrados (AAAA-MM-DD), así los formularios
// existentes siguen leyendo form.elements.desde.value sin cambios.
// Todas las fechas del sistema consultan historiales: los días posteriores a hoy no se pueden elegir.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const LOCALE = 'es-SV';
  const fmtMes = new Intl.DateTimeFormat(LOCALE, { month: 'long' });
  const fmtMesCorto = new Intl.DateTimeFormat(LOCALE, { month: 'short' });
  const fmtLargo = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fmtDiaSemana = new Intl.DateTimeFormat(LOCALE, { weekday: 'short' });
  const INICIALES = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const instancias = new Map();
  let abierto = null;

  /* ---------- Fechas en texto AAAA-MM-DD, siempre en hora local ---------- */

  const dos = (n) => String(n).padStart(2, '0');
  const aIso = (f) => `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;
  // Mediodía: ningún cambio de horario mueve el día.
  const deIso = (t) => {
    const [a, m, d] = String(t).split('-').map(Number);
    return new Date(a, m - 1, d, 12);
  };
  const esIso = (t) => /^\d{4}-\d{2}-\d{2}$/.test(String(t ?? ''));
  const sumarDias = (iso, n) => {
    const f = deIso(iso);
    f.setDate(f.getDate() + n);
    return aIso(f);
  };
  const hoy = () => aIso(new Date());
  const mesCorto = (f) => fmtMesCorto.format(f).replace('.', '');
  const corto = (iso) => {
    const f = deIso(iso);
    return `${f.getDate()} ${mesCorto(f)}`;
  };
  const conAnio = (iso) => `${corto(iso)} ${deIso(iso).getFullYear()}`;
  // "21 nov", "21–22 de nov", "28 oct – 3 nov": como en la referencia.
  function textoRango(desde, hasta) {
    if (!hasta || desde === hasta) return corto(desde);
    const a = deIso(desde);
    const b = deIso(hasta);
    if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
      return `${a.getDate()}–${b.getDate()} de ${mesCorto(b)}`;
    }
    return `${corto(desde)} – ${corto(hasta)}`;
  }

  /* ---------- Atajos ---------- */

  // El fin de semana en curso, o el último que ya pasó; nunca días futuros.
  function finDeSemana() {
    const h = deIso(hoy());
    const dia = h.getDay();
    const atras = dia === 6 ? 0 : dia === 0 ? 1 : dia + 1;
    const sabado = sumarDias(hoy(), -atras);
    const domingo = sumarDias(sabado, 1);
    return {
      etiqueta: dia === 6 || dia === 0 ? 'Este fin de semana' : 'El fin de semana pasado',
      desde: sabado,
      hasta: domingo > hoy() ? hoy() : domingo,
    };
  }

  const ATAJOS = {
    dia: () => [
      { etiqueta: 'Hoy', desde: hoy() },
      { etiqueta: 'Ayer', desde: sumarDias(hoy(), -1) },
      { etiqueta: 'Hace una semana', desde: sumarDias(hoy(), -7) },
    ],
    rango: () => [
      { etiqueta: 'Hoy', desde: hoy(), hasta: hoy() },
      finDeSemana(),
      { etiqueta: 'Últimos 7 días', desde: sumarDias(hoy(), -6), hasta: hoy() },
      { etiqueta: 'Este mes', desde: `${hoy().slice(0, 8)}01`, hasta: hoy() },
    ],
  };

  /* ---------- Nodos ---------- */

  function nodo(etiqueta, clase, texto) {
    const n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  function icono(id, clase = 'icono') {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', clase);
    svg.setAttribute('aria-hidden', 'true');
    const uso = document.createElementNS(NS, 'use');
    uso.setAttribute('href', `#${id}`);
    svg.append(uso);
    return svg;
  }

  function boton(clase, etiqueta) {
    const b = nodo('button', clase);
    b.type = 'button';
    if (etiqueta) b.setAttribute('aria-label', etiqueta);
    return b;
  }

  // El código existente asigna entrada.value = '2026-11-01': la propiedad se intercepta para
  // que el texto del botón siga al valor sin tener que avisar desde cada pantalla.
  const valorNativo = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  function vigilarValor(entrada, alCambiar) {
    Object.defineProperty(entrada, 'value', {
      configurable: true,
      get() {
        return valorNativo.get.call(this);
      },
      set(v) {
        valorNativo.set.call(this, v);
        alCambiar();
      },
    });
  }

  /* ---------- Componente ---------- */

  function crear(raiz) {
    const modo = raiz.dataset.calendario === 'rango' ? 'rango' : 'dia';
    const entradaDesde = document.getElementById(raiz.dataset.desde);
    const entradaHasta = modo === 'rango' ? document.getElementById(raiz.dataset.hasta) : null;
    const max = () => raiz.dataset.max || hoy();

    // Estado del panel: mes a la vista, día con el foco y, en un rango, el inicio ya marcado.
    let vista = null;
    let foco = null;
    let inicioPendiente = null;

    /* Disparador: se ve como un campo y abre el panel. */
    const disparador = boton('calendario-disparador');
    disparador.id = raiz.dataset.id;
    disparador.setAttribute('aria-haspopup', 'dialog');
    disparador.setAttribute('aria-expanded', 'false');
    const textoDisparador = nodo('span', 'calendario-valor');
    disparador.append(icono('i-calendario', 'icono calendario-icono'), textoDisparador, icono('i-chevron-abajo', 'icono calendario-chevron'));
    if (raiz.dataset.describe) disparador.setAttribute('aria-describedby', raiz.dataset.describe);
    raiz.append(disparador);

    /* Panel flotante: vive en <body> para que ningún contenedor lo recorte. */
    const panel = nodo('div', `calendario-panel calendario-${modo}`);
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', modo === 'rango' ? 'Elegir período' : 'Elegir día');

    const atajos = nodo('div', 'cal-atajos');
    atajos.setAttribute('role', 'group');
    atajos.setAttribute('aria-label', 'Atajos');

    const mes = nodo('div', 'cal-mes');
    const cabecera = nodo('div', 'cal-cabecera');
    const anterior = boton('cal-nav', 'Mes anterior');
    anterior.append(icono('i-chevron-izq'));
    const siguiente = boton('cal-nav', 'Mes siguiente');
    siguiente.append(icono('i-chevron-der'));
    const tituloMes = nodo('p', 'cal-titulo');
    tituloMes.setAttribute('aria-live', 'polite');
    cabecera.append(anterior, tituloMes, siguiente);

    const tabla = nodo('table', 'cal-cuadricula');
    tabla.setAttribute('role', 'grid');
    const filaSemana = nodo('tr');
    INICIALES.forEach((inicial, i) => {
      const th = nodo('th', '', inicial);
      th.scope = 'col';
      th.abbr = NOMBRES_DIA[i];
      filaSemana.append(th);
    });
    const cuerpo = nodo('tbody');
    const encabezado = nodo('thead');
    encabezado.append(filaSemana);
    tabla.append(encabezado, cuerpo);

    const pie = nodo('p', 'cal-pie');
    pie.setAttribute('aria-live', 'polite');

    mes.append(cabecera, tabla, pie);
    panel.append(atajos, mes);
    document.body.append(panel);

    // Mientras el código asigna desde y luego hasta, hay un instante con solo una fecha: vale como un día.
    const valor = () => {
      const desde = entradaDesde.value;
      const hasta = entradaHasta?.value;
      return { desde, hasta: esIso(hasta) ? hasta : desde };
    };

    function pintarDisparador() {
      const { desde, hasta } = valor();
      if (!esIso(desde)) {
        textoDisparador.textContent = modo === 'rango' ? 'Elige un período' : 'Elige un día';
        textoDisparador.classList.add('vacio');
        return;
      }
      textoDisparador.classList.remove('vacio');
      if (modo === 'dia') {
        const f = deIso(desde);
        textoDisparador.textContent = `${fmtDiaSemana.format(f).replace('.', '')} ${conAnio(desde)}`;
        disparador.title = fmtLargo.format(f);
        return;
      }
      // El atajo que coincide se nombra delante: "Este mes · 1–21 de nov".
      const atajo = ATAJOS.rango().find((a) => a.desde === desde && a.hasta === hasta);
      const anio = deIso(hasta).getFullYear();
      const rango = deIso(desde).getFullYear() === anio ? `${textoRango(desde, hasta)} ${anio}` : `${conAnio(desde)} – ${conAnio(hasta)}`;
      textoDisparador.textContent = atajo ? `${atajo.etiqueta} · ${rango}` : rango;
      disparador.title = `Del ${fmtLargo.format(deIso(desde))} al ${fmtLargo.format(deIso(hasta))}`;
    }

    function pintarAtajos() {
      const { desde, hasta } = valor();
      atajos.replaceChildren(
        ...ATAJOS[modo]().map((a) => {
          const b = boton('cal-atajo');
          const activo = a.desde === desde && (modo === 'dia' || a.hasta === hasta);
          b.setAttribute('aria-pressed', String(activo));
          b.append(nodo('span', 'cal-atajo-titulo', a.etiqueta), nodo('span', 'cal-atajo-sub', textoRango(a.desde, a.hasta)));
          b.addEventListener('click', () => fijar(a.desde, a.hasta ?? a.desde, { cerrar: true }));
          return b;
        })
      );
    }

    // Clases de un día según la selección (o la vista previa del rango mientras se elige el final).
    function claseDia(iso, previo) {
      const { desde, hasta } = valor();
      const clases = ['cal-dia'];
      if (iso === hoy()) clases.push('es-hoy');
      if (iso > max()) clases.push('deshabilitado');
      let a = desde;
      let b = hasta;
      if (inicioPendiente) {
        a = inicioPendiente;
        b = previo ?? inicioPendiente;
        if (b < a) [a, b] = [b, a];
      }
      if (!esIso(a)) return clases.join(' ');
      if (iso === a || iso === b) clases.push('seleccionado');
      if (modo === 'rango' && a !== b) {
        if (iso > a && iso < b) clases.push('en-rango');
        if (iso === a) clases.push('inicio-rango');
        if (iso === b) clases.push('fin-rango');
      }
      return clases.join(' ');
    }

    function pintarMes() {
      const primero = deIso(`${vista}-01`);
      const anio = primero.getFullYear();
      const m = primero.getMonth();
      tituloMes.textContent = `${fmtMes.format(primero)} ${anio}`;
      const diasMes = new Date(anio, m + 1, 0).getDate();
      // El mes siguiente solo se ofrece si tiene algún día elegible.
      siguiente.disabled = sumarDias(`${vista}-${dos(diasMes)}`, 1) > max();

      const celdas = [];
      for (let i = 0; i < primero.getDay(); i += 1) celdas.push(null);
      for (let d = 1; d <= diasMes; d += 1) celdas.push(`${vista}-${dos(d)}`);
      while (celdas.length % 7) celdas.push(null);

      const filas = [];
      for (let i = 0; i < celdas.length; i += 7) {
        const tr = nodo('tr');
        celdas.slice(i, i + 7).forEach((iso) => {
          const td = nodo('td');
          if (iso) {
            const b = boton(claseDia(iso));
            b.textContent = String(Number(iso.slice(8)));
            b.dataset.dia = iso;
            b.tabIndex = iso === foco ? 0 : -1;
            const fuera = iso > max();
            b.setAttribute('aria-label', `${fmtLargo.format(deIso(iso))}${fuera ? ', no disponible' : ''}${iso === hoy() ? ', hoy' : ''}`);
            if (fuera) b.setAttribute('aria-disabled', 'true');
            b.setAttribute('aria-pressed', String(b.classList.contains('seleccionado')));
            td.append(b);
          }
          tr.append(td);
        });
        filas.push(tr);
      }
      cuerpo.replaceChildren(...filas);
      pie.textContent =
        modo === 'rango'
          ? inicioPendiente
            ? `Desde el ${corto(inicioPendiente)}. Elige el día final.`
            : 'Elige el primer día y luego el último.'
          : 'Los días después de hoy no tienen registros.';
    }

    // Vista previa del rango al pasar sobre los días: solo cambia clases, no rehace la tabla.
    function previsualizar(iso) {
      if (!inicioPendiente) return;
      cuerpo.querySelectorAll('.cal-dia').forEach((b) => {
        const conTab = b.tabIndex;
        b.className = claseDia(b.dataset.dia, iso);
        b.tabIndex = conTab;
      });
    }

    function enfocarDia(iso, { mover = true } = {}) {
      foco = iso > max() ? max() : iso;
      if (foco.slice(0, 7) !== vista) vista = foco.slice(0, 7);
      pintarMes();
      if (mover) cuerpo.querySelector(`[data-dia="${foco}"]`)?.focus();
    }

    function fijar(desde, hasta, { cerrar: cerrarAlFinal = false } = {}) {
      inicioPendiente = null;
      valorNativo.set.call(entradaDesde, desde);
      if (entradaHasta) valorNativo.set.call(entradaHasta, hasta);
      pintarDisparador();
      // Un solo evento por elección, como haría un campo nativo al confirmar la fecha.
      (entradaHasta ?? entradaDesde).dispatchEvent(new Event('change', { bubbles: true }));
      if (cerrarAlFinal) cerrar({ devolverFoco: true });
      else {
        pintarAtajos();
        pintarMes();
      }
    }

    function elegir(iso) {
      if (iso > max()) return;
      if (modo === 'dia') {
        fijar(iso, iso, { cerrar: true });
        return;
      }
      if (!inicioPendiente) {
        inicioPendiente = iso;
        foco = iso;
        pintarMes();
        cuerpo.querySelector(`[data-dia="${iso}"]`)?.focus();
        return;
      }
      const [a, b] = iso < inicioPendiente ? [iso, inicioPendiente] : [inicioPendiente, iso];
      fijar(a, b, { cerrar: true });
    }

    /* Posición: debajo del campo, o encima si no cabe; en el teléfono, hoja inferior por CSS. */
    function posicionar() {
      if (panel.hidden) return;
      const hoja = window.matchMedia('(max-width: 640px)').matches;
      panel.classList.toggle('como-hoja', hoja);
      if (hoja) {
        panel.style.removeProperty('left');
        panel.style.removeProperty('top');
        return;
      }
      const r = disparador.getBoundingClientRect();
      const ancho = panel.offsetWidth;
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
      if (abierto && abierto !== instancia) abierto.cerrar();
      abierto = instancia;
      window.Desplegable?.cerrarTodos();
      const { desde } = valor();
      foco = esIso(desde) ? desde : hoy();
      vista = foco.slice(0, 7);
      inicioPendiente = null;
      pintarAtajos();
      pintarMes();
      panel.hidden = false;
      disparador.setAttribute('aria-expanded', 'true');
      posicionar();
      cuerpo.querySelector(`[data-dia="${foco}"]`)?.focus();
      document.addEventListener('pointerdown', fuera, true);
      window.addEventListener('scroll', posicionar, { capture: true, passive: true });
      window.addEventListener('resize', posicionar, { passive: true });
    }

    function cerrar({ devolverFoco = false } = {}) {
      if (panel.hidden) return;
      panel.hidden = true;
      inicioPendiente = null;
      disparador.setAttribute('aria-expanded', 'false');
      if (abierto === instancia) abierto = null;
      document.removeEventListener('pointerdown', fuera, true);
      window.removeEventListener('scroll', posicionar, { capture: true });
      window.removeEventListener('resize', posicionar);
      if (devolverFoco) disparador.focus();
    }

    function fuera(evento) {
      if (!panel.contains(evento.target) && !disparador.contains(evento.target)) cerrar();
    }

    /* Eventos */
    disparador.addEventListener('click', () => (panel.hidden ? abrir() : cerrar()));
    disparador.addEventListener('keydown', (evento) => {
      if (evento.key === 'ArrowDown' && panel.hidden) {
        evento.preventDefault();
        abrir();
      }
    });
    anterior.addEventListener('click', () => {
      vista = sumarDias(`${vista}-01`, -1).slice(0, 7);
      pintarMes();
    });
    siguiente.addEventListener('click', () => {
      vista = sumarDias(`${vista}-28`, 7).slice(0, 7);
      pintarMes();
    });
    cuerpo.addEventListener('click', (evento) => {
      const dia = evento.target.closest('.cal-dia');
      if (dia) elegir(dia.dataset.dia);
    });
    cuerpo.addEventListener('pointerover', (evento) => {
      const dia = evento.target.closest('.cal-dia');
      if (dia) previsualizar(dia.dataset.dia);
    });
    // Teclado de cuadrícula: flechas, Inicio/Fin de semana, RePág/AvPág de mes (con Mayús, de año).
    cuerpo.addEventListener('keydown', (evento) => {
      const actual = evento.target.closest('.cal-dia')?.dataset.dia;
      if (!actual) return;
      const f = deIso(actual);
      const saltos = {
        ArrowLeft: () => sumarDias(actual, -1),
        ArrowRight: () => sumarDias(actual, 1),
        ArrowUp: () => sumarDias(actual, -7),
        ArrowDown: () => sumarDias(actual, 7),
        Home: () => sumarDias(actual, -f.getDay()),
        End: () => sumarDias(actual, 6 - f.getDay()),
        PageUp: () => aIso(new Date(f.getFullYear() - (evento.shiftKey ? 1 : 0), f.getMonth() - (evento.shiftKey ? 0 : 1), Math.min(f.getDate(), 28), 12)),
        PageDown: () => aIso(new Date(f.getFullYear() + (evento.shiftKey ? 1 : 0), f.getMonth() + (evento.shiftKey ? 0 : 1), Math.min(f.getDate(), 28), 12)),
      };
      if (saltos[evento.key]) {
        evento.preventDefault();
        const destino = saltos[evento.key]();
        enfocarDia(destino);
        previsualizar(foco);
      }
    });
    cuerpo.addEventListener('focusin', (evento) => {
      const dia = evento.target.closest('.cal-dia');
      if (dia) previsualizar(dia.dataset.dia);
    });
    panel.addEventListener('keydown', (evento) => {
      if (evento.key === 'Escape') {
        evento.preventDefault();
        // Con un inicio marcado, Escape primero lo descarta; la segunda vez cierra.
        if (inicioPendiente) {
          inicioPendiente = null;
          pintarMes();
          cuerpo.querySelector(`[data-dia="${foco}"]`)?.focus();
        } else cerrar({ devolverFoco: true });
      }
    });
    // Salir del panel con Tab lo cierra: no queda abierto detrás del contenido.
    panel.addEventListener('focusout', (evento) => {
      const destino = evento.relatedTarget;
      if (destino && !panel.contains(destino) && destino !== disparador) cerrar();
    });

    vigilarValor(entradaDesde, pintarDisparador);
    if (entradaHasta) vigilarValor(entradaHasta, pintarDisparador);
    pintarDisparador();

    const instancia = { cerrar, abrir, refrescar: pintarDisparador, disparador };
    instancias.set(raiz.dataset.id, instancia);
    return instancia;
  }

  function iniciar() {
    document.querySelectorAll('[data-calendario]').forEach((raiz) => {
      if (!instancias.has(raiz.dataset.id)) crear(raiz);
    });
  }

  // Al cerrar sesión o cambiar de pantalla no debe quedar un calendario flotando.
  const cerrarTodos = () => abierto?.cerrar();
  window.addEventListener('hashchange', cerrarTodos);

  window.Calendario = { iniciar, cerrarTodos, de: (id) => instancias.get(id), hoy, sumarDias };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
