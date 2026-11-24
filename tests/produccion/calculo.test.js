// Pruebas unitarias del cálculo (Reglas de cálculo §2–§5): sin BD ni servidor.
const { calcularConsumo, faltantes } = require('../../src/utils/calculoProduccion');
const { rangoUtcDelDia, esDiaValido, diaLocal } = require('../../src/utils/fechas');

const ARROZ_CON_POLLO = [
  { producto_id: 1, insumo: 'Pollo', unidad: 'Libra', cantidad_por_porcion: 0.5 },
  { producto_id: 2, insumo: 'Arroz', unidad: 'Libra', cantidad_por_porcion: 0.25 },
  { producto_id: 3, insumo: 'Tomate', unidad: 'Libra', cantidad_por_porcion: 0.1 },
  { producto_id: 4, insumo: 'Aceite', unidad: 'Litro', cantidad_por_porcion: 0.02 },
  { producto_id: 5, insumo: 'Sal', unidad: 'Libra', cantidad_por_porcion: 0.01 },
];
const STOCK_SEED = new Map([[1, 50], [2, 100], [3, 40], [4, 20], [5, 10]]);

const teoricas = (consumo) => consumo.map((c) => [c.insumo, c.cantidad_teorica]);

describe('consumo teórico = cantidad por porción × porciones', () => {
  test('TC-15: 20 porciones de Arroz con pollo', () => {
    expect(teoricas(calcularConsumo(ARROZ_CON_POLLO, 20))).toEqual([
      ['Pollo', 10],
      ['Arroz', 5],
      ['Tomate', 2],
      ['Aceite', 0.4],
      ['Sal', 0.2],
    ]);
  });

  test('sin consumo real, el real es el teórico y no hay diferencia', () => {
    calcularConsumo(ARROZ_CON_POLLO, 20).forEach((c) => {
      expect(c.cantidad_real).toBe(c.cantidad_teorica);
      expect(c.diferencia).toBe(0);
      expect(c.desviacion_pct).toBe(0);
    });
  });

  test('Ensalada, 10 porciones: Tomate 1.5 y Sal 0.5', () => {
    const ensalada = [
      { producto_id: 3, insumo: 'Tomate', unidad: 'Libra', cantidad_por_porcion: 0.15 },
      { producto_id: 5, insumo: 'Sal', unidad: 'Libra', cantidad_por_porcion: 0.05 },
    ];
    expect(teoricas(calcularConsumo(ensalada, 10))).toEqual([['Tomate', 1.5], ['Sal', 0.5]]);
  });

  test.each([
    [0.1, 3, 0.3],
    [0.02, 7, 0.14],
    [0.07, 100, 7],
    [0.0001, 1, 0.0001],
    [0.33333, 3, 1],
  ])('redondea a 4 decimales: %d × %d = %d (sin error de punto flotante)', (porPorcion, porciones, esperado) => {
    const [linea] = calcularConsumo([{ producto_id: 1, insumo: 'X', unidad: 'Libra', cantidad_por_porcion: porPorcion }], porciones);
    expect(linea.cantidad_teorica).toBe(esperado);
  });
});

describe('TC-16: consumo real contra teórico', () => {
  test.each([
    [22, 12, 120],
    [11, 1, 10],
    [9, -1, -10],
    [0, -10, -100],
  ])('Pollo real %d lb contra 10 teóricas → diferencia %d, desviación %d %%', (real, diferencia, desviacion) => {
    const [pollo, ...resto] = calcularConsumo(ARROZ_CON_POLLO, 20, new Map([[1, real]]));
    expect(pollo).toMatchObject({ cantidad_teorica: 10, cantidad_real: real, diferencia, desviacion_pct: desviacion });
    resto.forEach((c) => expect(c.diferencia).toBe(0));
  });

  test('la desviación se redondea a 2 decimales', () => {
    const [, arroz] = calcularConsumo(ARROZ_CON_POLLO, 3, new Map([[2, 1]]));
    // teórica 0.75, real 1 → +33.333…%
    expect(arroz.desviacion_pct).toBe(33.33);
  });
});

describe('TC-17: insumos insuficientes', () => {
  test('101 porciones: el limitante es el Pollo (50.5 > 50)', () => {
    expect(faltantes(calcularConsumo(ARROZ_CON_POLLO, 101), STOCK_SEED)).toEqual([
      { producto_id: 1, insumo: 'Pollo', unidad: 'Libra', requerido: 50.5, disponible: 50 },
    ]);
  });

  test('100 porciones alcanzan justo: nada falta', () => {
    expect(faltantes(calcularConsumo(ARROZ_CON_POLLO, 100), STOCK_SEED)).toEqual([]);
  });

  test('lista todos los insumos que no alcanzan, no solo el primero', () => {
    expect(faltantes(calcularConsumo(ARROZ_CON_POLLO, 1001), STOCK_SEED).map((f) => f.insumo)).toEqual([
      'Pollo',
      'Arroz',
      'Tomate',
      'Aceite',
      'Sal',
    ]);
  });

  test('compara contra el consumo real, no el teórico', () => {
    const consumo = calcularConsumo(ARROZ_CON_POLLO, 20, new Map([[1, 51]]));
    expect(faltantes(consumo, STOCK_SEED)).toEqual([
      { producto_id: 1, insumo: 'Pollo', unidad: 'Libra', requerido: 51, disponible: 50 },
    ]);
  });
});

describe('día local de la cafetería (TC-18)', () => {
  test('el día de Santa Tecla (UTC−6) va de 06:00 a 06:00 UTC', () => {
    expect(rangoUtcDelDia('2026-11-02')).toEqual({ inicio: '2026-11-02 06:00:00+00', fin: '2026-11-03 06:00:00+00' });
  });

  test('cruza fin de mes y de año', () => {
    expect(rangoUtcDelDia('2026-12-31')).toEqual({ inicio: '2026-12-31 06:00:00+00', fin: '2027-01-01 06:00:00+00' });
  });

  test('una producción a las 7 p. m. locales (01:00 UTC del día siguiente) es del día local', () => {
    expect(diaLocal(new Date('2026-11-03T01:00:00Z'))).toBe('2026-11-02');
  });

  test.each([
    ['2026-11-02', true],
    ['2028-02-29', true],
    ['2026-02-29', false],
    ['2026-13-01', false],
    ['2026-11-2', false],
    ['hoy', false],
  ])('esDiaValido(%s) = %s', (texto, esperado) => {
    expect(esDiaValido(texto)).toBe(esperado);
  });
});
