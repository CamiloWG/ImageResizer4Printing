// Acomodo de figuras en hojas o en tiras para tapete (Cricut Joy).
// Todas las medidas en milímetros, origen arriba a la izquierda.

const EPS = 1e-6;
const STRIP_GAP_MM = 4; // Separación entre tiras en la misma hoja para cortar con tijera/guillotina

/**
 * Calcula cuántas tiras de tapete caben en una hoja física respetando el margen de impresión.
 * Si el tapete es más ancho/largo que el área imprimible (ej. Carta con margen de 10 mm no deja
 * meter 2 tiras de 114.3 mm lado a lado, pero 1 sí, o 2 giradas si el usuario baja márgenes),
 * recorta el largo máximo al área imprimible de la hoja (ideal para el tapete de 12 in en Carta/A4).
 */
export function computeMatStrips({ pageWidth, pageHeight, margin, mat }) {
  if (!mat || !mat.cardWidth) return null;
  const availW = pageWidth - 2 * margin;
  const availH = pageHeight - 2 * margin;

  const stripW = Math.min(mat.cardWidth, availW);
  const stripH = Math.min(mat.cardHeight, availH);
  if (stripW <= 2 * mat.inset || stripH <= 2 * mat.inset) return [];

  const cols = Math.max(1, Math.floor((availW + STRIP_GAP_MM + EPS) / (stripW + STRIP_GAP_MM)));
  const rows = Math.max(1, Math.floor((availH + STRIP_GAP_MM + EPS) / (stripH + STRIP_GAP_MM)));

  const totalW = cols * stripW + (cols - 1) * STRIP_GAP_MM;
  const startX = margin + (availW - totalW) / 2;
  const startY = margin;

  const strips = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = startX + c * (stripW + STRIP_GAP_MM);
      const y = startY + r * (stripH + STRIP_GAP_MM);
      strips.push({
        x,
        y,
        width: stripW,
        height: stripH,
        inset: mat.inset,
        // Caja interna segura donde pueden ir las figuras (respeta la reserva de Cricut + 1 mm extra)
        box: {
          left: x + mat.inset,
          top: y + mat.inset,
          right: x + stripW - mat.inset,
          bottom: y + stripH - mat.inset,
          width: stripW - 2 * mat.inset,
          height: stripH - 2 * mat.inset,
        },
      });
    }
  }
  return strips;
}

/**
 * @param {Array<{id: string, size: number, allowsHex?: boolean}>} figures  size = medida de corte (mm)
 * @param {{pageWidth: number, pageHeight: number, margin: number, gap: number, bleed: number,
 *          mode: 'grid' | 'auto', mat?: {cardWidth: number, cardHeight: number, inset: number}}} options
 */
export function layoutSheet(figures, options) {
  const matStrips = computeMatStrips(options);
  if (matStrips) {
    return layoutInStrips(figures, matStrips, options);
  }

  const box = usableBox(options);
  const { fitting, oversize } = splitFitting(figures, box, options.bleed);
  const sorted = sortLargestFirst(fitting);

  const grid = shelfLayout(sorted, box, options);
  if (options.mode !== 'auto' || sorted.length === 0) {
    return { pages: grid, stripsPerPage: null, oversize, strategy: 'grid' };
  }

  const grouped = groupedLayout(sorted, box, options);
  const better = compareLayouts(grouped.pages, grid) < 0;
  return better && grouped.usedHex
    ? { pages: grouped.pages, stripsPerPage: null, oversize, strategy: 'hex' }
    : { pages: grid, stripsPerPage: null, oversize, strategy: 'grid' };
}

function layoutInStrips(figures, stripTemplates, options) {
  if (stripTemplates.length === 0) {
    return { pages: [], stripsPerPage: [], oversize: figures.map((f) => f.id), strategy: 'grid' };
  }
  // Todas las plantillas de tira tienen el mismo tamaño; empaquetamos como mini-páginas del tamaño de 1 tira
  const firstBox = stripTemplates[0].box;
  const miniOptions = {
    pageWidth: firstBox.width,
    pageHeight: firstBox.height,
    margin: 0,
    gap: options.gap,
    bleed: options.bleed,
    mode: options.mode,
  };
  const miniResult = layoutSheet(figures, miniOptions);

  // Ahora repartimos las mini-páginas (tiras ocupadas) en hojas físicas de `stripTemplates.length` tiras cada una
  const perSheet = stripTemplates.length;
  const pages = [];
  const stripsPerPage = [];

  for (let i = 0; i < miniResult.pages.length; i += perSheet) {
    const chunk = miniResult.pages.slice(i, i + perSheet);
    const pagePlacements = [];
    const pageStrips = [];

    chunk.forEach((miniPage, idx) => {
      const tpl = stripTemplates[idx];
      const placed = miniPage.map((p) => ({
        ...p,
        cx: p.cx + tpl.box.left,
        cy: p.cy + tpl.box.top,
        stripIndex: idx,
      }));
      pagePlacements.push(...placed);
      pageStrips.push({
        index: idx,
        x: tpl.x,
        y: tpl.y,
        width: tpl.width,
        height: tpl.height,
        inset: tpl.inset,
        placements: placed,
      });
    });

    pages.push(pagePlacements);
    stripsPerPage.push(pageStrips);
  }

  return {
    pages,
    stripsPerPage,
    oversize: miniResult.oversize,
    strategy: miniResult.strategy,
  };
}

