// Figuras de recorte. Cada figura sabe dibujar su contorno en Canvas, PDF y SVG.

const KAPPA = 0.5522847498307936;

function fmt(n) {
  return Number(n.toFixed(3)).toString();
}

export const SHAPES = {
  circle: {
    label: 'Círculo',
    allowsHexPacking: true,

    /** Agrega el contorno como subtrazo nuevo en Canvas. */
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

    /** Subtrazo SVG en curvas Bézier cúbicas. (cx, cy) es el centro en puntos del viewBox. */
    svgPath(cx, cy, w, h) {
      const rx = w / 2;
      const ry = h / 2;
      const kx = rx * KAPPA;
      const ky = ry * KAPPA;
      return [
        `M ${fmt(cx + rx)} ${fmt(cy)}`,
        `C ${fmt(cx + rx)} ${fmt(cy + ky)} ${fmt(cx + kx)} ${fmt(cy + ry)} ${fmt(cx)} ${fmt(cy + ry)}`,
        `C ${fmt(cx - kx)} ${fmt(cy + ry)} ${fmt(cx - rx)} ${fmt(cy + ky)} ${fmt(cx - rx)} ${fmt(cy)}`,
        `C ${fmt(cx - rx)} ${fmt(cy - ky)} ${fmt(cx - kx)} ${fmt(cy - ry)} ${fmt(cx)} ${fmt(cy - ry)}`,
        `C ${fmt(cx + kx)} ${fmt(cy - ry)} ${fmt(cx + rx)} ${fmt(cy - ky)} ${fmt(cx + rx)} ${fmt(cy)}`,
        'Z',
      ].join(' ');
    },
  },
};

export const DEFAULT_SHAPE = 'circle';