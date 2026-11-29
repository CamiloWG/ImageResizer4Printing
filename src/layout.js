// Acomodo de figuras en hojas completas, en recuadros individuales (1 a 1) o en tiras de tapete.
// Todas las medidas en milímetros, origen arriba a la izquierda.

const EPS = 1e-6;
const STRIP_GAP_MM = 4;
const DESIGN_SPACE_LIMIT_EPS_MM = 0.25;

/**
 * Calcula las medidas del recuadro físico individual (`size`) y del área SVG (`cutAreaSize`)
 * para cortar una sola figura en el tapete de Cricut Joy pegando su esquina en (0,0).
 * Devuelve `null` si la figura excede el ancho máximo cortable del tapete.
 */
export function computeTileSpec(cutMm, bleedMm, mat) {
  if (!mat || cutMm <= 0) return null;
  const inset = mat.inset ?? 0;
  // Al menos 5 mm por lado para dejar margen blanco cómodo y separar los micro-pines de la figura.
  const idealPad = Math.max(5, bleedMm + 2);
  const minPad = Math.max(inset + 1, bleedMm + 0.5);
  const maxCard = (mat.maxCardWidth ?? Infinity) - DESIGN_SPACE_LIMIT_EPS_MM;

  if (cutMm + 2 * minPad > maxCard + EPS) return null;
  const pad = Math.min(idealPad, (maxCard - cutMm) / 2);
  const tileSize = cutMm + 2 * pad;

  return {
    size: tileSize,
    pad,
    inset,
    cutAreaSize: tileSize - 2 * inset,
  };
}

/** Calcula las tiras de tapete que caben por hoja en el modo por tiras. */
export function computeMatStrips({ pageWidth, pageHeight, margin, mat }) {
  if (!mat || mat.mode !== 'strip') return null;
  const availW = pageWidth - 2 * margin;
  const availH = pageHeight - 2 * margin;

  const stripW = Math.min(mat.cardWidth, availW);
  const stripH = Math.min(mat.cardHeight, availH);
  const cutW = stripW - 2 * mat.inset - DESIGN_SPACE_LIMIT_EPS_MM;
  const cutH = stripH - 2 * mat.inset - DESIGN_SPACE_LIMIT_EPS_MM;
  if (cutW <= 0 || cutH <= 0) return [];

  const cols = Math.max(1, Math.floor((availW + STRIP_GAP_MM + EPS) / (stripW + STRIP_GAP_MM)));
  const rows = Math.max(1, Math.floor((availH + STRIP_GAP_MM + EPS) / (stripH + STRIP_GAP_MM)));

  const strips = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = margin + c * (stripW + STRIP_GAP_MM);
      const y = margin + r * (stripH + STRIP_GAP_MM);
      const cutArea = {
        left: x + mat.inset,
        top: y + mat.inset,
        right: x + mat.inset + cutW,
        bottom: y + mat.inset + cutH,
        width: cutW,
        height: cutH,
      };
      strips.push({
        x,
        y,
        width: stripW,
        height: stripH,
        inset: mat.inset,
        box: cutArea,
      });
    }
  }
  return strips;
}

/**
 * @param {Array<{id: string, size: number, allowsHex?: boolean}>} figures  size = medida de corte (mm)
 * @param {{pageWidth: number, pageHeight: number, margin: number, gap: number, bleed: number,
 *          mode: 'grid' | 'auto', mat?: object}} options
 */
export function layoutSheet(figures, options) {
  if (options.mat?.mode === 'tile') {
    return layoutInTiles(figures, options);
  }
  if (options.mat?.mode === 'strip') {
    const matStrips = computeMatStrips(options);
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
    : { pages: grouped.pages, stripsPerPage: null, oversize, strategy: 'grid' };
}

/**
 * Modo recuadro individual (1 a 1): cada imagen ocupa un cuadrado `tile.size` en cuadrícula
 * para poder recortarse en línea recta sin invadir recuadros vecinos.
 */
function layoutInTiles(figures, options) {
  const box = usableBox(options);
  const fitting = [];
  const oversize = [];
  const specById = new Map();

  for (const f of figures) {
    const spec = computeTileSpec(f.size, options.bleed, options.mat);
    if (!spec || spec.size > box.width + EPS || spec.size > box.height + EPS) {
      oversize.push(f.id);
    } else {
      specById.set(f.id, { origSize: f.size, spec });
      fitting.push({ id: f.id, size: spec.size, allowsHex: false });
    }
  }

  const sorted = sortLargestFirst(fitting);
  const rawPages = shelfLayout(sorted, box, { bleed: 0, gap: options.gap });

  const pages = rawPages.map((page) =>
    page.map((p) => {
      const { origSize, spec } = specById.get(p.id);
      return {
        id: p.id,
        size: origSize,
        footprint: origSize + 2 * options.bleed,
        cx: p.cx,
        cy: p.cy,
        tile: spec,
      };
    }),
  );

  return { pages, stripsPerPage: null, oversize, strategy: 'grid' };
}

function layoutInStrips(figures, stripTemplates, options) {
  if (!stripTemplates || stripTemplates.length === 0) {
    return { pages: [], stripsPerPage: [], oversize: figures.map((f) => f.id), strategy: 'grid' };
  }
  const firstBox = stripTemplates[0].box;
  const miniResult = layoutSheet(figures, {
    pageWidth: firstBox.width,
    pageHeight: firstBox.height,
    margin: 0,
    gap: options.gap,
    bleed: options.bleed,
    mode: options.mode,
  });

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
        cutArea: tpl.box,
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