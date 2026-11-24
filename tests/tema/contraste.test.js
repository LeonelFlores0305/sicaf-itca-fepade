const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '../../public/estilos.css'), 'utf8');

function leerTokens(selector) {
  const inicio = css.indexOf(`${selector} {`);
  const bloque = css.slice(inicio, css.indexOf('\n}', inicio));
  return Object.fromEntries([...bloque.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
}

const claro = leerTokens(':root');
const TEMAS = { claro, oscuro: { ...claro, ...leerTokens(':root[data-tema="oscuro"]') } };

function luminancia(hex) {
  const canales = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = canales.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a, b) {
  const [mayor, menor] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (mayor + 0.05) / (menor + 0.05);
}

const AAA = 7;
const AA = 4.5;
const NO_TEXTO = 3; // WCAG 1.4.11: bordes de controles e indicador de foco.

const PARES = [
  ['--text', '--surface', AAA],
  ['--text', '--ground', AAA],
  ['--text', '--raised', AAA],
  ['--text', '--active', AAA],
  ['--text', '--accent-soft', AAA],
  ['--text', '--ring', AA],
  ['--muted', '--surface', AA],
  ['--muted', '--ground', AA],
  ['--muted', '--raised', AA],
  ['--muted', '--active', AA],
  ['--muted', '--accent-soft', AA],
  ['--muted', '--ring', AA],
  ['--accent-ink', '--surface', AA],
  ['--accent-ink', '--ground', AA],
  ['--accent-ink', '--accent-soft', AA],
  ['--accent-ink', '--active', AA],
  ['--on-primary', '--primary', AAA],
  ['--on-primary', '--primary-hover', AAA],
  ['--disabled-ink', '--active', AA],
  ['--pill-positive-ink', '--pill-positive-bg', AA],
  ['--pill-negative-ink', '--pill-negative-bg', AA],
  ['--pill-negative-ink', '--surface', AA],
  ['--pill-warning-ink', '--pill-warning-bg', AA],
  ['--pill-warning-ink', '--surface', AA],
  ['--pill-neutral-ink', '--pill-neutral-bg', AA],
  ['--text', '--tinte-administrador', AA],
  ['--text', '--tinte-bodeguero', AA],
  ['--text', '--tinte-cocinero', AA],
  ['--text', '--tinte-cajero', AA],
  ['--control', '--surface', NO_TEXTO],
  ['--focus', '--surface', NO_TEXTO],
  ['--focus', '--ground', NO_TEXTO],
  ['--focus', '--raised', NO_TEXTO],
  ['--accent', '--ground', 2],
  // Avisos flotantes, confirmaciones y calendario.
  ['--info-ink', '--info-bg', AA],
  ['--text', '--elevated', AAA],
  ['--muted', '--elevated', AA],
  ['--text', '--accent-soft', AAA],
  ['--on-primary', '--pill-negative-ink', AA],
  ['--on-primary', '--pill-warning-ink', AA],
  ['--muted', '--pill-warning-bg', AA],
  // Gráficos y medidores: marcas que no son texto (WCAG 1.4.11).
  ['--chart-1', '--surface', NO_TEXTO],
  ['--pill-negative-ink', '--chart-track', NO_TEXTO],
  ['--pill-warning-ink', '--chart-track', NO_TEXTO],
  ['--text', '--chart-track', NO_TEXTO],
  ['--pill-warning-ink', '--raised', AA],
  ['--chart-2', '--surface', NO_TEXTO],
  ['--chart-agotado', '--surface', NO_TEXTO],
  // Stock suficiente: la barra verde se distingue de su pista y del fondo.
  ['--stock-ok', '--chart-track', NO_TEXTO],
  ['--stock-ok', '--surface', NO_TEXTO],
  // Iconos de categoría: el trazo se lee sobre la superficie (su tinte es aún más claro/oscuro).
  ...['lacteos', 'carnes', 'verduras', 'granos', 'bebidas', 'condimentos', 'despensa', 'otros'].flatMap((c) => [
    [`--cat-${c}`, '--surface', NO_TEXTO],
    [`--cat-${c}`, '--elevated', NO_TEXTO],
    [`--cat-${c}`, '--raised', NO_TEXTO],
  ]),
];

describe.each(Object.keys(TEMAS))('contraste del tema %s', (nombre) => {
  const tema = TEMAS[nombre];

  test.each(PARES)('%s sobre %s alcanza %d:1', (frente, fondo, minimo) => {
    expect(tema[frente]).toBeDefined();
    expect(tema[fondo]).toBeDefined();
    expect(contraste(tema[frente], tema[fondo])).toBeGreaterThanOrEqual(minimo);
  });
});

test('los componentes no llevan colores fijos fuera de los tokens', () => {
  const sinTokens = css.slice(css.indexOf('/* ---------- Base ---------- */'));
  const colores = sinTokens.match(/#[0-9a-f]{3,8}\b/gi);
  expect(colores).toBeNull();
});
