// Regla del kardex (RF-04, RNF-03), comprobada sobre la BD completa:
//   - cada línea: saldo_resultante = saldo anterior + sentido × cantidad, nunca negativo;
//   - por insumo: stock_actual = suma algebraica de sus movimientos = saldo de la última línea.
//   - trazabilidad: cada merma y cada consumo de producción tiene su movimiento, y viceversa.
// Las pruebas la llaman después de cada operación que pueda tocar stock.
const TOLERANCIA = 1e-4;

function erroresDeKardex(db) {
  const errores = [];
  const productos = db.prepare('SELECT id, nombre, stock_actual FROM productos').all();
  const movimientosDe = db.prepare(
    'SELECT id, sentido, cantidad, saldo_resultante FROM movimientos_inventario WHERE producto_id = ? ORDER BY id'
  );

  for (const producto of productos) {
    let saldo = 0;
    for (const m of movimientosDe.all(producto.id)) {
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
  return [...errores, ...erroresDeTrazabilidad(db)];
}

// Regla completa: toda operación de stock de otro módulo deja su movimiento, y todo movimiento
// que dice venir de una merma o producción apunta a una que existe (misma cantidad e insumo).
function erroresDeTrazabilidad(db) {
  const errores = [];

  // Cada merma: exactamente un movimiento MERMA, del mismo insumo y cantidad (RF-09).
  db.prepare(
    `SELECT m.id, m.producto_id, m.cantidad,
            COUNT(k.id) AS movimientos,
            SUM(k.producto_id = m.producto_id AND ABS(k.cantidad - m.cantidad) <= ${TOLERANCIA} AND k.tipo = 'MERMA') AS iguales
     FROM mermas m
     LEFT JOIN movimientos_inventario k ON k.referencia_tipo = 'MERMA' AND k.referencia_id = m.id
     GROUP BY m.id`
  )
    .all()
    .forEach((m) => {
      if (m.movimientos !== 1 || m.iguales !== 1) {
        errores.push(`merma ${m.id}: tiene ${m.movimientos} movimientos de kardex coincidentes (${m.iguales ?? 0}), se esperaba 1`);
      }
    });

  // Cada ingrediente producido con consumo real > 0: un movimiento PRODUCCION por esa cantidad (RF-07, RF-08).
  db.prepare(
    `SELECT d.produccion_id, d.producto_id, d.cantidad_real,
            (SELECT COUNT(*) FROM movimientos_inventario k
             WHERE k.referencia_tipo = 'PRODUCCION' AND k.referencia_id = d.produccion_id AND k.tipo = 'PRODUCCION'
               AND k.producto_id = d.producto_id AND ABS(k.cantidad - d.cantidad_real) <= ${TOLERANCIA}) AS movimientos
     FROM produccion_detalle d`
  )
    .all()
    .forEach((d) => {
      const esperados = d.cantidad_real > 0 ? 1 : 0;
      if (d.movimientos !== esperados) {
        errores.push(`producción ${d.produccion_id}, insumo ${d.producto_id}: ${d.movimientos} movimientos, se esperaban ${esperados}`);
      }
    });

  // Ningún movimiento huérfano: su referencia existe.
  db.prepare(
    `SELECT k.id, k.referencia_tipo FROM movimientos_inventario k
     WHERE (k.referencia_tipo = 'MERMA' AND NOT EXISTS (SELECT 1 FROM mermas m WHERE m.id = k.referencia_id))
        OR (k.referencia_tipo = 'PRODUCCION' AND NOT EXISTS (SELECT 1 FROM producciones p WHERE p.id = k.referencia_id))
        OR (k.tipo IN ('MERMA', 'PRODUCCION') AND (k.referencia_tipo IS NOT k.tipo OR k.referencia_id IS NULL))`
  )
    .all()
    .forEach((k) => errores.push(`movimiento ${k.id}: referencia ${k.referencia_tipo} inexistente o incompleta`));

  return errores;
}

function esperarKardexConsistente(db) {
  expect(erroresDeKardex(db)).toEqual([]);
}

module.exports = { erroresDeKardex, esperarKardexConsistente };
