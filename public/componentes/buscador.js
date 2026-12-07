// Buscador escrito sobre una tabla ya cargada: filtra sus filas mientras se escribe.
// Se monta solo sobre <input type="search" data-buscar-en="id-del-tbody-o-contenedor">:
// - sin distinguir mayúsculas ni tildes («cafe» encuentra «Café»);
// - varias palabras: la fila debe contener todas («arroz granos»);
// - Escape borra la búsqueda;
// - cuando la pantalla vuelve a dibujar la tabla, la búsqueda se aplica otra vez sola.
// El campo se oculta mientras la tabla no tenga filas, y muestra «N de M» o «Sin resultados».
(() => {
  const instancias = new Map();

  const normalizar = (texto) =>
    texto
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

  function montar(entrada) {
    const objetivo = document.getElementById(entrada.dataset.buscarEn);
    if (!objetivo || instancias.has(entrada)) return;
    const envoltura = entrada.closest('.buscador') ?? entrada.parentElement;
    const estado = envoltura.querySelector('.buscador-estado');
    // Un tbody se filtra a sí mismo; un contenedor (varias tablas) filtra el cuerpo de cada una.
    const filas = () => (objetivo.tagName === 'TBODY' ? [...objetivo.rows] : [...objetivo.querySelectorAll('tbody tr')]);

    function aplicar() {
      const palabras = normalizar(entrada.value).split(' ').filter(Boolean);
      const todas = filas();
      let visibles = 0;
      for (const fila of todas) {
        const coincide = palabras.every((p) => normalizar(fila.textContent).includes(p));
        fila.hidden = !coincide;
        if (coincide) visibles += 1;
      }
      envoltura.hidden = todas.length === 0 && !palabras.length;
      envoltura.classList.toggle('sin-resultados', palabras.length > 0 && visibles === 0);
      if (estado) {
        estado.textContent = !palabras.length
          ? ''
          : visibles === 0
            ? `Sin resultados para «${entrada.value.trim()}»`
            : `${visibles} de ${todas.length}`;
      }
    }

    entrada.addEventListener('input', aplicar);
    entrada.addEventListener('keydown', (evento) => {
      if (evento.key === 'Escape' && entrada.value) {
        evento.stopPropagation();
        entrada.value = '';
        aplicar();
      }
    });
    // La pantalla reemplaza las filas al recargar: se vuelve a filtrar sin tocar su código.
    new MutationObserver(aplicar).observe(objetivo, { childList: true, subtree: objetivo.tagName !== 'TBODY' });
    instancias.set(entrada, aplicar);
    aplicar();
  }

  function iniciar(raiz = document) {
    raiz.querySelectorAll('input[data-buscar-en]').forEach(montar);
  }

  // Al cerrar sesión: búsquedas vacías, para que la siguiente persona vea todo.
  function limpiarTodos() {
    instancias.forEach((aplicar, entrada) => {
      entrada.value = '';
      aplicar();
    });
  }

  window.Buscador = { iniciar, limpiarTodos, normalizar };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => iniciar());
  else iniciar();
})();
