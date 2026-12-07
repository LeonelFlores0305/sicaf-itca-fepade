// Genera los reportes de ejemplo de 05_reportes_generados (plan, estructura de carpetas):
// kardex_ejemplo.pdf, produccion_ejemplo.xlsx y requisicion_ejemplo.csv.
// Corre contra la base de PRUEBAS (PGDATABASE_TEST), nunca contra la del .env: la reinicia con el
// seed y recorre por la API el caso del plan (§6.3) para que los archivos muestren datos reales.
// Uso: npm run reportes:ejemplo
const fs = require('fs');
const path = require('path');
const { configurarEntornoPrueba, reiniciarDatos, limpiarEntornoPrueba } = require('../tests/helpers/bdPrueba');

configurarEntornoPrueba();

const request = require('supertest');
const createApp = require('../src/app');
const { USUARIOS_SEED } = require('../src/db/seed');

const DESTINO = path.resolve(__dirname, '..', '05_reportes_generados');

async function esperar(respuesta, estado, paso) {
  if (respuesta.status !== estado) {
    throw new Error(`${paso}: se esperaba ${estado} y llegó ${respuesta.status} ${JSON.stringify(respuesta.body)}`);
  }
  return respuesta;
}

// Descarga binaria (PDF, Excel, CSV) como Buffer.
const binario = (peticion) =>
  peticion.buffer(true).parse((res, fin) => {
    const partes = [];
    res.on('data', (parte) => partes.push(parte));
    res.on('end', () => fin(null, Buffer.concat(partes)));
  });

async function generar() {
  await reiniciarDatos();
  const app = createApp();
  const admin = request.agent(app);
  const { password } = USUARIOS_SEED.find((u) => u.username === 'admin');
  await esperar(await admin.post('/api/auth/login').send({ username: 'admin', password }), 200, 'Login');

  const insumos = (await admin.get('/api/inventario')).body.productos;
  const id = (nombre) => insumos.find((p) => p.nombre === nombre).id;

  // TC-14: Arroz con pollo con sus 5 ingredientes por porción (plan, §6.3).
  const receta = await esperar(
    await admin.post('/api/recetas').send({
      nombre: 'Arroz con pollo',
      ingredientes: [
        { producto_id: id('Pollo'), cantidad_por_porcion: 0.5 },
        { producto_id: id('Arroz'), cantidad_por_porcion: 0.25 },
        { producto_id: id('Tomate'), cantidad_por_porcion: 0.1 },
        { producto_id: id('Aceite'), cantidad_por_porcion: 0.02 },
        { producto_id: id('Sal'), cantidad_por_porcion: 0.01 },
      ],
    }),
    201,
    'Receta'
  );

  // TC-15: 20 porciones descuentan 10 lb de pollo, 5 de arroz, 2 de tomate, 0.4 L de aceite y 0.2 lb de sal.
  await esperar(await admin.post('/api/produccion').send({ receta_id: receta.body.receta.id, porciones: 20 }), 201, 'Producción');
  // TC-19: merma técnica.
  await esperar(
    await admin.post('/api/mermas').send({ producto_id: id('Tomate'), tipo: 'TECNICA', cantidad: 2, motivo: 'Recortes y semillas' }),
    201,
    'Merma'
  );
  // Consumo de la semana: el pollo queda en su mínimo (15 lb) y entra en la lista de compras.
  await esperar(
    await admin.post('/api/inventario/salidas').send({ producto_id: id('Pollo'), cantidad: 25, observacion: 'Consumo de la semana' }),
    201,
    'Salida'
  );
  // TC-27: requisición por familia.
  const proveedores = (await admin.get('/api/compras/proveedores')).body.proveedores;
  const requisicion = await esperar(
    await admin.post('/api/compras/requisiciones').send({
      tipo: 'FAMILIA',
      familia: 'Carnes',
      proveedor_id: proveedores.find((p) => p.nombre.includes('carnes')).id,
    }),
    201,
    'Requisición'
  );

  const archivos = [
    ['kardex_ejemplo.pdf', `/api/reportes/kardex?formato=pdf&producto_id=${id('Pollo')}`],
    ['produccion_ejemplo.xlsx', '/api/reportes/produccion?formato=xlsx'],
    ['requisicion_ejemplo.csv', `/api/compras/requisiciones/${requisicion.body.requisicion.id}/exportar?formato=csv`],
  ];
  fs.mkdirSync(DESTINO, { recursive: true });
  for (const [nombre, ruta] of archivos) {
    const respuesta = await esperar(await binario(admin.get(ruta)), 200, nombre);
    fs.writeFileSync(path.join(DESTINO, nombre), respuesta.body);
    console.log(`Generado: 05_reportes_generados/${nombre} (${respuesta.body.length} bytes, ${respuesta.headers['content-type']})`);
  }
}

generar()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(limpiarEntornoPrueba);