function splitFitting(figures, box, bleed) {
  const fitting = [];
  const oversize = [];
  for (const f of figures) {
    const footprint = f.size + 2 * bleed;
    if (footprint > box.width + EPS || footprint > box.height + EPS || f.size <= 0) {
      oversize.push(f.id);
    } else {
      fitting.push(f);
    }
  }
  return { fitting, oversize };
}

function sortLargestFirst(figures) {
  return figures
    .map((f, index) => ({ f, index }))
    .sort((a, b) => b.f.size - a.f.size || a.index - b.index)
    .map(({ f }) => f);
}

/** Cuántas figuras de un tamaño caben en una hoja vacía, con la estrategia indicada. */
export function capacityPerPage(size, options, hex = false) {
  const box = usableBox(options);
  const s = size + 2 * options.bleed;
  if (s > box.width + EPS || s > box.height + EPS) return 0;
  const pitch = s + options.gap;
  const perRow = (offset) => countFitting(box.width - offset, s, pitch);
  if (!hex) {
    return perRow(0) * countFitting(box.height, s, pitch);
  }
  const rows = countFitting(box.height, s, (pitch * Math.sqrt(3)) / 2);
  return Math.ceil(rows / 2) * perRow(0) + Math.floor(rows / 2) * perRow(pitch / 2);
}

function usableBox({ pageWidth, pageHeight, margin }) {
  return {
    left: margin,
    top: margin,
    right: pageWidth - margin,
    bottom: pageHeight - margin,
    width: pageWidth - 2 * margin,
    height: pageHeight - 2 * margin,
  };
}

function countFitting(length, s, pitch) {
  if (length - s < -EPS) return 0;
  return Math.floor((length - s) / pitch + EPS) + 1;
}

function shelfLayout(figs, box, { bleed, gap }) {
  const pages = [];
  let page = null;
  let x = 0;
  let rowTop = 0;
  let rowHeight = 0;

  const newPage = () => {
    page = [];
    pages.push(page);
    x = box.left;
    rowTop = box.top;
    rowHeight = 0;
  };

  for (const f of figs) {
    const s = f.size + 2 * bleed;
    if (!page) newPage();
    if (x + s > box.right + EPS) {
      rowTop += rowHeight + gap;
      x = box.left;
      rowHeight = 0;
    }
    if (rowTop + s > box.bottom + EPS) newPage();
    page.push({ id: f.id, size: f.size, footprint: s, cx: x + s / 2, cy: rowTop + s / 2 });
    x += s + gap;
    rowHeight = Math.max(rowHeight, s);
  }
  return pages;
}

function groupedLayout(figs, box, options) {
  const { bleed, gap } = options;
  const pages = [];
  let page = null;
  let nextTop = box.top;
  let usedHex = false;

  const groups = [];
  for (const f of figs) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(last.size - f.size) < EPS && last.allowsHex === (f.allowsHex !== false)) {
      last.items.push(f);
    } else {
      groups.push({ size: f.size, allowsHex: f.allowsHex !== false, items: [f] });
    }
  }

  for (const group of groups) {
    const s = group.size + 2 * bleed;
    const pitch = s + gap;
    const hex =
      group.allowsHex && capacityPerPage(group.size, options, true) > capacityPerPage(group.size, options, false);
    usedHex ||= hex;
    const rowStep = hex ? (pitch * Math.sqrt(3)) / 2 : pitch;

    let row = 0;
    let rowTop = nextTop;
    let i = 0;
    while (i < group.items.length) {
      if (!page) {
        page = [];
        pages.push(page);
        rowTop = box.top;
      }
      if (row > 0) rowTop += rowStep;
      if (rowTop + s > box.bottom + EPS) {
        page = [];
        pages.push(page);
        rowTop = box.top;
        row = 0;
      }
      const offset = hex && row % 2 === 1 ? pitch / 2 : 0;
      const n = countFitting(box.width - offset, s, pitch);
      for (let k = 0; k < n && i < group.items.length; k++, i++) {
        const f = group.items[i];
        page.push({
          id: f.id,
          size: f.size,
          footprint: s,
          cx: box.left + offset + k * pitch + s / 2,
          cy: rowTop + s / 2,
        });
      }
      row++;
    }
    nextTop = rowTop + s + gap;
  }
  return { pages, usedHex };
}

function compareLayouts(a, b) {
  if (a.length !== b.length) return a.length - b.length;
  return lastBottom(a) - lastBottom(b);
}

function lastBottom(pages) {
  const last = pages[pages.length - 1] ?? [];
  return last.reduce((max, p) => Math.max(max, p.cy + p.footprint / 2), 0);
}