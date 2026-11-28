// Editor interactivo: arrastrar para mover, rueda o pellizco para zoom.

import { SHAPES } from './shapes.js';
import { drawImage, pixelScale } from './render.js';

export const MIN_ZOOM = 0.3;
export const MAX_ZOOM = 10;

// Proporción del lienzo que ocupa la figura; el resto deja ver qué queda fuera.
const FIGURE_RATIO = 0.72;

/**
 * Mantiene la figura cubierta por la foto cuando el zoom lo permite (zoom ≥ 1).
 * Con zoom < 1 la foto es más chica que la figura y se deja mover dentro de ella.
 * La rotación no afecta: el círculo visible, medido en px de la foto, no cambia al girar.
 */
export function clampView(item) {
  const r = Math.min(item.width, item.height) / (2 * item.view.zoom);
  const clampAxis = (value, length) => {
    const lo = Math.min(r, length - r);
    const hi = Math.max(r, length - r);
    return Math.min(hi, Math.max(lo, value));
  };
  item.view.cx = clampAxis(item.view.cx, item.width);
  item.view.cy = clampAxis(item.view.cy, item.height);
}

export class CropEditor {
  constructor(canvas, { onChange }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onChange = onChange;
    this.item = null;
    this.overlay = { safeMm: 2, bleedMm: 0 };
    this.pointers = new Map();
    this.cssSize = 0;

    canvas.addEventListener('pointerdown', (e) => this.#onPointerDown(e));
    canvas.addEventListener('pointermove', (e) => this.#onPointerMove(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      canvas.addEventListener(type, (e) => this.pointers.delete(e.pointerId));
    }
    canvas.addEventListener('wheel', (e) => this.#onWheel(e), { passive: false });
    canvas.addEventListener('keydown', (e) => this.#onKey(e));

    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
  }

  setItem(item) {
    this.item = item;
    this.draw();
  }

  setOverlay(overlay) {
    Object.assign(this.overlay, overlay);
    this.draw();
  }

  get figurePx() {
    return this.cssSize * FIGURE_RATIO;
  }

  resize() {
    const size = Math.floor(Math.min(this.canvas.parentElement.clientWidth, 520));
    if (size <= 0 || size === this.cssSize) return;
    const dpr = window.devicePixelRatio || 1;
    this.cssSize = size;
    this.canvas.width = Math.round(size * dpr);
    this.canvas.height = Math.round(size * dpr);
    this.canvas.style.width = `${size}px`;
    this.canvas.style.height = `${size}px`;
    this.draw();
  }

  draw() {
    const { ctx, cssSize: S, item } = this;
    if (!S) return;
    const dpr = this.canvas.width / S;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, S, S);

    const style = getComputedStyle(this.canvas);
    ctx.fillStyle = style.getPropertyValue('--editor-bg').trim() || '#2b2e35';
    ctx.fillRect(0, 0, S, S);

    if (!item) {
      ctx.fillStyle = style.getPropertyValue('--editor-text').trim() || '#c8ccd4';
      ctx.font = '15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Sube una imagen para empezar', S / 2, S / 2);
      return;
    }

    const shape = SHAPES[item.shape];
    const D = this.figurePx;
    const c = S / 2;
    const at = (d) => [c - d / 2, c - d / 2, d, d];

    ctx.beginPath();
    shape.canvasPath(ctx, ...at(D));
    ctx.fillStyle = item.background;
    ctx.fill();

    drawImage(ctx, item, c, c, D);

    // Velo sobre lo que queda fuera de la línea de corte.
    ctx.beginPath();
    ctx.rect(0, 0, S, S);
    shape.canvasPath(ctx, ...at(D));
    ctx.fillStyle = 'rgba(12, 14, 18, 0.62)';
    ctx.fill('evenodd');

    const { safeMm, bleedMm } = this.overlay;
    const mmToCss = D / item.sizeMm;

    if (bleedMm > 0) {
      ctx.beginPath();
      shape.canvasPath(ctx, ...at(D + 2 * bleedMm * mmToCss));
      ctx.setLineDash([2, 4]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.stroke();
    }

    const safeD = D - 2 * safeMm * mmToCss;
    if (safeMm > 0 && safeD > 0) {
      ctx.beginPath();
      shape.canvasPath(ctx, ...at(safeD));
      ctx.setLineDash([7, 6]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.stroke();
    }

    ctx.beginPath();
    shape.canvasPath(ctx, ...at(D));
    ctx.setLineDash([]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = style.getPropertyValue('--cut-line').trim() || '#ff3d7f';
    ctx.stroke();
  }

  pan(dx, dy) {
    const { item } = this;
    if (!item) return;
    const k = pixelScale(item, this.figurePx);
    const t = (item.view.rotation * Math.PI) / 180;
    // Deshace rotación y espejo para pasar el desplazamiento de pantalla a px de la foto.
    let ix = (dx * Math.cos(t) + dy * Math.sin(t)) / k;
    const iy = (-dx * Math.sin(t) + dy * Math.cos(t)) / k;
    if (item.view.flipX) ix = -ix;
    item.view.cx -= ix;
    item.view.cy -= iy;
    this.#changed();
  }

  zoomBy(factor) {
    const { item } = this;
    if (!item) return;
    item.view.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, item.view.zoom * factor));
    this.#changed();
  }

  #changed() {
    clampView(this.item);
    this.draw();
    this.onChange(this.item);
  }

  #onPointerDown(e) {
    if (!this.item) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  #onPointerMove(e) {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };

    if (this.pointers.size === 1) {
      this.pan(next.x - prev.x, next.y - prev.y);
    } else if (this.pointers.size === 2) {
      const other = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)[1];
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      if (before > 0) this.zoomBy(after / before);
    }
    this.pointers.set(e.pointerId, next);
  }

  #onWheel(e) {
    if (!this.item) return;
    e.preventDefault();
    this.zoomBy(Math.exp(-e.deltaY * 0.0015));
  }

  #onKey(e) {
    if (!this.item) return;
    const step = e.shiftKey ? 10 : 2;
    const actions = {
      ArrowLeft: () => this.pan(-step, 0),
      ArrowRight: () => this.pan(step, 0),
      ArrowUp: () => this.pan(0, -step),
      ArrowDown: () => this.pan(0, step),
      '+': () => this.zoomBy(1.05),
      '=': () => this.zoomBy(1.05),
      '-': () => this.zoomBy(1 / 1.05),
    };
    const action = actions[e.key];
    if (action) {
      e.preventDefault();
      action();
    }
  }
}
