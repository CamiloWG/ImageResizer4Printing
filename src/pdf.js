// Generador mínimo de PDF, sin dependencias.

import { PT_PER_MM } from './units.js';

const encoder = new TextEncoder();

function ascii(str) {
  return encoder.encode(str);
}

function latin1(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    bytes[i] = code < 256 ? code : 0x3f;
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

function pushAlignmentBoxOps(ops, H, { x, y, width, height, cutArea, armMm = 3, cornerMm = 4.5 }) {
  const toPt = (mm) => mm * PT_PER_MM;
  const sx = toPt(x);
  const sy = H - toPt(y + height);
  const sw = toPt(width);
  const sh = toPt(height);
  const topY = H - toPt(y);
  const corner = toPt(cornerMm);

  ops.push(
    'q',
    '0.45 G 0.5 w [3.5 2.5] 0 d',
    `${fmt(sx)} ${fmt(sy)} ${fmt(sw)} ${fmt(sh)} re S`,
    '[] 0 d 0 G 1.1 w',
    `${fmt(sx)} ${fmt(topY - corner)} m ${fmt(sx)} ${fmt(topY)} l ${fmt(sx + corner)} ${fmt(topY)} l S`,
    'Q',
  );

  if (cutArea) {
    const ax0 = toPt(cutArea.left);
    const ax1 = toPt(cutArea.left + cutArea.width);
    const ayTop = H - toPt(cutArea.top);
    const ayBot = H - toPt(cutArea.top + cutArea.height);
    const arm = toPt(armMm);
    ops.push(
      'q',
      '0 0.44 0.95 RG 0.55 w',
      `${fmt(ax0)} ${fmt(ayTop - arm)} m ${fmt(ax0)} ${fmt(ayTop)} l ${fmt(ax0 + arm)} ${fmt(ayTop)} l S`,
      `${fmt(ax1 - arm)} ${fmt(ayTop)} m ${fmt(ax1)} ${fmt(ayTop)} l ${fmt(ax1)} ${fmt(ayTop - arm)} l S`,
      `${fmt(ax0)} ${fmt(ayBot + arm)} m ${fmt(ax0)} ${fmt(ayBot)} l ${fmt(ax0 + arm)} ${fmt(ayBot)} l S`,
      `${fmt(ax1 - arm)} ${fmt(ayBot)} m ${fmt(ax1)} ${fmt(ayBot)} l ${fmt(ax1)} ${fmt(ayBot + arm)} l S`,
      'Q',
    );
  }
}

export function createSheetPdf({
  pageWidth,
  pageHeight,
  margin,
  images,
  pages,
  strips = [],
  cutGuide = false,
  imageBox = false,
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
    const textParts = [];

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
      // Recuadro cuadrado pegado exactamente al borde de la imagen (outer × outer)
      if (imageBox) {
        ops.push(
          'q',
          '0.45 G 0.4 w [3 2] 0 d',
          `${fmt(cx - outer / 2)} ${fmt(cy - outer / 2)} ${fmt(outer)} ${fmt(outer)} re S`,
          'Q',
        );
      }

      // Recuadro con margen para esquina (0,0) (modo joy-tile)
      if (p.tile) {
        const tx = p.cx - p.tile.size / 2;
        const ty = p.cy - p.tile.size / 2;
        pushAlignmentBoxOps(ops, H, {
          x: tx,
          y: ty,
          width: p.tile.size,
          height: p.tile.size,
          armMm: 2.2,
          cornerMm: 3.8,
          cutArea: {
            left: tx + p.tile.inset,
            top: ty + p.tile.inset,
            width: p.tile.cutAreaSize,
            height: p.tile.cutAreaSize,
          },
        });
        const cmStr = Number((p.cut / 10).toFixed(2));
        const label = p.tile.size >= 24 ? `${cmStr} cm - (0,0)` : '(0,0)';
        textParts.push({
          text: label,
          sizePt: 5.5,
          x: toPt(tx + 4.5),
          y: H - toPt(ty + 2.2),
        });
      }
    }

    // Recuadro por tira completa (modo tiras)
    const pageStrips = strips[pageIndex] ?? [];
    for (const s of pageStrips) {
      pushAlignmentBoxOps(ops, H, {
        x: s.x,
        y: s.y,
        width: s.width,
        height: s.height,
        armMm: 4,
        cornerMm: 5,
        cutArea: s.cutArea,
      });
      textParts.push({
        text: `Tira ${s.index + 1}: recorta el borde punteado y pega la esquina negra en (0,0) del tapete`,
        sizePt: 6.5,
        x: toPt(s.x + 6),
        y: H - toPt(s.y + 2.3),
      });
    }

    if (verificationBar) {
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
        sizePt: 7,
        x: x1 + toPt(3),
        y: y - 2.5,
      });
    }

    const contentChunks = [ascii(ops.join('\n') + '\n')];
    for (const t of textParts) {
      contentChunks.push(ascii(`BT /F1 ${fmt(t.sizePt ?? 7)} Tf 0 g ${fmt(t.x)} ${fmt(t.y)} Td `));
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