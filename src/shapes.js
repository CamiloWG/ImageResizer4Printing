// Figuras de recorte. Cada figura sabe dibujar su contorno en Canvas y en PDF.
// Para agregar una figura nueva (cuadrado, corazón…) basta con añadir una entrada aquí.

// Constante para aproximar un cuarto de círculo con una curva Bézier cúbica.
const KAPPA = 0.5522847498307936;

function fmt(n) {
  return Number(n.toFixed(3)).toString();
}

export const SHAPES = {
  circle: {
    label: 'Círculo',
    // El tresbolillo (filas desplazadas) solo es válido para figuras circulares.
    allowsHexPacking: true,

    /** Agrega el contorno como subtrazo nuevo. No llama a beginPath: eso lo decide quien dibuja. */
    canvasPath(ctx, x, y, w, h) {
      ctx.moveTo(x + w, y + h / 2);
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.closePath();
    },

    /** Contorno en operadores PDF. (cx, cy) es el centro en puntos, origen abajo a la izquierda. */
    pdfPath(cx, cy, w, h) {
      const rx = w / 2;
      const ry = h / 2;
      const kx = rx * KAPPA;
      const ky = ry * KAPPA;
      return [
        `${fmt(cx + rx)} ${fmt(cy)} m`,
        `${fmt(cx + rx)} ${fmt(cy + ky)} ${fmt(cx + kx)} ${fmt(cy + ry)} ${fmt(cx)} ${fmt(cy + ry)} c`,
        `${fmt(cx - kx)} ${fmt(cy + ry)} ${fmt(cx - rx)} ${fmt(cy + ky)} ${fmt(cx - rx)} ${fmt(cy)} c`,
        `${fmt(cx - rx)} ${fmt(cy - ky)} ${fmt(cx - kx)} ${fmt(cy - ry)} ${fmt(cx)} ${fmt(cy - ry)} c`,
        `${fmt(cx + kx)} ${fmt(cy - ry)} ${fmt(cx + rx)} ${fmt(cy - ky)} ${fmt(cx + rx)} ${fmt(cy)} c`,
        'h',
      ].join('\n');
    },
    /** Elemento SVG de corte. Recibe coordenadas y medidas en las unidades del viewBox (pt). */
    svgElement(cx, cy, w, h) {
      return `<ellipse cx="${fmt(cx)}" cy="${fmt(cy)}" rx="${fmt(w / 2)}" ry="${fmt(h / 2)}" fill="none" stroke="#ff3d7f" stroke-width="0.75" />`;
    },
  },
};



export const DEFAULT_SHAPE = 'circle';
