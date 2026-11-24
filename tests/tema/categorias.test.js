// Clasificación de la familia (texto libre) de un insumo en su categoría de icono.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const codigo = fs.readFileSync(path.join(__dirname, '../../public/componentes/categorias.js'), 'utf8');
const contexto = { window: {} };
vm.runInNewContext(codigo, contexto);
const { de, ids, existe } = contexto.window.Categorias;

describe('Categorias.de', () => {
  test.each([
    ['Lácteos', 'lacteos'],
    ['LACTEOS', 'lacteos'],
    ['Carnes', 'carnes'],
    ['Embutidos', 'carnes'],
    ['Verduras', 'verduras'],
    ['Frutas y verduras', 'verduras'],
    ['Granos', 'granos'],
    ['Panadería', 'granos'],
    ['Bebidas', 'bebidas'],
    ['Condimentos', 'condimentos'],
    ['Abarrotes', 'despensa'],
  ])('la familia "%s" es %s', (familia, esperada) => {
    expect(de(familia)).toBe(esperada);
  });

  test('sin familia reconocible usa el nombre del insumo', () => {
    expect(de('', 'Queso fresco')).toBe('lacteos');
    expect(de(null, 'Pechuga de pollo')).toBe('carnes');
    expect(de('Varios', 'Café molido')).toBe('bebidas');
  });

  test('la familia manda sobre el nombre', () => {
    expect(de('Abarrotes', 'Sal')).toBe('despensa');
  });

  test('las palabras cortas no se cuelan dentro de otras', () => {
    // "te" en "tomate", "sal" en "salchicha", "res" en "fresa".
    expect(de('', 'Tomate')).toBe('verduras');
    expect(de('', 'Salchicha')).toBe('carnes');
    expect(de('', 'Fresas')).not.toBe('carnes');
  });

  test('lo desconocido cae en "otros" y toda categoría tiene icono', () => {
    expect(de('', '')).toBe('otros');
    expect(de('Desechables', 'Vasos')).toBe('otros');
    ids.forEach((id) => expect(existe(id)).toBe(true));
  });
});
