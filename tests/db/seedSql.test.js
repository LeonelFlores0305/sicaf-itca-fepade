// 06_seed_data/seed-data.sql (plan, §6.3) debe dejar la base igual que «npm run db:seed».
const fs = require('fs');
const path = require('path');
const { configurarEntornoPrueba, vaciarTablas, limpiarEntornoPrueba } = require('../helpers/bdPrueba');
const { esperarKardexConsistente } = require('../helpers/kardex');

configurarEntornoPrueba();

const bcrypt = require('bcryptjs');
const conexion = require('../../src/db/connection');
const { ejecutarMigraciones } = require('../../src/db/migrate');
const { ejecutarSeed, USUARIOS_SEED, PRODUCTOS_SEED, PROVEEDORES_SEED } = require('../../src/db/seed');

const ARCHIVO = path.resolve(__dirname, '../../06_seed_data/seed-data.sql');
const sql = () => fs.readFileSync(ARCHIVO, 'utf8');

// Foto de los datos sin ids ni fechas: lo que debe coincidir entre el SQL y el script.
async function foto() {
  return {
    usuarios: await conexion.todas('SELECT username, rol, activo FROM usuarios ORDER BY username'),
    productos: await conexion.todas(
      'SELECT nombre, unidad, familia, stock_inicial, stock_actual, stock_minimo FROM productos ORDER BY nombre'
    ),
    movimientos: await conexion.todas(
      `SELECT p.nombre, m.tipo, m.sentido, m.cantidad, m.saldo_resultante, m.referencia_tipo, m.observacion
       FROM movimientos_inventario m JOIN productos p ON p.id = m.producto_id ORDER BY p.nombre`
    ),
    recetas: await conexion.todas(
      `SELECT r.nombre AS receta, p.nombre AS insumo, ri.cantidad_por_porcion
       FROM receta_ingredientes ri JOIN recetas r ON r.id = ri.receta_id JOIN productos p ON p.id = ri.producto_id
       ORDER BY r.nombre, p.nombre`
    ),
    proveedores: await conexion.todas('SELECT nombre FROM proveedores ORDER BY nombre'),
  };
}

describe('06_seed_data/seed-data.sql', () => {
  beforeAll(() => ejecutarMigraciones());
  beforeEach(() => vaciarTablas());
  afterAll(() => limpiarEntornoPrueba());

  test('deja los mismos datos que npm run db:seed', async () => {
    await ejecutarSeed();
    const desdeScript = await foto();

    await vaciarTablas();
    await conexion.consulta(sql());

    expect(await foto()).toEqual(desdeScript);
    expect(desdeScript.productos).toHaveLength(PRODUCTOS_SEED.length);
    expect(desdeScript.proveedores).toHaveLength(PROVEEDORES_SEED.length);
    await esperarKardexConsistente();
  });

  test('las contraseñas quedan en hash bcrypt y son las del plan', async () => {
    await conexion.consulta(sql());
    for (const { username, password } of USUARIOS_SEED) {
      const { password_hash: hash } = await conexion.una('SELECT password_hash FROM usuarios WHERE username = $1', [username]);
      expect(hash).toMatch(/^\$2[aby]\$\d{2}\$/);
      expect(hash).not.toContain(password);
      expect(await bcrypt.compare(password, hash)).toBe(true);
    }
  });

  test('se puede ejecutar dos veces sin duplicar nada', async () => {
    await conexion.consulta(sql());
    const primera = await foto();
    await conexion.consulta(sql());
    expect(await foto()).toEqual(primera);
  });

  test('Arroz con pollo queda comentada (la crea TC-14) y descomentada cumple la regla del plan', async () => {
    const texto = sql();
    expect(texto).toMatch(/^-- .*'Arroz con pollo'/m);

    const descomentada = texto.replace(/^-- (?=WITH nueva AS|  INSERT INTO recetas|\)|INSERT INTO receta_ingredientes|SELECT nueva|FROM nueva|CROSS JOIN|  \('|\) AS i|JOIN productos)/gm, '');
    await conexion.consulta(descomentada);

    const ingredientes = await conexion.todas(
      `SELECT p.nombre, ri.cantidad_por_porcion * 20 AS para_20
       FROM receta_ingredientes ri JOIN recetas r ON r.id = ri.receta_id JOIN productos p ON p.id = ri.producto_id
       WHERE r.nombre = 'Arroz con pollo' ORDER BY p.nombre`
    );
    // Plan, §6.3: 20 porciones descuentan 10 lb de pollo, 5 de arroz, 2 de tomate, 0.4 L de aceite y 0.2 lb de sal.
    expect(ingredientes.map((i) => [i.nombre, Math.round(i.para_20 * 100) / 100])).toEqual([
      ['Aceite', 0.4],
      ['Arroz', 5],
      ['Pollo', 10],
      ['Sal', 0.2],
      ['Tomate', 2],
    ]);
  });
});
