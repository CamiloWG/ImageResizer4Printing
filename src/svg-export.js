// Genera el archivo SVG de corte sincronizado con una tira del PDF para Cricut Joy.

function fmt(n) {
  return Number(n.toFixed(3)).toString();
}

/**
 * @param {object} strip  Tira calculada: { x, y, width, height, inset } en mm sobre la hoja
 * @param {Array<{cx: number, cy: number, cut: number, shape: {svgElement: Function}}>} placements
 * @returns {string} Contenido del archivo .svg
 */
export function createStripSvg(strip, placements) {
  // Tamaño exacto del área cortable (la tarjeta menos los 3.175 mm por lado que reserva Cricut).
  const cutAreaW = strip.width - 2 * strip.inset;
  const cutAreaH = strip.height - 2 * strip.inset;
  const originX = strip.x + strip.inset;
  const originY = strip.y + strip.inset;

  const shapesSvg = placements
    .map((p) => p.shape.svgElement(p.cx - originX, p.cy - originY, p.cut, p.cut))
    .join('\n    ');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(cutAreaW)}mm" height="${fmt(cutAreaH)}mm" viewBox="0 0 ${fmt(cutAreaW)} ${fmt(cutAreaH)}">`,
    '  <!-- 1. Selecciona todo y haz clic en "Adjuntar" (Attach) en Design Space -->',
    '  <!-- 2. Oculta o cambia a "Dibujar" el rectángulo guía azul antes de cortar (o déjalo si usas plantilla/jig) -->',
    '  <g id="marco-anclaje">',
    `    <rect x="0" y="0" width="${fmt(cutAreaW)}" height="${fmt(cutAreaH)}" fill="none" stroke="#0070f3" stroke-width="0.3" />`,
    '  </g>',
    '  <g id="lineas-de-corte">',
    `    ${shapesSvg}`,
    '  </g>',
    '</svg>',
    '',
  ].join('\n');
}