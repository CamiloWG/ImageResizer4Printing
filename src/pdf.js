// Generador mínimo de PDF, sin dependencias.
// Solo hace lo que la app necesita: imágenes JPEG recortadas con un contorno,
// líneas guía y una barra de verificación con texto en Helvetica.

import { PT_PER_MM } from './units.js';

const encoder = new TextEncoder();

function ascii(str) {
  return encoder.encode(str);
}

/** Texto para fuentes estándar con WinAnsiEncoding (cubre español: á é í ó ú ñ ü ¿ ¡). */
function latin1(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    bytes[i] = code < 256 ? code : 0x3f; // '?' para lo que no existe en Latin-1
  }
  return bytes;
}

function pdfString(str) {
  return '(' + str.replace(/[\\()]/g, (c) => '\\' + c) + ')';
}

function fmt(n) {
  return Number(n.toFixed(3)).toString();
}

function concat(chunks) {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

class PdfWriter {
  constructor() {
    this.objects = [];
  }

  reserve() {
    this.objects.push(null);
    return this.objects.length;
  }

  set(id, ...parts) {
    this.objects[id - 1] = parts.map((p) => (typeof p === 'string' ? ascii(p) : p));
  }

  add(...parts) {
    const id = this.reserve();
    this.set(id, ...parts);
    return id;
  }

  addStream(dict, data) {
    return this.add(`<< ${dict} /Length ${data.length} >>\nstream\n`, data, '\nendstream');
  }

  toBytes(rootId) {
    const chunks = [ascii('%PDF-1.4\n%'), new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3]), ascii('\n')];
    let offset = chunks.reduce((sum, c) => sum + c.length, 0);
    const offsets = [];

    this.objects.forEach((parts, index) => {
      if (!parts) throw new Error(`Objeto PDF ${index + 1} reservado pero sin contenido`);
      offsets.push(offset);
      const objChunks = [ascii(`${index + 1} 0 obj\n`), ...parts, ascii('\nendobj\n')];
      for (const c of objChunks) {
        chunks.push(c);
        offset += c.length;
      }
    });

    const xref = [`xref\n0 ${this.objects.length + 1}\n`, '0000000000 65535 f \n'];
    for (const o of offsets) xref.push(`${String(o).padStart(10, '0')} 00000 n \n`);
    xref.push(`trailer\n<< /Size ${this.objects.length + 1} /Root ${rootId} 0 R >>\nstartxref\n${offset}\n%%EOF\n`);
    chunks.push(ascii(xref.join('')));
    return concat(chunks);
  }
}

/**
 * @param {object} params
 * @param {number} params.pageWidth  mm
 * @param {number} params.pageHeight mm
 * @param {number} params.margin     mm
 * @param {Map<string, {jpeg: Uint8Array, widthPx: number, heightPx: number}>} params.images
 * @param {Array<Array<{imageKey: string, cx: number, cy: number, outer: number, cut: number,
 *          shape: {pdfPath: Function}}>>} params.pages  posiciones en mm, origen arriba a la izquierda
 * @param {boolean} [params.cutGuide]        dibuja la línea de corte
 * @param {boolean} [params.verificationBar] dibuja una barra de 5 cm en el margen superior
 * @returns {Uint8Array}
 */
