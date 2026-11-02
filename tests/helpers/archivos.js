// Ayudas para probar descargas (TC-22, TC-23) sin dependencias extra.
const zlib = require('zlib');

// supertest: recibe el cuerpo como Buffer (PDF y Excel son binarios).
function binario(res, listo) {
  const partes = [];
  res.on('data', (parte) => partes.push(parte));
  res.on('end', () => listo(null, Buffer.concat(partes)));
}

// Texto visible de un PDF de pdfkit: descomprime cada stream y decodifica los fragmentos
// hexadecimales de los operadores TJ (fuentes estándar, codificación WinAnsi ≈ latin1).
function textoDePdf(buffer) {
  const crudo = buffer.toString('latin1');
  const lineas = [];
  for (const [, contenido] of crudo.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let descomprimido;
    try {
      descomprimido = zlib.inflateSync(Buffer.from(contenido, 'latin1')).toString('latin1');
    } catch {
      continue; // imágenes u otros streams que no son texto
    }
    for (const [, arreglo] of descomprimido.matchAll(/\[([^\]]*)\]\s*TJ/g)) {
      const texto = [...arreglo.matchAll(/<([0-9a-fA-F]+)>/g)]
        .map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1'))
        .join('');
      lineas.push(texto);
    }
  }
  return lineas.join('\n');
}

const paginasDePdf = (buffer) => (buffer.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

module.exports = { binario, textoDePdf, paginasDePdf };
