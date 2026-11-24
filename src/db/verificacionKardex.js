// Regla del kardex (RF-04, RNF-03), comprobada sobre la BD completa:
//   - cada línea: saldo_resultante = saldo anterior + sentido × cantidad, nunca negativo;
//   - por insumo: stock_actual = suma algebraica de sus movimientos = saldo de la última línea.
//   - trazabilidad: cada merma y cada consumo de producción tiene su movimiento, y viceversa.
// La usan las pruebas (después de cada operación que pueda tocar stock) y
// scripts/migrate-sqlite-to-pg.js (para verificar los datos migrados antes del COMMIT).
const { todas } = require('./connection');

const TOLERANCIA = 1e-4;

async function erroresDeKardex() {
  const errores = [];
  const productos = await todas('SELECT id, nombre, stock_actual FROM productos ORDER BY id');
  const movimientos = await todas(
    'SELECT id, producto_id, sentido, cantidad, saldo_resultante FROM movimientos_inventario ORDER BY producto_id, id'
  );
  const movimientosDe = Map.groupBy(movimientos, (m) => m.producto_id);

  for (const producto of productos) {
    let saldo = 0;
    for (const m of movimientosDe.get(producto.id) ?? []) {
      saldo += m.sentido * m.cantidad;
      if (Math.abs(saldo - m.saldo_resultante) > TOLERANCIA) {
        errores.push(`${producto.nombre}: movimiento ${m.id} dice saldo ${m.saldo_resultante}, la suma da ${saldo}`);
      }
      if (m.saldo_resultante < 0) errores.push(`${producto.nombre}: movimiento ${m.id} con saldo negativo`);
    }
    if (Math.abs(saldo - producto.stock_actual) > TOLERANCIA) {
      errores.push(`${producto.nombre}: stock_actual ${producto.stock_actual} ≠ suma de movimientos ${saldo}`);
    }
  }
  return [...errores, ...(await erroresDeTrazabilidad())];
}

// Regla completa: toda operación de stock de otro módulo deja su movimiento, y todo movimiento
// que dice venir de una merma o producción apunta a una que existe (misma cantidad e insumo).
async function erroresDeTrazabilidad() {
  const errores = [];

  // Cada merma: exactamente un movimiento MERMA, del mismo insumo y cantidad (RF-09).
  const mermas = await todas(
    `SELECT m.id, m.producto_id, m.cantidad,
            COUNT(k.id) AS movimientos,
            COUNT(*) FILTER (WHERE k.producto_id = m.producto_id AND ABS(k.cantidad - m.cantidad) <= ${TOLERANCIA} AND k.tipo = 'MERMA') AS iguales
     FROM mermas m
     LEFT JOIN movimientos_inventario k ON k.referencia_tipo = 'MERMA' AND k.referencia_id = m.id
     GROUP BY m.id`
  );
  mermas.forEach((m) => {
    if (m.movimientos !== 1 || m.iguales !== 1) {
      errores.push(`merma ${m.id}: tiene ${m.movimientos} movimientos de kardex coincidentes (${m.iguales}), se esperaba 1`);
    }
  });

  // Cada ingrediente producido con consumo real > 0: un movimiento PRODUCCION por esa cantidad (RF-07, RF-08).
  const detalles = await todas(
    `SELECT d.produccion_id, d.producto_id, d.cantidad_real,
            (SELECT COUNT(*) FROM movimientos_inventario k
             WHERE k.referencia_tipo = 'PRODUCCION' AND k.referencia_id = d.produccion_id AND k.tipo = 'PRODUCCION'
               AND k.producto_id = d.producto_id AND ABS(k.cantidad - d.cantidad_real) <= ${TOLERANCIA}) AS movimientos
     FROM produccion_detalle d`
  );
  detalles.forEach((d) => {
    const esperados = d.cantidad_real > 0 ? 1 : 0;
    if (d.movimientos !== esperados) {
      errores.push(`producción ${d.produccion_id}, insumo ${d.producto_id}: ${d.movimientos} movimientos, se esperaban ${esperados}`);
    }
  });

  // Ningún movimiento huérfano: su referencia existe.
  const huerfanos = await todas(
    `SELECT k.id, k.referencia_tipo FROM movimientos_inventario k
     WHERE (k.referencia_tipo = 'MERMA' AND NOT EXISTS (SELECT 1 FROM mermas m WHERE m.id = k.referencia_id))
        OR (k.referencia_tipo = 'PRODUCCION' AND NOT EXISTS (SELECT 1 FROM producciones p WHERE p.id = k.referencia_id))
        OR (k.tipo IN ('MERMA', 'PRODUCCION') AND (k.referencia_tipo IS DISTINCT FROM k.tipo OR k.referencia_id IS NULL))`
  );
  huerfanos.forEach((k) => errores.push(`movimiento ${k.id}: referencia ${k.referencia_tipo} inexistente o incompleta`));

  return errores;
}

module.exports = { erroresDeKardex };