export function createSheetPdf({
  pageWidth,
  pageHeight,
  margin,
  images,
  pages,
  strips = [],
  cutGuide = false,
  verificationBar = false,
}) {
  const pdf = new PdfWriter();
  const catalogId = pdf.reserve();
  const pagesId = pdf.reserve();
  const fontId = pdf.add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  const imageIds = new Map();
  let n = 0;
  for (const [key, img] of images) {
    n += 1;
    const id = pdf.addStream(
      `/Type /XObject /Subtype /Image /Width ${img.widthPx} /Height ${img.heightPx} ` +
        '/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',
      img.jpeg,
    );
    imageIds.set(key, { id, name: `Im${n}` });
  }

  const W = pageWidth * PT_PER_MM;
  const H = pageHeight * PT_PER_MM;
  const toPt = (mm) => mm * PT_PER_MM;
  const xobjects = [...imageIds.values()].map(({ id, name }) => `/${name} ${id} 0 R`).join(' ');
  const resources = `<< /Font << /F1 ${fontId} 0 R >> /XObject << ${xobjects} >> >>`;

  const pageIds = pages.map((placements, pageIndex) => {
    const ops = [];
    for (const p of placements) {
      const img = imageIds.get(p.imageKey);
      if (!img) throw new Error(`Imagen sin datos para el PDF: ${p.imageKey}`);
      const cx = toPt(p.cx);
      const cy = H - toPt(p.cy);
      const outer = toPt(p.outer);
      ops.push(
        'q',
        p.shape.pdfPath(cx, cy, outer, outer),
        'W n',
        `${fmt(outer)} 0 0 ${fmt(outer)} ${fmt(cx - outer / 2)} ${fmt(cy - outer / 2)} cm`,
        `/${img.name} Do`,
        'Q',
      );
      if (cutGuide) {
        const cut = toPt(p.cut);
        ops.push('q', '0.55 G 0.3 w', p.shape.pdfPath(cx, cy, cut, cut), 'S', 'Q');
      }
    }

    const textParts = [];

    const pageStrips = strips[pageIndex] ?? [];
    for (const s of pageStrips) {
      const sx = toPt(s.x);
      const sy = H - toPt(s.y + s.height);
      const sw = toPt(s.width);
      const sh = toPt(s.height);
      const topY = H - toPt(s.y);

      // 1. Borde exterior punteado (tamaño del tapete para recortar con tijera y pegar en (0,0))
      ops.push(
        'q',
        '0.45 G 0.5 w [4 3] 0 d',
        `${fmt(sx)} ${fmt(sy)} ${fmt(sw)} ${fmt(sh)} re S`,
        '[] 0 d 0 G 1.2 w',
        `${fmt(sx)} ${fmt(topY - toPt(5))} m ${fmt(sx)} ${fmt(topY)} l ${fmt(sx + toPt(5))} ${fmt(topY)} l S`,
        'Q',
      );

      // 2. Escuadras azules en las 4 esquinas exactas de `cutArea` (coinciden 1:1 con el rectángulo azul del SVG)
      if (s.cutArea) {
        const ax0 = toPt(s.cutArea.left);
        const ax1 = toPt(s.cutArea.left + s.cutArea.width);
        const ayTop = H - toPt(s.cutArea.top);
        const ayBot = H - toPt(s.cutArea.top + s.cutArea.height);
        const arm = toPt(4);
        ops.push(
          'q',
          '0 0.44 0.95 RG 0.6 w',
          // Superior izquierda
          `${fmt(ax0)} ${fmt(ayTop - arm)} m ${fmt(ax0)} ${fmt(ayTop)} l ${fmt(ax0 + arm)} ${fmt(ayTop)} l S`,
          // Superior derecha
          `${fmt(ax1 - arm)} ${fmt(ayTop)} m ${fmt(ax1)} ${fmt(ayTop)} l ${fmt(ax1)} ${fmt(ayTop - arm)} l S`,
          // Inferior izquierda
          `${fmt(ax0)} ${fmt(ayBot + arm)} m ${fmt(ax0)} ${fmt(ayBot)} l ${fmt(ax0 + arm)} ${fmt(ayBot)} l S`,
          // Inferior derecha
          `${fmt(ax1 - arm)} ${fmt(ayBot)} m ${fmt(ax1)} ${fmt(ayBot)} l ${fmt(ax1)} ${fmt(ayBot + arm)} l S`,
          'Q',
        );
      }

      textParts.push({
        text: `Tira ${s.index + 1}: recorta el borde punteado y pega la esquina negra en (0,0) del tapete`,
        x: sx + toPt(6),
        y: topY - toPt(2.3),
      });
    }

    if (verificationBar) {
      // Barra de 50 mm centrada verticalmente 4 mm por encima del área útil.
      const x0 = toPt(margin);
      const x1 = toPt(margin + 50);
      const y = H - toPt(margin - 4);
      const tick = toPt(1.5);
      ops.push(
        'q',
        '0 G 0.6 w',
        `${fmt(x0)} ${fmt(y)} m ${fmt(x1)} ${fmt(y)} l S`,
        `${fmt(x0)} ${fmt(y - tick)} m ${fmt(x0)} ${fmt(y + tick)} l S`,
        `${fmt(x1)} ${fmt(y - tick)} m ${fmt(x1)} ${fmt(y + tick)} l S`,
        'Q',
      );
      textParts.push({
        text: 'Esta barra debe medir 5 cm. Si no, imprime al 100 % / tamaño real.',
        x: x1 + toPt(3),
        y: y - 2.5,
      });
    }

    const contentChunks = [ascii(ops.join('\n') + '\n')];
    for (const t of textParts) {
      contentChunks.push(ascii(`BT /F1 7 Tf 0 g ${fmt(t.x)} ${fmt(t.y)} Td `));
      contentChunks.push(latin1(pdfString(t.text)));
      contentChunks.push(ascii(' Tj ET\n'));
    }
    const contentId = pdf.addStream('', concat(contentChunks));

    return pdf.add(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${fmt(W)} ${fmt(H)}] ` +
        `/Resources ${resources} /Contents ${contentId} 0 R >>`,
    );
  });

  pdf.set(pagesId, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
  pdf.set(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  return pdf.toBytes(catalogId);
}
