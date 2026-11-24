// Iconos de categoría de los insumos: un trazo fino (line-art) dentro de un cuadro redondeado.
//
// La familia de un insumo es texto libre ("Lácteos", "Carnes", "Abarrotes"...). Aquí se lleva a una de
// ocho categorías por palabras clave; si la familia no dice nada reconocible, se prueba con el nombre
// del insumo. El color no vive aquí: cada categoría tiene su token --cat-<id> en estilos.css (uno por
// tema), el trazo usa currentColor y el fondo del cuadro es ese mismo color muy diluido.
(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // Orden importa: "salchicha" debe caer en carnes antes de que "sal" la lleve a condimentos.
  const CATEGORIAS = [
    { id: 'lacteos', nombre: 'Lácteos y huevos', claves: /\b(lact|leche|queso|crema|yogur|mantequilla|margarina|huevo|requeson|cuajada)/ },
    { id: 'carnes', nombre: 'Carnes y proteínas', claves: /\b(carne|pollo|res\b|cerdo|pescado|marisc|embutid|jamon|salchich|chorizo|tocino|protein|camaron|atun|pavo)/ },
    { id: 'verduras', nombre: 'Frutas y verduras', claves: /\b(verdura|fruta|hortaliza|vegetal|tomate|cebolla|papa|lechuga|chile|zanahoria|aguacate|platano|guineo|limon|naranja|manzana|repollo|pepino|ajo\b|cilantro|brocoli|elote)/ },
    { id: 'granos', nombre: 'Granos y secos', claves: /\b(grano|cereal|arroz|frijol|maiz|harina|pasta|espagueti|fideo|pan\b|panader|trigo|avena|legumbre|tortilla|lenteja|semilla)/ },
    { id: 'bebidas', nombre: 'Bebidas', claves: /\b(bebida|jugo|refresco|gaseosa|soda|cafe|te\b|agua|horchata|cacao|chocolate)/ },
    { id: 'condimentos', nombre: 'Condimentos y salsas', claves: /\b(condiment|especia|salsa|sal\b|sazon|pimienta|aderezo|vinagre|consome|mostaza|ketchup|mayonesa|oregano|comino|azucar|endulzante)/ },
    { id: 'despensa', nombre: 'Despensa', claves: /\b(abarrote|despensa|aceite|enlatad|conserva|lata|empacad)/ },
  ];
  const OTROS = { id: 'otros', nombre: 'Otros insumos' };

  // Trazos sobre una cuadrícula de 24 × 24; sin rellenos.
  const TRAZOS = {
    // Envase de leche con su pliegue.
    lacteos: ['M8 3h8v3l2 3v11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V9l2-3z', 'M6 9h12', 'M8 6h8', 'M10 13.5h4'],
    // Muslo de pollo.
    carnes: [
      'M9.9 12.4A6 4.5-45 1 1 11.6 14.1',
      'M9.9 12.4 7 15.3',
      'M11.6 14.1 8.7 17',
      'M7 15.3a1.6 1.6 0 1 0-2 2 1.6 1.6 0 1 0 3.7 1.7 1.6 1.6 0 0 0 0-2',
    ],
    // Manzana con su hoja.
    verduras: ['M12 7.5c-1.6-1.3-6.3-1.4-6.8 3.4-.4 4 1.9 8.4 4.3 9.2 1 .3 1.6-.4 2.5-.4s1.5.7 2.5.4c2.4-.8 4.7-5.2 4.3-9.2-.5-4.8-5.2-4.7-6.8-3.4z', 'M12 7.5c0-2 .8-3.4 2.6-4.2', 'M12 6c-1.6-.2-2.8-1.2-3-2.8 1.6.1 2.8 1.1 3 2.8z'],
    // Espiga de trigo.
    granos: [
      'M12 21V9',
      'M12 13c-2.4 0-4-1.6-4-4 2.4 0 4 1.6 4 4z',
      'M12 13c2.4 0 4-1.6 4-4-2.4 0-4 1.6-4 4z',
      'M12 18c-2.4 0-4-1.6-4-4 2.4 0 4 1.6 4 4z',
      'M12 18c2.4 0 4-1.6 4-4-2.4 0-4 1.6-4 4z',
      'M12 8.5c-1.1-1.2-1.1-3.4 0-5 1.1 1.6 1.1 3.8 0 5z',
    ],
    // Vaso con pajilla.
    bebidas: ['M6 8h12l-1.4 11.6a1.6 1.6 0 0 1-1.6 1.4H9a1.6 1.6 0 0 1-1.6-1.4z', 'M12.5 8l1.8-5H17', 'M6.6 12.5h10.8'],
    // Salero.
    condimentos: ['M8 11a4 4 0 0 1 8 0v8a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2z', 'M9 7.6 9.6 3h4.8l.6 4.6', 'M11 14.5h.01', 'M13 16.5h.01', 'M11.5 18.5h.01'],
    // Frasco de conserva.
    despensa: ['M8.5 3h7v3h-7z', 'M7.5 6h9a1.5 1.5 0 0 1 1.5 1.5V19a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7.5A1.5 1.5 0 0 1 7.5 6z', 'M6 11h12', 'M6 16h12'],
    // Caja: lo que no tiene categoría.
    otros: ['M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z', 'M3.5 7.5 12 12l8.5-4.5', 'M12 12v9'],
  };

  // Minúsculas y sin tildes: "Lácteos" y "lacteos" son la misma familia.
  const normalizar = (texto) =>
    String(texto ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();

  function buscar(texto) {
    const t = normalizar(texto);
    return t.trim() ? CATEGORIAS.find((c) => c.claves.test(t)) : undefined;
  }

  /** Id de la categoría de un insumo: primero por su familia, luego por su nombre. */
  function de(familia, nombre = '') {
    return (buscar(familia) ?? buscar(nombre) ?? OTROS).id;
  }

  const nombreDe = (id) => (CATEGORIAS.find((c) => c.id === id) ?? OTROS).nombre;

  /** SVG de línea de la categoría, en currentColor. */
  function icono(id) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'icono-categoria');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    (TRAZOS[id] ?? TRAZOS.otros).forEach((d) => {
      const trazo = document.createElementNS(SVG_NS, 'path');
      trazo.setAttribute('d', d);
      svg.append(trazo);
    });
    return svg;
  }

  const existe = (id) => Object.hasOwn(TRAZOS, id);

  window.Categorias = { de, icono, nombreDe, existe, ids: [...CATEGORIAS.map((c) => c.id), OTROS.id] };
})();
