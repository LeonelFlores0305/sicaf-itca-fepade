// Genera los PDF de 07_documentacion a partir de las fuentes en Markdown de 07_documentacion/fuentes.
// Cada documento lleva portada y el estilo visual de la aplicación (fondo papel, aros de taza, acento
// naranja, IBM Plex Sans). La impresión la hace Chrome o Edge en modo headless, sin dependencias nuevas.
// Uso: npm run docs:pdf            (todos)
//      npm run docs:pdf -- Acta    (solo los archivos cuyo nombre contiene "Acta")
//   CHROME_PATH  ruta del navegador, si no está en la ubicación habitual.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const RAIZ = path.resolve(__dirname, '..');
const FUENTES = path.join(RAIZ, '07_documentacion', 'fuentes');
const SALIDA = path.join(RAIZ, '07_documentacion');
const PUBLICO = path.join(RAIZ, 'public');

// ---------- Markdown mínimo ----------
// Admite: encabezado de metadatos entre ---, # y ## (secciones), párrafos, listas (- y 1.), tablas con |,
// bloques de código ```, avisos (> **Etiqueta:** texto), HTML en línea propia y el bloque ::: firmas.

function escapar(texto) {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function enLinea(texto) {
  const codigos = [];
  const reservar = (fragmento) => {
    codigos.push(fragmento);
    return `\u0000${codigos.length - 1}\u0000`;
  };
  let html = escapar(texto)
    .replace(/`([^`]+)`/g, (_, codigo) => reservar(`<code>${codigo}</code>`))
    // [texto](https://…): enlace con texto corto; en el PDF se puede pulsar.
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, etiqueta, url) =>
      reservar(`<a class="url" href="${url.replace(/&amp;/g, '&').replace(/"/g, '%22')}">${etiqueta}</a>`)
    );
  html = html
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/&lt;br&gt;/g, '<br>')
    .replace(/☐/g, '<span class="casilla" aria-hidden="true"></span>')
    .replace(/☑/g, '<span class="casilla marcada" aria-hidden="true"></span>')
    // La dirección termina antes de un punto o coma final: «…localhost:3000.» no se lleva el punto.
    .replace(/(https?:\/\/[^\s<]*[^\s<.,;:)])/g, '<span class="url">$1</span>');
  return html.replace(/\u0000(\d+)\u0000/g, (_, i) => codigos[Number(i)]);
}

function leerMetadatos(texto) {
  const coincidencia = texto.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!coincidencia) throw new Error('Falta el encabezado de metadatos (---)');
  const datos = { portada: [] };
  let lista = null;
  for (const linea of coincidencia[1].split(/\r?\n/)) {
    const elemento = linea.match(/^\s+-\s+(.*)$/);
    if (elemento && lista) {
      datos[lista].push(elemento[1]);
      continue;
    }
    const par = linea.match(/^(\w+):\s*(.*)$/);
    if (!par) continue;
    if (par[2] === '') {
      lista = par[1];
      datos[lista] = [];
    } else {
      lista = null;
      datos[par[1]] = par[2];
    }
  }
  return { datos, cuerpo: texto.slice(coincidencia[0].length) };
}

const celdas = (linea) => linea.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

