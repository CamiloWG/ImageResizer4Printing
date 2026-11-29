// Genera el archivo SVG de corte en puntos a 72 DPI + dimensiones en pulgadas.
// Esto garantiza escala 100 % idéntica tanto al imprimir en navegador como al subir a Cricut Design Space.

import { PT_PER_MM, MM_PER_INCH } from './units.js';

function fmt(n, decimals = 3) {
  return Number(n.toFixed(decimals)).toString();
}

/**
 * @param {{cutArea: {left: number, top: number, width: number, height: number}}} strip
 * @param {Array<{cx: number, cy: number, cut: number, shape: {svgElement: Function}}>} placements
 * @returns {string}
 */
export function createStripSvg(strip, placements) {
  const { left: originX, top: originY, width: wMm, height: hMm } = strip.cutArea;

  const wIn = wMm / MM_PER_INCH;
  const hIn = hMm / MM_PER_INCH;
  const wPt = wMm * PT_PER_MM;
  const hPt = hMm * PT_PER_MM;

  const shapesSvg = placements
    .map((p) => {
      const cxPt = (p.cx - originX) * PT_PER_MM;
      const cyPt = (p.cy - originY) * PT_PER_MM;
      const cutPt = p.cut * PT_PER_MM;
      return p.shape.svgElement(cxPt, cyPt, cutPt, cutPt);
    })
    .join('\n    ');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(wIn, 4)}in" height="${fmt(hIn, 4)}in" viewBox="0 0 ${fmt(wPt)} ${fmt(hPt)}">`,
    '  <!-- IMPORTANTE EN DESIGN SPACE: -->',
    '  <!-- 1. Verifica arriba que mida ' + `${fmt(wMm / 10, 2)} x ${fmt(hMm / 10, 2)} cm` + ' -->',
    '  <!-- 2. NO ocultes el rectángulo azul (déjalo en Corte básico o cámbialo a Pluma) -->',
    '  <!-- 3. Selecciona todo y pulsa "Adjuntar" (Attach) antes de darle a "Hacerlo" -->',
    '  <g id="marco-anclaje">',
    `    <rect x="0" y="0" width="${fmt(wPt)}" height="${fmt(hPt)}" fill="none" stroke="#0070f3" stroke-width="0.75" />`,
    '  </g>',
    '  <g id="lineas-de-corte">',
    `    ${shapesSvg}`,
    '  </g>',
    '</svg>',
    '',
  ].join('\n');
}