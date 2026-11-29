// Genera archivos SVG de corte como un único <path> combinado (Compound Path) a 72 DPI.
// Garantiza que Cricut Design Space mantenga el tamaño exacto y no reordene las piezas.

import { PT_PER_MM, MM_PER_INCH } from './units.js';

function fmt(n, decimals = 3) {
  return Number(n.toFixed(decimals)).toString();
}

function cornerPinPath(x, y, size) {
  return `M ${fmt(x)} ${fmt(y)} L ${fmt(x + size)} ${fmt(y)} L ${fmt(x + size)} ${fmt(y + size)} L ${fmt(x)} ${fmt(y + size)} Z`;
}

function buildCompoundSvg(wMm, hMm, shapeSubpaths) {
  const wIn = wMm / MM_PER_INCH;
  const hIn = hMm / MM_PER_INCH;
  const wPt = wMm * PT_PER_MM;
  const hPt = hMm * PT_PER_MM;
  // Dos micro-pines de 0.5 mm en esquinas opuestas fijan la caja delimitadora en Design Space.
  const pinPt = 0.5 * PT_PER_MM;

  const subpaths = [
    cornerPinPath(0, 0, pinPt),
    cornerPinPath(wPt - pinPt, hPt - pinPt, pinPt),
    ...shapeSubpaths,
  ];

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(wIn, 4)}in" height="${fmt(hIn, 4)}in" viewBox="0 0 ${fmt(wPt)} ${fmt(hPt)}">`,
    `  <!-- Medida exacta en Design Space: ${fmt(wMm / 10, 2)} x ${fmt(hMm / 10, 2)} cm (${fmt(wIn, 2)} x ${fmt(hIn, 2)} in) -->`,
    `  <path fill="#ff3d7f" stroke="none" d="${subpaths.join(' ')}" />`,
    '</svg>',
    '',
  ].join('\n');
}

/**
 * Genera el SVG de corte para un recuadro individual (modo 1 a 1).
 * El centro de la figura coincide al 100 % con el centro del recuadro pegado en (0,0) del tapete.
 *
 * @param {{tile: {cutAreaSize: number}, cut: number, shape: {svgPath: Function}}} params
 * @returns {string}
 */
export function createTileSvg({ tile, cut, shape }) {
  const wMm = tile.cutAreaSize;
  const centerPt = (wMm * PT_PER_MM) / 2;
  const cutPt = cut * PT_PER_MM;
  return buildCompoundSvg(wMm, wMm, [shape.svgPath(centerPt, centerPt, cutPt, cutPt)]);
}

/**
 * Genera el SVG de corte para una tira completa con varias figuras.
 *
 * @param {object} strip
 * @param {Array<{cx: number, cy: number, cut: number, shape: {svgPath: Function}}>} placements
 * @returns {string}
 */
export function createStripSvg(strip, placements) {
  const cutArea = strip.cutArea ?? {
    left: strip.x + strip.inset,
    top: strip.y + strip.inset,
    width: strip.width - 2 * strip.inset - 0.25,
    height: strip.height - 2 * strip.inset - 0.25,
  };
  const { left: originX, top: originY, width: wMm, height: hMm } = cutArea;

  const shapes = placements.map((p) => {
    const cxPt = (p.cx - originX) * PT_PER_MM;
    const cyPt = (p.cy - originY) * PT_PER_MM;
    const cutPt = p.cut * PT_PER_MM;
    return p.shape.svgPath(cxPt, cyPt, cutPt, cutPt);
  });

  return buildCompoundSvg(wMm, hMm, shapes);
}