function tabla(lineas) {
  const [cabecera, , ...filas] = lineas;
  const columnas = celdas(cabecera);
  const th = columnas.map((c) => `<th>${enLinea(c)}</th>`).join('');
  const tr = filas
    .map((f) => `<tr>${celdas(f).map((c, i) => `<td data-col="${i}">${enLinea(c)}</td>`).join('')}</tr>`)
    .join('');
  return `<div class="tarjeta-tabla"><table class="cols-${columnas.length}"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
}

const AVISOS_FUERTES = /^(atención|importante|seguridad|cuidado|nunca)/i;

function aviso(lineas) {
  const texto = lineas.map((l) => l.replace(/^>\s?/, '')).join(' ');
  const etiqueta = texto.match(/^\*\*([^*]+?):?\*\*:?\s*/);
  const tipo = etiqueta && AVISOS_FUERTES.test(etiqueta[1]) ? 'aviso-fuerte' : 'aviso-nota';
  const resto = etiqueta ? texto.slice(etiqueta[0].length) : texto;
  const cuerpo = resto.charAt(0).toUpperCase() + resto.slice(1);
  const titulo = etiqueta ? `<span class="aviso-etiqueta">${escapar(etiqueta[1].replace(/:$/, ''))}</span>` : '';
  return `<aside class="aviso ${tipo}">${titulo}<p>${enLinea(cuerpo)}</p></aside>`;
}

function firmas(lineas) {
  const bloques = lineas
    .filter((l) => l.trim())
    .map((l) => `<div class="firma"><span class="firma-linea"></span><strong>${enLinea(l.trim())}</strong><span class="firma-nombre">Nombre:</span></div>`)
    .join('');
  return `<div class="firmas">${bloques}</div>`;
}

function seccion(nivel, texto) {
  const numerada = texto.match(/^(\d+(?:\.\d+)*)\.?\s+(.*)$/);
  if (nivel === 1) {
    if (!numerada) return `<h2 class="seccion"><span class="seccion-titulo">${enLinea(texto)}</span></h2>`;
    const numero = numerada[1].padStart(2, '0');
    return `<h2 class="seccion"><span class="seccion-num">${numero}</span><span class="seccion-titulo">${enLinea(numerada[2])}</span></h2>`;
  }
  if (!numerada) return `<h3>${enLinea(texto)}</h3>`;
  return `<h3><span class="sub-num">${numerada[1]}</span>${enLinea(numerada[2])}</h3>`;
}

function markdownAHtml(cuerpo) {
  const lineas = cuerpo.split(/\r?\n/);
  const html = [];
  let i = 0;
  const tomarMientras = (condicion) => {
    const bloque = [];
    while (i < lineas.length && condicion(lineas[i])) bloque.push(lineas[i++]);
    return bloque;
  };

  while (i < lineas.length) {
    const linea = lineas[i];
    if (!linea.trim()) {
      i++;
    } else if (linea.startsWith('```')) {
      i++;
      const codigo = tomarMientras((l) => !l.startsWith('```'));
      i++;
      html.push(`<pre><code>${escapar(codigo.join('\n'))}</code></pre>`);
    } else if (linea.startsWith('::: firmas')) {
      i++;
      const bloque = tomarMientras((l) => !l.startsWith(':::'));
      i++;
      html.push(firmas(bloque));
    } else if (linea.startsWith('::: lineas')) {
      const cantidad = Number(linea.split(/\s+/)[2]) || 5;
      i++;
      html.push(`<div class="renglones">${'<span></span>'.repeat(cantidad)}</div>`);
    } else if (/^#{1,2}\s/.test(linea)) {
      const nivel = linea.startsWith('## ') ? 2 : 1;
      html.push(seccion(nivel, linea.replace(/^#+\s+/, '')));
      i++;
    } else if (linea.startsWith('>')) {
      html.push(aviso(tomarMientras((l) => l.startsWith('>'))));
    } else if (linea.startsWith('|')) {
      html.push(tabla(tomarMientras((l) => l.startsWith('|'))));
    } else if (/^-\s/.test(linea)) {
      const items = tomarMientras((l) => /^-\s/.test(l)).map((l) => `<li>${enLinea(l.replace(/^-\s+/, ''))}</li>`);
      html.push(`<ul>${items.join('')}</ul>`);
    } else if (/^\d+\.\s/.test(linea)) {
      const items = tomarMientras((l) => /^\d+\.\s/.test(l)).map((l) => `<li>${enLinea(l.replace(/^\d+\.\s+/, ''))}</li>`);
      html.push(`<ol class="pasos">${items.join('')}</ol>`);
    } else if (linea.startsWith('<')) {
      html.push(tomarMientras((l) => l.trim() !== '').join('\n'));
    } else {
      const parrafo = tomarMientras((l) => l.trim() && !/^(#|>|\||-\s|\d+\.\s|```|:::|<)/.test(l));
      html.push(`<p>${enLinea(parrafo.join(' '))}</p>`);
    }
  }
  return html.join('\n');
}

// ---------- Portada ----------
// Tres composiciones de aros, para que cada documento tenga su propia portada sin cambiar de estilo.
const AROS_PORTADA = {
  1: { grande: [705, 500, 235], chico: [60, 985, 150] },
  2: { grande: [85, 730, 200], chico: [800, 70, 120] },
  3: { grande: [735, 335, 195], chico: [130, 900, 190] },
};

function arosPortada(variante) {
  const { grande, chico } = AROS_PORTADA[variante] ?? AROS_PORTADA[1];
  const [gx, gy, gr] = grande;
  const [cx, cy, cr] = chico;
  return `<svg class="portada-aros" viewBox="0 0 816 1056" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <filter id="organico" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" seed="7"/>
        <feDisplacementMap in="SourceGraphic" scale="16"/>
      </filter>
    </defs>
    <g filter="url(#organico)" fill="none">
      <circle cx="${cx}" cy="${cy}" r="${cr}" stroke="#eed8ba" stroke-width="12"/>
      <circle cx="${cx}" cy="${cy}" r="${cr - 15}" stroke="#eed8ba" stroke-width="2"/>
      <circle cx="${gx}" cy="${gy}" r="${gr}" stroke="#d97a1e" stroke-width="24" stroke-opacity="0.88"/>
      <circle cx="${gx}" cy="${gy}" r="${gr - 26}" stroke="#d97a1e" stroke-width="2.5" stroke-opacity="0.7"/>
    </g>
  </svg>`;
}

function portada(d, logo) {
  const lineas = d.portada
    .map((entrada) => {
      const [numero, titular, texto] = entrada.split('|').map((s) => s.trim());
      return `<li><span class="linea-num">${escapar(numero)}</span><div><strong>${enLinea(titular)}</strong><span>${enLinea(texto ?? '')}</span></div></li>`;
    })
    .join('');
  return `<section class="portada portada-v${d.aro || 1}">
    ${arosPortada(d.aro)}
    <header class="portada-cabecera">
      <img src="${logo}" alt="ITCA FEPADE">
      <p>Edición Nº ${escapar(d.numero)}<br>${escapar(d.edicion)}</p>
    </header>
    <div class="portada-cabezal">
      <p class="portada-sicaf">SICAF</p>
      <p class="portada-sistema">Sistema Integral de Control Operativo y Administrativo de la Cafetería</p>
    </div>
    <div class="portada-titulo">
      <p class="portada-tipo">${escapar(d.tipo)}</p>
      <h1>${enLinea(d.titulo)}</h1>
      <p class="portada-bajada">${enLinea(d.bajada)}</p>
    </div>
    <ul class="portada-lineas">${lineas}</ul>
    <footer class="portada-pie">
      <span>${enLinea(d.pie)}</span>
      <span>Cafetería ITCA FEPADE · Sede Santa Tecla</span>
    </footer>
  </section>`;
}

// ---------- Aro de las páginas interiores ----------
// Medio aro que cuelga del borde superior, como en la hoja de la aplicación. Va en la caja de margen
// superior de @page: se repite en cada hoja, dentro del margen, y no aparece en la portada.
const svgDatos = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

function arosDePagina(lado = 'derecha') {
  const aro = svgDatos(
    "<svg xmlns='http://www.w3.org/2000/svg' width='64mm' height='29mm' viewBox='0 0 240 110'>" +
      "<filter id='a' x='-10%' y='-10%' width='120%' height='120%'><feTurbulence type='fractalNoise' baseFrequency='0.025' numOctaves='3' seed='7'/><feDisplacementMap in='SourceGraphic' scale='7'/></filter>" +
      "<g filter='url(#a)' fill='none' stroke='#eed8ba'><circle cx='120' cy='0' r='94' stroke-width='9'/><circle cx='120' cy='0' r='81' stroke-width='1.5'/></g></svg>",
  );
  const caja = lado === 'derecha' ? 'top-right' : 'top-left';
  return `@page { @${caja} { content: ${aro}; vertical-align: top; text-align: ${lado === 'derecha' ? 'right' : 'left'}; } }`;
}

// ---------- Documento ----------

function fuentesCss() {
  return [400, 500, 600]
    .map((peso) => {
      const url = pathToFileURL(path.join(PUBLICO, 'fuentes', `ibm-plex-sans-latin-${peso}-normal.woff2`)).href;
      return `@font-face { font-family: "IBM Plex Sans"; src: url("${url}") format("woff2"); font-weight: ${peso}; }`;
    })
    .join('\n');
}

function documentoHtml(archivoMd) {
  const { datos, cuerpo } = leerMetadatos(fs.readFileSync(archivoMd, 'utf8'));
  const estilo = fs.readFileSync(path.join(FUENTES, 'estilo-documentos.css'), 'utf8');
  const logo = pathToFileURL(path.join(PUBLICO, 'img', 'logo-itca-fepade.png')).href;
  const pieDePagina = `SICAF · ${datos.titulo}`.replace(/"/g, '\\"');
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>SICAF · ${escapar(datos.titulo)}</title>
<style>
${fuentesCss()}
${estilo}
${arosDePagina(datos.aroPagina)}
@page { @bottom-left { content: "${pieDePagina}"; } }
</style>
</head>
<body>
${portada(datos, logo)}
<main class="contenido">
${markdownAHtml(cuerpo)}
</main>
</body>
</html>`;
}

function buscarNavegador() {
  const candidatos = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  const encontrado = candidatos.find((ruta) => fs.existsSync(ruta));
  if (!encontrado) throw new Error('No se encontró Chrome ni Edge. Indique la ruta con CHROME_PATH.');
  return encontrado;
}

function imprimirPdf(navegador, html, destino) {
  const temporal = fs.mkdtempSync(path.join(os.tmpdir(), 'sicaf-docs-'));
  const archivoHtml = path.join(temporal, 'documento.html');
  fs.writeFileSync(archivoHtml, html);
  const resultado = spawnSync(
    navegador,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--allow-file-access-from-files',
      `--user-data-dir=${path.join(temporal, 'perfil')}`,
      '--no-pdf-header-footer',
      '--virtual-time-budget=4000',
      `--print-to-pdf=${destino}`,
      pathToFileURL(archivoHtml).href,
    ],
    { encoding: 'utf8', timeout: 120000 },
  );
  fs.rmSync(temporal, { recursive: true, force: true });
  if (resultado.status !== 0 || !fs.existsSync(destino)) {
    throw new Error(`El navegador no generó ${path.basename(destino)}: ${resultado.stderr || resultado.error?.message}`);
  }
}

function generar(filtro = '') {
  const navegador = buscarNavegador();
  const archivos = fs.readdirSync(FUENTES).filter((f) => f.endsWith('.md') && f.includes(filtro));
  if (!archivos.length) throw new Error(`No hay fuentes .md que coincidan con "${filtro}"`);
  for (const archivo of archivos) {
    // «salida: 04_defectos» en el encabezado guarda el PDF en otra carpeta del repositorio.
    const { datos } = leerMetadatos(fs.readFileSync(path.join(FUENTES, archivo), 'utf8'));
    const carpeta = datos.salida ? path.join(RAIZ, datos.salida) : SALIDA;
    const destino = path.join(carpeta, archivo.replace(/\.md$/, '.pdf'));
    const html = documentoHtml(path.join(FUENTES, archivo));
    if (process.env.DOCS_HTML) fs.writeFileSync(destino.replace(/\.pdf$/, '.html'), html);
    imprimirPdf(navegador, html, destino);
    console.log(`PDF generado: ${path.relative(RAIZ, destino)}`);
  }
}

module.exports = { markdownAHtml, leerMetadatos, documentoHtml };

if (require.main === module) {
  try {
    generar(process.argv[2] ?? '');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
