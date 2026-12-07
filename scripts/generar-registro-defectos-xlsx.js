// Genera 04_defectos/Registro_Defectos_Final_SICAF.xlsx (entregable 9 del plan: «Excel») desde la
// misma fuente que el PDF: 07_documentacion/fuentes/Registro_Defectos_Final_SICAF.md.
// Hojas: Resumen (umbrales por severidad) y Registro (una fila por defecto con su ficha completa).
// Uso: npm run docs:excel
const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const FUENTE = path.join(RAIZ, '07_documentacion', 'fuentes', 'Registro_Defectos_Final_SICAF.md');
const DESTINO = path.join(RAIZ, '04_defectos', 'Registro_Defectos_Final_SICAF.xlsx');

const NARANJA = 'FFD97A1E';
const PAPEL = 'FFF0F1ED';
const limpiar = (celda) => celda.replace(/\*\*/g, '').replace(/`/g, '').replace(/<br>/g, '\n').trim();
const celdas = (linea) => linea.trim().replace(/^\||\|$/g, '').split('|').map(limpiar);

// Primera tabla Markdown después de un encabezado dado.
function tablaDespues(texto, encabezado) {
  const inicio = texto.indexOf(encabezado);
  if (inicio < 0) throw new Error(`No se encontró «${encabezado}» en la fuente`);
  const lineas = texto.slice(inicio).split(/\r?\n/);
  const primera = lineas.findIndex((l) => l.startsWith('|'));
  const filas = [];
  for (let i = primera; i < lineas.length && lineas[i].startsWith('|'); i++) filas.push(lineas[i]);
  const [cabecera, , ...cuerpo] = filas;
  return { columnas: celdas(cabecera), filas: cuerpo.map(celdas) };
}

// Fichas «## BUG-0X. Título» con su tabla Campo | Detalle.
function fichas(texto) {
  const resultado = {};
  for (const bloque of texto.split(/^## (?=BUG-\d+)/m).slice(1)) {
    const id = bloque.match(/^(BUG-\d+)/)[1];
    resultado[id] = Object.fromEntries(tablaDespues(bloque, '| Campo').filas.map(([campo, detalle]) => [campo, detalle]));
  }
  return resultado;
}

function estilarCabecera(fila) {
  fila.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  fila.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B1D1E' } };
  fila.alignment = { vertical: 'middle', wrapText: true };
  fila.height = 22;
}

function titulo(hoja, texto, subtitulo) {
  hoja.getCell('A1').value = texto;
  hoja.getCell('A1').font = { bold: true, size: 16 };
  hoja.getCell('A2').value = subtitulo;
  hoja.getCell('A2').font = { color: { argb: 'FF565856' } };
  hoja.getRow(3).height = 4;
  hoja.getRow(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NARANJA } };
}

async function generar() {
  const texto = fs.readFileSync(FUENTE, 'utf8');
  const pie = (texto.match(/^pie:\s*(.*)$/m) ?? [])[1] ?? '';
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Leonel Flores';
  libro.title = 'SICAF · Registro de defectos final';

  // Resumen
  const resumen = libro.addWorksheet('Resumen', { properties: { tabColor: { argb: NARANJA } } });
  titulo(resumen, 'SICAF · Registro de defectos final', pie);
  const tablaResumen = tablaDespues(texto, '# 1. Resumen');
  resumen.addRow([]);
  estilarCabecera(resumen.addRow(tablaResumen.columnas));
  for (const fila of tablaResumen.filas) {
    const agregada = resumen.addRow(fila.map((v) => (/^\d+$/.test(v) ? Number(v) : v)));
    if (fila[0] === 'Total') agregada.font = { bold: true };
  }
  resumen.columns = [14, 10, 12, 10, 10, 22, 9].map((width) => ({ width }));
  const parrafo = texto.split('# 1. Resumen')[1].split(/\r?\n\r?\n/)[1].trim();
  resumen.addRow([]);
  const nota = resumen.addRow([parrafo]);
  resumen.mergeCells(`A${nota.number}:G${nota.number}`);
  nota.alignment = { wrapText: true, vertical: 'top' };
  nota.height = 60;

  // Registro: tabla principal + ficha de cada defecto
  const registro = libro.addWorksheet('Registro', { views: [{ state: 'frozen', ySplit: 5 }] });
  titulo(registro, 'Tabla de registro', 'Una fila por defecto; las columnas de la derecha son su ficha completa.');
  const tabla = tablaDespues(texto, '# 2. Tabla de registro');
  const detalle = fichas(texto);
  const extra = ['Descripción completa', 'Pasos para reproducir', 'Resultado esperado', 'Resultado obtenido', 'Causa raíz', 'Corrección', 'Reprueba'];
  registro.addRow([]);
  estilarCabecera(registro.addRow([...tabla.columnas, ...extra]));
  for (const fila of tabla.filas) {
    const ficha = detalle[fila[0]] ?? {};
    const agregada = registro.addRow([
      ...fila,
      ficha['Descripción'],
      ficha['Pasos para reproducir'],
      ficha['Resultado esperado'],
      ficha['Resultado obtenido'],
      ficha['Causa raíz'],
      ficha['Corrección'],
      ficha['Reprueba'],
    ]);
    agregada.alignment = { wrapText: true, vertical: 'top' };
    const severidad = agregada.getCell(4);
    if (/Alta|Crítica/.test(severidad.value)) severidad.font = { bold: true, color: { argb: 'FF9A4F08' } };
  }
  registro.columns = [9, 16, 40, 11, 11, 10, 12, 50, 40, 28, 34, 40, 50, 40].map((width) => ({ width }));
  registro.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: registro.columnCount } };
  for (const hoja of [resumen, registro]) hoja.properties.defaultRowHeight = 18;
  resumen.eachRow((fila, n) => n > 4 && fila.eachCell((c) => (c.border = { bottom: { style: 'thin', color: { argb: PAPEL } } })));

  await libro.xlsx.writeFile(DESTINO);
  console.log(`Generado: ${path.relative(RAIZ, DESTINO)} (${tabla.filas.length} defectos)`);
}

generar().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
