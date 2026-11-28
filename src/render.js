// Dibuja una figura (imagen + encuadre) en un canvas.
//
// Modelo de encuadre (item.view), independiente de la resolución de salida:
//   cx, cy   punto de la foto (en píxeles de la foto) que queda en el centro de la figura
//   zoom     1 = el lado corto de la foto llena exactamente la figura
//   rotation grados, sentido horario
//   flipX    espejo horizontal

import { SHAPES } from './shapes.js';
import { mmToPx, EXPORT_DPI } from './units.js';

/** Escala en px de salida por px de foto, para una figura de `cutPx` de diámetro. */
export function pixelScale(item, cutPx) {
  return (cutPx * item.view.zoom) / Math.min(item.width, item.height);
}

/** Dibuja la foto con su encuadre, centrada en (centerX, centerY). No recorta. */
export function drawImage(ctx, item, centerX, centerY, cutPx) {
  const { view } = item;
  const k = pixelScale(item, cutPx);
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate((view.rotation * Math.PI) / 180);
  ctx.scale(view.flipX ? -k : k, k);
  ctx.translate(-view.cx, -view.cy);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(item.bitmap, 0, 0);
  ctx.restore();
}

/** true si la foto cubre toda la figura (no queda fondo visible dentro de la línea de corte). */
export function coversFigure(item) {
  const r = Math.min(item.width, item.height) / (2 * item.view.zoom);
  const { cx, cy } = item.view;
  const tolerance = 0.5;
  return (
    cx - r >= -tolerance &&
    cy - r >= -tolerance &&
    cx + r <= item.width + tolerance &&
    cy + r <= item.height + tolerance
  );
}

/**
 * @param {object} item
 * @param {{outerPx: number, cutPx: number, clip: boolean}} spec
 *   outerPx  lado del canvas; incluye el sangrado si lo hay
 *   cutPx    medida de corte en px (≤ outerPx)
 *   clip     true = recorta a la figura con fondo transparente fuera de ella
 */
export function renderFigure(item, { outerPx, cutPx, clip }) {
  const shape = SHAPES[item.shape];
  const canvas = document.createElement('canvas');
  canvas.width = outerPx;
  canvas.height = outerPx;
  const ctx = canvas.getContext('2d');
  if (clip) {
    ctx.beginPath();
    shape.canvasPath(ctx, 0, 0, outerPx, outerPx);
    ctx.clip();
  }
  ctx.fillStyle = item.background;
  ctx.fillRect(0, 0, outerPx, outerPx);
  if (outerPx > cutPx && coversFigure(item)) {
    // Sangrado: si la foto termina justo en la línea de corte, fuera de ella quedaría el fondo.
    // Una copia ligeramente ampliada debajo extiende la orilla de la foto hacia el sangrado.
    drawImage(ctx, item, outerPx / 2, outerPx / 2, outerPx);
  }
  drawImage(ctx, item, outerPx / 2, outerPx / 2, cutPx);
  return canvas;
}

/** PNG para Print Then Cut: el borde de la imagen es la línea de corte, sin sangrado. */
export function renderForPng(item, dpi = EXPORT_DPI) {
  const px = Math.round(mmToPx(item.sizeMm, dpi));
  return renderFigure(item, { outerPx: px, cutPx: px, clip: true });
}

/** Imagen cuadrada para el PDF: incluye el sangrado; el PDF la recorta con el contorno. */
export function renderForPdf(item, bleedMm, dpi = EXPORT_DPI) {
  const outerMm = item.sizeMm + 2 * bleedMm;
  const outerPx = Math.round(mmToPx(outerMm, dpi));
  const cutPx = (outerPx * item.sizeMm) / outerMm;
  return renderFigure(item, { outerPx, cutPx, clip: false });
}

export function renderThumbnail(item, px = 160) {
  return renderFigure(item, { outerPx: px, cutPx: px, clip: true });
}

export function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No se pudo generar la imagen'))), type, quality);
  });
}
