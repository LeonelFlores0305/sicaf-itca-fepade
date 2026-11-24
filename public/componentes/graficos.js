// Gráficos pequeños, sin dependencias, con las reglas de pantallas de trabajo de
// .claude/skills/design-taste-frontend (references/app-screens.md §6):
// un color por gráfico, barras de esquina recta, 3–5 líneas guía, escalas redondas por encima del
// máximo, líneas rectas sin marcadores y la referencia (el stock mínimo) en guiones con su rótulo.
// Todo color sale de variables CSS y toda medida de propiedades personalizadas: la política de
// seguridad no admite el atributo style, pero sí style.setProperty().
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const LOCALE = 'es-SV';
  const fmtCantidad = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });
  const fmtPorcentaje = new Intl.NumberFormat(LOCALE, { style: 'percent', maximumFractionDigits: 0 });
  const fmtDia = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' });
  const fmtHora = new Intl.DateTimeFormat(LOCALE, { timeStyle: 'short' });
  const fmtFechaHora = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });

  const svg = (etiqueta, atributos = {}, padre) => {
    const n = document.createElementNS(NS, etiqueta);
    Object.entries(atributos).forEach(([k, v]) => v !== null && v !== undefined && n.setAttribute(k, v));
    padre?.append(n);
    return n;
  };
  const nodo = (etiqueta, clase, texto) => {
    const n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  };
  const porciento = (v) => `${Math.max(0, Math.min(100, v * 100)).toFixed(2)}%`;

  // Marcas redondas (pasos de 1, 2, 2.5 o 5 × 10^n) con la última por encima del máximo.
  // enteros: para conteos, el paso nunca baja de 1 (una marca "0,25 movimientos" no existe).
  function escala(maximo, cuantas = 4, { enteros = false } = {}) {
    if (!(maximo > 0)) maximo = 1;
    const bruto = maximo / cuantas;
    const magnitud = 10 ** Math.floor(Math.log10(bruto));
    let paso = [1, 2, 2.5, 5, 10].map((m) => m * magnitud).find((p) => p >= bruto);
    if (enteros) paso = paso < 1 ? 1 : paso === 2.5 ? 2 : Math.round(paso);
    let tope = Math.ceil(maximo / paso) * paso;
    if (tope <= maximo) tope += paso;
    const marcas = [];
    for (let v = 0; v <= tope + paso / 2; v += paso) marcas.push(Number(v.toFixed(10)));
    return marcas;
  }

  /* ---------- Nivel de stock: el mismo criterio en toda la app ---------- */

  // en_alerta (RF-05) es stock_actual <= stock_mínimo; aquí solo se le pone nombre a cada caso.
  function nivelStock({ stock_actual: actual, stock_minimo: minimo }) {
    if (actual <= 0) return 'agotado';
    if (actual < minimo) return 'bajo';
    if (actual === minimo) return 'limite';
    return 'ok';
  }
  const TEXTO_NIVEL = { agotado: 'Agotado', bajo: 'Bajo mínimo', limite: 'En el mínimo', ok: 'Suficiente' };

  /**
   * Medidor de cobertura: barra con una marca en el stock mínimo.
   * La pista mide el doble del mínimo (o el stock, si es mayor): el mínimo queda a la vista.
   */
  function medidor({ actual, minimo, unidad = '' }) {
    const nivel = nivelStock({ stock_actual: actual, stock_minimo: minimo });
    const tope = Math.max(actual, minimo * 2, 1e-9);
    const raiz = nodo('span', `medidor medidor-${nivel}`);
    raiz.setAttribute('role', 'img');
    const cobertura = minimo > 0 ? ` (${fmtPorcentaje.format(actual / minimo)} del mínimo)` : '';
    raiz.setAttribute('aria-label', `${fmtCantidad.format(actual)} ${unidad} de un mínimo de ${fmtCantidad.format(minimo)} ${unidad}${cobertura}`.replace(/\s+/g, ' '));
    const relleno = nodo('span', 'medidor-relleno');
    relleno.style.setProperty('--valor', porciento(actual / tope));
    raiz.append(relleno);
    if (minimo > 0) {
      const marca = nodo('span', 'medidor-marca');
      marca.style.setProperty('--valor', porciento(minimo / tope));
      raiz.append(marca);
    }
    return raiz;
  }

  /**
   * Lista ordenada donde cada fila es su barra (¿quién encabeza?). Un solo color.
   * filas: [{ etiqueta, valor, texto }] — texto es la cifra con su unidad ya formateada.
   */
  // filas[].nivel ('bajo' | 'limite' | …) colorea solo las filas en riesgo; maximo fija la escala
  // (una barra que lo supera se dibuja llena); ordenar: false respeta el orden recibido.
  function barras(contenedor, filas, { descripcion = '', maximo = null, ordenar = true } = {}) {
    const ordenadas = ordenar ? filas.toSorted((a, b) => b.valor - a.valor) : filas;
    const tope = maximo ?? Math.max(...ordenadas.map((f) => f.valor), 1e-9);
    const lista = nodo('ol', 'graf-barras');
    lista.setAttribute('aria-label', descripcion);
    ordenadas.forEach((f) => {
      const item = nodo('li', f.nivel ? `graf-barras-${f.nivel}` : '');
      const barra = nodo('span', 'graf-barra');
      barra.style.setProperty('--valor', porciento(f.valor / tope));
      const etiqueta = nodo('span', 'graf-barra-etiqueta');
      if (f.ficha) etiqueta.append(f.ficha);
      etiqueta.append(nodo('span', '', f.etiqueta));
      item.append(etiqueta, nodo('span', 'graf-barra-valor', f.texto), barra);
      lista.append(item);
    });
    contenedor.replaceChildren(lista);
  }

  /* ---------- Utilidades de los gráficos con ejes ---------- */

  // Redibuja al cambiar el ancho de verdad (girar la tableta, abrir el menú), no en cada píxel.
  function observarAncho(contenedor, dibujar) {
    contenedor._observador?.disconnect();
    dibujar();
    let ultimo = contenedor.clientWidth;
    contenedor._observador = new ResizeObserver(() => {
      if (Math.abs(contenedor.clientWidth - ultimo) < 24) return;
      ultimo = contenedor.clientWidth;
      dibujar();
    });
    contenedor._observador.observe(contenedor);
  }

  // Globo de lectura: texto plano en una caja, sin flecha, que no tapa el puntero.
  function globo(contenedor) {
    const g = nodo('div', 'graf-globo');
    g.hidden = true;
    contenedor.append(g);
    return {
      mostrar(texto, xRelativa) {
        g.textContent = texto;
        g.hidden = false;
        const anchoCont = contenedor.clientWidth;
        const x = Math.max(0, Math.min(xRelativa * anchoCont - g.offsetWidth / 2, anchoCont - g.offsetWidth));
        g.style.setProperty('--x', `${x}px`);
      },
      ocultar() {
        g.hidden = true;
      },
    };
  }

  // Etiquetas del eje x a paso constante que siempre incluyen la última (hoy): como mucho `cuantas`.
  function indicesEje(n, cuantas) {
    const paso = Math.max(1, Math.ceil(n / cuantas));
    return Array.from({ length: n }, (_, i) => i).filter((i) => (n - 1 - i) % paso === 0);
  }

  /**
   * Columnas por período (¿cuánto por día?). Esquinas rectas, un color, escala redonda sobre el máximo.
   * etiquetas: textos cortos del eje; detalle(i): texto del globo; formato: cifra del eje.
   */
  function columnas(contenedor, { etiquetas, valores, detalle, descripcion = '', enteros = true, formato = (v) => fmtCantidad.format(v) }) {
    observarAncho(contenedor, () => {
      const ancho = Math.max(260, Math.round(contenedor.clientWidth || 520));
      const alto = 176;
      const m = { arriba: 10, derecha: 4, abajo: 24, izquierda: 32 };
      contenedor.replaceChildren();
      const marcas = escala(Math.max(...valores, 0), 4, { enteros });
      const tope = marcas.at(-1);
      const util = ancho - m.izquierda - m.derecha;
      const hueco = util / valores.length;
      // Con muchos días (3 meses) la barra se adelgaza pero conserva un hueco visible entre vecinas.
      const grosor = Math.min(28, Math.max(hueco * 0.62, Math.min(3, hueco * 0.8)));
      const y = (v) => m.arriba + (1 - v / tope) * (alto - m.arriba - m.abajo);

      const raiz = svg('svg', { viewBox: `0 0 ${ancho} ${alto}`, width: '100%', height: alto, class: 'graf-ejes', role: 'img', 'aria-label': descripcion }, contenedor);
      marcas.forEach((v, i) => {
        svg('line', { x1: m.izquierda, x2: ancho - m.derecha, y1: y(v), y2: y(v), class: i === 0 ? 'graf-base' : 'graf-guia' }, raiz);
        svg('text', { x: m.izquierda - 8, y: y(v) + 4, class: 'graf-eje', 'text-anchor': 'end' }, raiz).textContent = formato(v);
      });
      const lectura = globo(contenedor);
      const barrasSvg = valores.map((v, i) => {
        const x = m.izquierda + hueco * i + (hueco - grosor) / 2;
        // Un cero no lleva marca: la base ya lo dice.
        return v > 0 ? svg('rect', { x, y: y(v), width: grosor, height: y(0) - y(v), class: 'graf-columna' }, raiz) : null;
      });
      indicesEje(valores.length, Math.max(2, Math.floor(util / 64))).forEach((i) => {
        const anchor = i === 0 ? 'start' : i === valores.length - 1 ? 'end' : 'middle';
        const x = anchor === 'start' ? m.izquierda : anchor === 'end' ? ancho - m.derecha : m.izquierda + hueco * (i + 0.5);
        svg('text', { x, y: alto - 6, class: 'graf-eje', 'text-anchor': anchor }, raiz).textContent = etiquetas[i];
      });
      // Zonas de lectura del ancho de cada día: no hace falta apuntar a una barra delgada.
      valores.forEach((_, i) => {
        const zona = svg('rect', { x: m.izquierda + hueco * i, y: 0, width: hueco, height: alto, class: 'graf-zona' }, raiz);
        zona.addEventListener('pointerenter', () => {
          barrasSvg.forEach((b, k) => b?.classList.toggle('activa', k === i));
          lectura.mostrar(detalle(i), (m.izquierda + hueco * (i + 0.5)) / ancho);
        });
      });
      raiz.addEventListener('pointerleave', () => {
        barrasSvg.forEach((b) => b?.classList.remove('activa'));
        lectura.ocultar();
      });
    });
  }

  /**
   * Entradas arriba y salidas abajo de una misma línea cero, en una sola escala (¿hacia dónde fluyó?).
   * El eje se rotula a cada lado con su nombre; la leyenda usa las mismas clases que las barras.
   */
  function divergente(contenedor, { etiquetas, arriba, abajo, nombreArriba, nombreAbajo, detalle, descripcion = '' }) {
    observarAncho(contenedor, () => {
      const ancho = Math.max(260, Math.round(contenedor.clientWidth || 520));
      const alto = 212;
      const m = { arriba: 18, derecha: 4, abajo: 40, izquierda: 32 };
      contenedor.replaceChildren();
      const marcas = escala(Math.max(...arriba, ...abajo, 0), 2, { enteros: true });
      const tope = marcas.at(-1);
      const util = ancho - m.izquierda - m.derecha;
      const hueco = util / etiquetas.length;
      const grosor = Math.min(24, Math.max(hueco * 0.56, Math.min(3, hueco * 0.8)));
      const alturaUtil = alto - m.arriba - m.abajo;
      const y = (v) => m.arriba + ((tope - v) / (2 * tope)) * alturaUtil;

      const raiz = svg('svg', { viewBox: `0 0 ${ancho} ${alto}`, width: '100%', height: alto, class: 'graf-ejes', role: 'img', 'aria-label': descripcion }, contenedor);
      marcas.forEach((v) => {
        [v, -v].forEach((s, k) => {
          if (k === 1 && v === 0) return;
          svg('line', { x1: m.izquierda, x2: ancho - m.derecha, y1: y(s), y2: y(s), class: s === 0 ? 'graf-base' : 'graf-guia' }, raiz);
          svg('text', { x: m.izquierda - 8, y: y(s) + 4, class: 'graf-eje', 'text-anchor': 'end' }, raiz).textContent = fmtCantidad.format(v);
        });
      });
      // Rótulos de cada lado del cero: qué significa arriba y qué abajo.
      svg('text', { x: m.izquierda, y: 11, class: 'graf-eje graf-eje-lado' }, raiz).textContent = `▲ ${nombreArriba}`;
      svg('text', { x: m.izquierda, y: alto - 4, class: 'graf-eje graf-eje-lado' }, raiz).textContent = `▼ ${nombreAbajo}`;

      const lectura = globo(contenedor);
      const grupos = etiquetas.map((_, i) => {
        const x = m.izquierda + hueco * i + (hueco - grosor) / 2;
        const g = svg('g', { class: 'graf-par' }, raiz);
        if (arriba[i] > 0) svg('rect', { x, y: y(arriba[i]), width: grosor, height: y(0) - y(arriba[i]), class: 'graf-columna' }, g);
        if (abajo[i] > 0) svg('rect', { x, y: y(0) + 1, width: grosor, height: y(-abajo[i]) - y(0) - 1, class: 'graf-columna-abajo' }, g);
        return g;
      });
      indicesEje(etiquetas.length, Math.max(2, Math.floor(util / 64))).forEach((i) => {
        const anchor = i === 0 ? 'start' : i === etiquetas.length - 1 ? 'end' : 'middle';
        const x = anchor === 'start' ? m.izquierda : anchor === 'end' ? ancho - m.derecha : m.izquierda + hueco * (i + 0.5);
        svg('text', { x, y: alto - m.abajo + 16, class: 'graf-eje', 'text-anchor': anchor }, raiz).textContent = etiquetas[i];
      });
      etiquetas.forEach((_, i) => {
        const zona = svg('rect', { x: m.izquierda + hueco * i, y: 0, width: hueco, height: alto, class: 'graf-zona' }, raiz);
        zona.addEventListener('pointerenter', () => {
          grupos.forEach((g, k) => g.classList.toggle('activa', k === i));
          lectura.mostrar(detalle(i), (m.izquierda + hueco * (i + 0.5)) / ancho);
        });
      });
      raiz.addEventListener('pointerleave', () => {
        grupos.forEach((g) => g.classList.remove('activa'));
        lectura.ocultar();
      });

      const leyenda = nodo('ul', 'graf-leyenda');
      leyenda.setAttribute('aria-hidden', 'true');
      [
        [nombreArriba, 'parte-acento'],
        [nombreAbajo, 'parte-salida'],
      ].forEach(([texto, clase]) => {
        const item = nodo('li');
        item.append(nodo('span', `graf-punto ${clase}`), nodo('span', '', texto));
        leyenda.append(item);
      });
      contenedor.append(leyenda);
    });
  }

  /**
   * Anillo delgado para 3–5 partes de un total (¿qué parte?). Sin rótulos sobre el anillo:
   * el total va al centro y la leyenda es una tabla con cifra y porcentaje de cada parte.
   * partes: [{ etiqueta, valor, color (valor CSS, p. ej. 'var(--chart-1)'), texto? }]
   */
  function anillo(contenedor, partes, { centro, subcentro = '', descripcion = '' }) {
    const total = partes.reduce((s, p) => s + p.valor, 0);
    const tamano = 148;
    const trazo = 12;
    const radio = (tamano - trazo) / 2;
    const circunferencia = 2 * Math.PI * radio;
    const visibles = partes.filter((p) => p.valor > 0);
    const separacion = visibles.length > 1 ? 3 : 0;

    const raiz = nodo('div', 'graf-anillo');
    const lienzo = nodo('div', 'graf-anillo-lienzo');
    const dibujo = svg('svg', { viewBox: `0 0 ${tamano} ${tamano}`, width: tamano, height: tamano, role: 'img' });
    dibujo.setAttribute(
      'aria-label',
      descripcion || partes.map((p) => `${p.etiqueta}: ${p.texto ?? fmtCantidad.format(p.valor)}${total ? ` (${fmtPorcentaje.format(p.valor / total)})` : ''}`).join(', ')
    );
    svg('circle', { cx: tamano / 2, cy: tamano / 2, r: radio, class: 'graf-anillo-pista', 'stroke-width': trazo }, dibujo);

    const filas = new Map();
    let desplazado = 0;
    visibles.forEach((p) => {
      const largo = (p.valor / total) * circunferencia;
      const segmento = svg(
        'circle',
        {
          cx: tamano / 2,
          cy: tamano / 2,
          r: radio,
          class: 'graf-segmento',
          'stroke-width': trazo,
          'stroke-dasharray': `${Math.max(0.5, largo - separacion)} ${circunferencia}`,
          'stroke-dashoffset': -desplazado,
          transform: `rotate(-90 ${tamano / 2} ${tamano / 2})`,
        },
        dibujo
      );
      segmento.style.setProperty('--color', p.color);
      segmento.addEventListener('pointerenter', () => filas.get(p)?.classList.add('activa'));
      segmento.addEventListener('pointerleave', () => filas.get(p)?.classList.remove('activa'));
      desplazado += largo;
    });

    const medio = nodo('div', 'graf-anillo-centro');
    medio.append(nodo('strong', '', centro ?? fmtCantidad.format(total)));
    if (subcentro) medio.append(nodo('span', '', subcentro));
    lienzo.append(dibujo, medio);

    const tabla = nodo('table', 'graf-anillo-leyenda');
    const cuerpo = nodo('tbody');
    partes.forEach((p) => {
      const tr = nodo('tr', p.valor === 0 ? 'sin-valor' : '');
      const punto = nodo('span', 'graf-punto');
      punto.style.setProperty('--color', p.color);
      const nombre = nodo('td', 'graf-anillo-nombre');
      nombre.append(punto, nodo('span', '', p.etiqueta));
      tr.append(nombre, nodo('td', 'num', p.texto ?? fmtCantidad.format(p.valor)), nodo('td', 'num graf-anillo-pct', total ? fmtPorcentaje.format(p.valor / total) : '—'));
      cuerpo.append(tr);
      filas.set(p, tr);
    });
    tabla.append(cuerpo);
    tabla.setAttribute('aria-hidden', 'true');
    raiz.append(lienzo, tabla);
    contenedor.replaceChildren(raiz);
  }

  /**
   * Partes de un total en una barra 100 % con costuras de 2 px, y su leyenda con las cifras.
   * partes: [{ etiqueta, valor, texto, clase }]. compacta: sin leyenda (para dentro de una fila).
   */
  function proporcion(partes, { compacta = false, descripcion = '' } = {}) {
    const total = partes.reduce((s, p) => s + p.valor, 0);
    const raiz = nodo('div', compacta ? 'graf-proporcion compacta' : 'graf-proporcion');
    const barra = nodo('span', 'graf-proporcion-barra');
    barra.setAttribute('role', 'img');
    barra.setAttribute(
      'aria-label',
      descripcion || partes.map((p) => `${p.etiqueta}: ${p.texto}${total ? ` (${fmtPorcentaje.format(p.valor / total)})` : ''}`).join(', ')
    );
    partes
      .filter((p) => p.valor > 0)
      .forEach((p) => {
        const tramo = nodo('span', `graf-tramo ${p.clase}`);
        tramo.style.setProperty('--valor', porciento(p.valor / total));
        barra.append(tramo);
      });
    raiz.append(barra);
    if (!compacta) {
      const leyenda = nodo('ul', 'graf-leyenda');
      leyenda.setAttribute('aria-hidden', 'true');
      partes.forEach((p) => {
        const item = nodo('li');
        item.append(nodo('span', `graf-punto ${p.clase}`), nodo('span', '', p.etiqueta), nodo('strong', '', p.texto));
        leyenda.append(item);
      });
      raiz.append(leyenda);
    }
    return raiz;
  }

  /**
   * Saldo de un insumo en el tiempo: línea escalonada (el saldo solo cambia con cada movimiento),
   * con el stock mínimo como referencia en guiones. puntos: [{ fecha: Date, valor }], en orden.
   */
  function saldo(contenedor, { puntos, minimo = 0, unidad = '', nombre = '' }) {
    const observador = contenedor._observador;
    observador?.disconnect();

    const dibujar = () => {
      const ancho = Math.max(280, Math.round(contenedor.clientWidth || 600));
      const alto = 184;
      const margen = { arriba: 12, derecha: 12, abajo: 26, izquierda: 44 };
      contenedor.replaceChildren();
      if (!puntos.length) return;

      // La línea sigue hasta ahora: el último saldo es el vigente.
      const ahora = new Date();
      const serie = [...puntos, { fecha: ahora, valor: puntos.at(-1).valor, vigente: true }];
      const t0 = serie[0].fecha.getTime();
      // Un minuto de margen solo evita dividir entre cero: el eje va del primer movimiento a ahora.
      const t1 = Math.max(ahora.getTime(), t0 + 60_000);
      // Menos de día y medio: horas; más: fechas. Así el eje nunca repite la misma etiqueta.
      const fmtEje = t1 - t0 < 36 * 3_600_000 ? fmtHora : fmtDia;
      const marcas = escala(Math.max(...serie.map((p) => p.valor), minimo) * 1.05);
      const tope = marcas.at(-1);
      const x = (f) => margen.izquierda + ((f.getTime() - t0) / (t1 - t0)) * (ancho - margen.izquierda - margen.derecha);
      const y = (v) => margen.arriba + (1 - v / tope) * (alto - margen.arriba - margen.abajo);

      const raiz = svg('svg', { viewBox: `0 0 ${ancho} ${alto}`, width: '100%', height: alto, class: 'graf-saldo', role: 'img' }, contenedor);
      const ultimo = puntos.at(-1).valor;
      raiz.setAttribute(
        'aria-label',
        `Saldo de ${nombre} en el tiempo: ${puntos.length} movimientos, saldo actual ${fmtCantidad.format(ultimo)} ${unidad}${minimo ? `, mínimo ${fmtCantidad.format(minimo)} ${unidad}` : ''}.`
      );

      // Líneas guía horizontales y su escala a la izquierda; la base es la única línea más fuerte.
      marcas.forEach((v, i) => {
        svg('line', { x1: margen.izquierda, x2: ancho - margen.derecha, y1: y(v), y2: y(v), class: i === 0 ? 'graf-base' : 'graf-guia' }, raiz);
        const t = svg('text', { x: margen.izquierda - 8, y: y(v) + 4, class: 'graf-eje', 'text-anchor': 'end' }, raiz);
        t.textContent = fmtCantidad.format(v);
      });

      // Eje x: hasta 5 marcas a paso constante, sin rotar; una etiqueta igual a la anterior se omite.
      const cuantas = Math.max(2, Math.min(5, Math.floor((ancho - margen.izquierda) / 110)));
      let anterior = '';
      for (let i = 0; i < cuantas; i += 1) {
        const f = new Date(t0 + ((t1 - t0) * i) / (cuantas - 1));
        const texto = i === cuantas - 1 ? 'Ahora' : fmtEje.format(f).replace('.', '');
        if (texto === anterior) continue;
        anterior = texto;
        const t = svg('text', { x: x(f), y: alto - 6, class: 'graf-eje', 'text-anchor': i === 0 ? 'start' : i === cuantas - 1 ? 'end' : 'middle' }, raiz);
        t.textContent = texto;
      }

      // Referencia: el stock mínimo, en guiones, con su rótulo al final.
      if (minimo > 0) {
        svg('line', { x1: margen.izquierda, x2: ancho - margen.derecha, y1: y(minimo), y2: y(minimo), class: 'graf-referencia' }, raiz);
        const r = svg('text', { x: ancho - margen.derecha, y: y(minimo) - 6, class: 'graf-referencia-texto', 'text-anchor': 'end' }, raiz);
        r.textContent = `Mínimo ${fmtCantidad.format(minimo)} ${unidad}`;
      }

      // Escalones: horizontal hasta el siguiente movimiento, luego vertical al nuevo saldo.
      let d = `M${x(serie[0].fecha).toFixed(1)},${y(serie[0].valor).toFixed(1)}`;
      for (let i = 1; i < serie.length; i += 1) {
        d += `H${x(serie[i].fecha).toFixed(1)}V${y(serie[i].valor).toFixed(1)}`;
      }
      svg('path', { d, class: ultimo <= minimo ? 'graf-linea en-alerta' : 'graf-linea' }, raiz);

      // Lectura al pasar el puntero: el movimiento más cercano, en texto plano.
      const guia = svg('line', { y1: margen.arriba, y2: alto - margen.abajo, class: 'graf-cursor', opacity: 0 }, raiz);
      const punto = svg('circle', { r: 4, class: 'graf-punto-cursor', opacity: 0 }, raiz);
      const globo = nodo('div', 'graf-globo');
      globo.hidden = true;
      contenedor.append(globo);
      const zona = svg('rect', { x: margen.izquierda, y: 0, width: ancho - margen.izquierda - margen.derecha, height: alto, class: 'graf-zona' }, raiz);
      zona.addEventListener('pointermove', (evento) => {
        const caja = raiz.getBoundingClientRect();
        const px = ((evento.clientX - caja.left) / caja.width) * ancho;
        // El último movimiento a la izquierda del puntero es el saldo vigente en ese momento.
        let elegido = serie[0];
        for (const p of serie) if (x(p.fecha) <= px) elegido = p;
        guia.setAttribute('x1', px);
        guia.setAttribute('x2', px);
        guia.setAttribute('opacity', 1);
        punto.setAttribute('cx', px);
        punto.setAttribute('cy', y(elegido.valor));
        punto.setAttribute('opacity', 1);
        globo.textContent = `${fmtCantidad.format(elegido.valor)} ${unidad} · ${elegido.vigente ? 'saldo actual' : fmtFechaHora.format(elegido.fecha)}`;
        globo.hidden = false;
        const izquierda = Math.min((px / ancho) * caja.width + 12, caja.width - globo.offsetWidth - 4);
        globo.style.setProperty('--x', `${Math.max(0, izquierda)}px`);
      });
      zona.addEventListener('pointerleave', () => {
        guia.setAttribute('opacity', 0);
        punto.setAttribute('opacity', 0);
        globo.hidden = true;
      });
    };

    dibujar();
    // Se vuelve a dibujar al cambiar el ancho (tableta girada, menú abierto), no en cada píxel.
    let ultimoAncho = contenedor.clientWidth;
    contenedor._observador = new ResizeObserver(() => {
      if (Math.abs(contenedor.clientWidth - ultimoAncho) < 24) return;
      ultimoAncho = contenedor.clientWidth;
      dibujar();
    });
    contenedor._observador.observe(contenedor);
  }

  window.Graficos = { medidor, barras, proporcion, saldo, columnas, divergente, anillo, nivelStock, TEXTO_NIVEL, escala };
})();
