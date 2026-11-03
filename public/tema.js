// Tema claro/oscuro. Se carga bloqueando en <head> para fijar el tema antes del primer pintado.
// Es un archivo aparte porque la política de seguridad no admite scripts en línea.
(function () {
  const CLAVE = 'sicaf-tema';
  const COLOR_BARRA = { claro: '#f0f1ed', oscuro: '#15120f' };
  const sistema = window.matchMedia('(prefers-color-scheme: dark)');
  const raiz = document.documentElement;

  // El almacenamiento puede estar bloqueado (modo privado): el tema sigue funcionando sin él.
  function leerPreferencia() {
    try {
      const guardado = localStorage.getItem(CLAVE);
      return guardado === 'claro' || guardado === 'oscuro' ? guardado : null;
    } catch {
      return null;
    }
  }

  function guardarPreferencia(tema) {
    try {
      localStorage.setItem(CLAVE, tema);
    } catch {
      // Sin almacenamiento la elección dura hasta recargar la página.
    }
  }

  const temaDelSistema = () => (sistema.matches ? 'oscuro' : 'claro');

  function actualizarBotones(tema) {
    const texto = tema === 'oscuro' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
    document.querySelectorAll('.boton-tema').forEach((boton) => {
      boton.setAttribute('aria-label', texto);
      boton.title = texto;
    });
  }

  function aplicar(tema) {
    raiz.dataset.tema = tema;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLOR_BARRA[tema]);
    actualizarBotones(tema);
  }

  aplicar(leerPreferencia() ?? temaDelSistema());

  // Mientras la persona no elija, el sistema manda; su elección explícita siempre gana.
  sistema.addEventListener('change', () => {
    if (!leerPreferencia()) aplicar(temaDelSistema());
  });

  // Mantiene alineadas las demás pestañas abiertas.
  window.addEventListener('storage', ({ key }) => {
    if (key === CLAVE) aplicar(leerPreferencia() ?? temaDelSistema());
  });

  document.addEventListener('DOMContentLoaded', () => {
    actualizarBotones(raiz.dataset.tema);
    document.querySelectorAll('.boton-tema').forEach((boton) => {
      boton.addEventListener('click', () => {
        const nuevo = raiz.dataset.tema === 'oscuro' ? 'claro' : 'oscuro';
        guardarPreferencia(nuevo);
        aplicar(nuevo);
      });
    });
  });
})();
