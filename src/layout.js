// Acomodo de figuras en hojas. Todas las medidas en milímetros, origen arriba a la izquierda.
//
// Cada figura ocupa un cuadrado de lado `size + 2 * bleed` (su "huella").
// Entre huellas se deja `gap`. Todo debe quedar dentro de los márgenes.

const EPS = 1e-6;

/**
 * @param {Array<{id: string, size: number, allowsHex?: boolean}>} figures  size = medida de corte (mm)
 * @param {{pageWidth: number, pageHeight: number, margin: number, gap: number, bleed: number,
 *          mode: 'grid' | 'auto'}} options
 * @returns {{pages: Array<Array<{id: string, size: number, footprint: number, cx: number, cy: number}>>,
 *            oversize: string[], strategy: 'grid' | 'hex'}}
 */
export function layoutSheet(figures, options) {
  const box = usableBox(options);
  const fitting = [];
  const oversize = [];

  for (const f of figures) {
    const footprint = f.size + 2 * options.bleed;
    if (footprint > box.width + EPS || footprint > box.height + EPS || f.size <= 0) {
      oversize.push(f.id);
    } else {
      fitting.push(f);
    }
  }

  // Orden estable de mayor a menor: las figuras grandes primero aprovechan mejor la hoja.
  const sorted = fitting
    .map((f, index) => ({ f, index }))
    .sort((a, b) => b.f.size - a.f.size || a.index - b.index)
    .map(({ f }) => f);

  const grid = shelfLayout(sorted, box, options);
  if (options.mode !== 'auto' || sorted.length === 0) {
    return { pages: grid, oversize, strategy: 'grid' };
  }

  const grouped = groupedLayout(sorted, box, options);
  const better = compareLayouts(grouped.pages, grid) < 0;
  return better && grouped.usedHex
    ? { pages: grouped.pages, oversize, strategy: 'hex' }
    : { pages: grid, oversize, strategy: 'grid' };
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

/** Cuántas piezas de tamaño `s` separadas `pitch` caben en `length`. */
function countFitting(length, s, pitch) {
  if (length - s < -EPS) return 0;
  return Math.floor((length - s) / pitch + EPS) + 1;
}

/** Cuadrícula por filas: llena de izquierda a derecha; admite tamaños mezclados. */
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

/**
 * Agrupa por tamaño y, para cada grupo de círculos, usa tresbolillo si en una hoja
 * caben más que en cuadrícula. Cada grupo empieza en una fila nueva.
 */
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

/** Negativo si `a` usa menos papel que `b`. */
function compareLayouts(a, b) {
  if (a.length !== b.length) return a.length - b.length;
  return lastBottom(a) - lastBottom(b);
}

function lastBottom(pages) {
  const last = pages[pages.length - 1] ?? [];
  return last.reduce((max, p) => Math.max(max, p.cy + p.footprint / 2), 0);
}
