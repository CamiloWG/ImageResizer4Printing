import { CropEditor, clampView, MIN_ZOOM, MAX_ZOOM } from './editor.js';
import { layoutSheet, computeTileSpec } from './layout.js';
import { createSheetPdf } from './pdf.js';
import { setPngDpi } from './png-dpi.js';
import { renderForPng, renderForPdf, renderThumbnail, canvasToBlob } from './render.js';
import { SHAPES, DEFAULT_SHAPE } from './shapes.js';
import { createStripSvg, createTileSvg } from './svg-export.js';
import { PAPER_SIZES, CRICUT_MATS, EXPORT_DPI, mmToInches, mmToPx, effectiveDpi } from './units.js';

const STORAGE_KEY = 'recorte-cricut:ajustes:v1';
const SIZE_PRESETS_CM = [2.5, 3, 4, 5, 6, 7, 8, 10];
const MIN_MARGIN_FOR_BAR_MM = 7;
const DPI_GOOD = 240;
const DPI_OK = 150;

const DEFAULTS = {
  sheet: {
    paper: 'letter',
    mat: 'none',
    marginMm: 10,
    gapMm: 3,
    bleedMm: 0,
    mode: 'auto',
    cutGuide: false,
    imageBox: false,
    verificationBar: true,
  },
  safeMm: 2,
  lastSizeMm: 50,
};

const state = { items: [], selectedId: null, ...loadSettings() };

const $ = (id) => document.getElementById(id);
const els = {
  fileInput: $('file-input'),
  dropzone: $('dropzone'),
  list: $('item-list'),
  emptyList: $('empty-list'),
  downloadAllPng: $('download-all-png'),
  editorCanvas: $('editor'),
  controls: $('editor-controls'),
  sizeCm: $('size-cm'),
  sizeIn: $('size-in'),
  sizeChips: $('size-chips'),
  applySizeAll: $('apply-size-all'),
  zoom: $('zoom'),
  rotation: $('rotation'),
  rotationOut: $('rotation-out'),
  rotLeft: $('rot-left'),
  rotRight: $('rot-right'),
  flip: $('flip'),
  resetView: $('reset-view'),
  background: $('background'),
  safeMm: $('safe-mm'),
  quality: $('quality'),
  downloadPng: $('download-png'),
  sheetForm: $('sheet-form'),
  mat: $('mat'),
  paper: $('paper'),
  margin: $('margin'),
  gap: $('gap'),
  bleed: $('bleed'),
  mode: $('mode'),
  cutGuide: $('cut-guide'),
  imageBox: $('image-box'),
  verificationBar: $('verification-bar'),
  summary: $('sheet-summary'),
  preview: $('sheet-preview'),
  downloadPdf: $('download-pdf'),
  downloadSvg: $('download-svg'),
  toast: $('toast'),
};

const editor = new CropEditor(els.editorCanvas, {
  onChange: (item) => {
    syncEditorControls(item);
    markThumbnailDirty(item);
  },
});

/* ---------- Ajustes persistentes ---------- */

function loadSettings() {
  const fresh = structuredClone(DEFAULTS);
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!parsed) return fresh;
    const sheet = { ...fresh.sheet, ...parsed.sheet };
    if (!PAPER_SIZES[sheet.paper]) sheet.paper = fresh.sheet.paper;
    if (!CRICUT_MATS[sheet.mat]) sheet.mat = fresh.sheet.mat;
    if (!['auto', 'grid'].includes(sheet.mode)) sheet.mode = fresh.sheet.mode;
    sheet.marginMm = toNumber(sheet.marginMm, fresh.sheet.marginMm, 0, 40);
    sheet.gapMm = toNumber(sheet.gapMm, fresh.sheet.gapMm, 0, 30);
    sheet.bleedMm = toNumber(sheet.bleedMm, fresh.sheet.bleedMm, 0, 5);
    sheet.cutGuide = sheet.cutGuide === true;
    sheet.imageBox = sheet.imageBox === true;
    sheet.verificationBar = sheet.verificationBar !== false;
    return {
      sheet,
      safeMm: toNumber(parsed.safeMm, fresh.safeMm, 0, 10),
      lastSizeMm: toNumber(parsed.lastSizeMm, fresh.lastSizeMm, 5, 600),
    };
  } catch {
    return fresh;
  }
}

function saveSettings() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ sheet: state.sheet, safeMm: state.safeMm, lastSizeMm: state.lastSizeMm }),
    );
  } catch {
    /* almacenamiento no disponible */
  }
}

/* ---------- Utilidades ---------- */

function toNumber(value, fallback, min, max) {
  const n = typeof value === 'number' ? value : parseFloat(String(value).replace(',', '.'));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function formatNumber(n, decimals = 2) {
  return Number(n.toFixed(decimals)).toLocaleString('es-MX', { maximumFractionDigits: decimals });
}

function cmLabel(mm) {
  return `${formatNumber(mm / 10)} cm`;
}

function fileSafe(name) {
  return (
    name
      .replace(/\.[^.]+$/, '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\w-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'imagen'
  );
}

function timestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

let toastTimer;
function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 5000);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const selectedItem = () => state.items.find((i) => i.id === state.selectedId) ?? null;
const itemById = (id) => state.items.find((i) => i.id === id);

/* ---------- Carga de imágenes ---------- */

async function loadBitmap(file) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      /* se intenta con <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function initialView(width, height) {
  return { cx: width / 2, cy: height / 2, zoom: 1, rotation: 0, flipX: false };
}

async function addFiles(fileList) {
  const files = [...fileList].filter(
    (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(f.name),
  );
  if (!files.length) return;

  let firstNew = null;
  const failed = [];
  for (const file of files) {
    try {
      const bitmap = await loadBitmap(file);
      const width = bitmap.naturalWidth || bitmap.width;
      const height = bitmap.naturalHeight || bitmap.height;
      if (!width || !height) throw new Error('Imagen vacía');
      const item = {
        id: newId(),
        name: file.name,
        bitmap,
        width,
        height,
        shape: DEFAULT_SHAPE,
        sizeMm: state.lastSizeMm,
        copies: 1,
        background: '#ffffff',
        view: initialView(width, height),
        thumbUrl: null,
      };
      state.items.push(item);
      await refreshThumbnail(item);
      firstNew ??= item;
    } catch (err) {
      console.error(err);
      failed.push(file.name);
    }
  }

  if (failed.length) {
    toast(
      `No se pudo abrir: ${failed.join(', ')}. Si es una foto HEIC de iPhone, conviértela a JPG o PNG y vuelve a intentarlo.`,
    );
  }
  if (firstNew) state.selectedId = firstNew.id;
  renderList();
  refreshEditor();
  updateSheet();
}

function removeItem(id) {
  const index = state.items.findIndex((i) => i.id === id);
  if (index < 0) return;
  const [item] = state.items.splice(index, 1);
  if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
  item.bitmap.close?.();
  if (state.selectedId === id) {
    state.selectedId = (state.items[index] ?? state.items[index - 1])?.id ?? null;
  }
  renderList();
  refreshEditor();
  updateSheet();
}

/* ---------- Miniaturas ---------- */

async function refreshThumbnail(item) {
  const blob = await canvasToBlob(renderThumbnail(item), 'image/png');
  const old = item.thumbUrl;
  item.thumbUrl = URL.createObjectURL(blob);
  return old;
}

const dirtyThumbnails = new Set();
let thumbTimer;
function markThumbnailDirty(item) {
  dirtyThumbnails.add(item);
  clearTimeout(thumbTimer);
  thumbTimer = setTimeout(flushThumbnails, 250);
}

async function flushThumbnails() {
  const items = [...dirtyThumbnails].filter((i) => state.items.includes(i));
  dirtyThumbnails.clear();
  const oldUrls = [];
  for (const item of items) {
    oldUrls.push(await refreshThumbnail(item));
    const img = els.list.querySelector(`[data-id="${item.id}"] .item-thumb`);
    if (img) img.src = item.thumbUrl;
  }
  updateSheet();
  oldUrls.forEach((url) => url && URL.revokeObjectURL(url));
}

/* ---------- Lista de imágenes ---------- */

const ITEM_TEMPLATE = `
  <button type="button" class="item-select"><img class="item-thumb" alt="" /></button>
  <div class="item-body">
    <span class="item-name"></span>
    <span class="item-meta muted"></span>
    <label class="copies">Copias <input type="number" min="0" max="999" step="1" inputmode="numeric" /></label>
  </div>
  <div class="item-actions">
    <button type="button" data-action="fill" title="Agrega copias de esta imagen hasta llenar la última hoja">Llenar hoja</button>
    <button type="button" data-action="png" title="Descargar PNG a 300 DPI para Print Then Cut">PNG</button>
    <button type="button" data-action="svg" title="Descargar SVG de corte individual para Cricut Joy">SVG Joy</button>
    <button type="button" data-action="remove" class="danger" aria-label="Quitar imagen">✕</button>
  </div>`;

function renderList() {
  els.list.replaceChildren(
    ...state.items.map((item) => {
      const li = document.createElement('li');
      li.className = 'item';
      li.dataset.id = item.id;
      li.innerHTML = ITEM_TEMPLATE;
      li.classList.toggle('selected', item.id === state.selectedId);
      li.querySelector('.item-select').setAttribute('aria-label', `Editar ${item.name}`);
      li.querySelector('.item-select').setAttribute('aria-pressed', String(item.id === state.selectedId));
      li.querySelector('.item-thumb').src = item.thumbUrl ?? '';
      li.querySelector('.item-name').textContent = item.name;
      li.querySelector('.copies input').value = String(item.copies);
      updateItemMeta(item, li);
      return li;
    }),
  );
  els.emptyList.hidden = state.items.length > 0;
  els.downloadAllPng.disabled = state.items.length === 0;
}

function updateItemMeta(item, li = els.list.querySelector(`[data-id="${item.id}"]`)) {
  if (!li) return;
  li.querySelector('.item-meta').textContent =
    `${SHAPES[item.shape].label} · ${cmLabel(item.sizeMm)} (${formatNumber(mmToInches(item.sizeMm))} in)`;
}

function selectItem(id) {
  if (state.selectedId === id) return;
  state.selectedId = id;
  for (const li of els.list.children) {
    const isSelected = li.dataset.id === id;
    li.classList.toggle('selected', isSelected);
    li.querySelector('.item-select').setAttribute('aria-pressed', String(isSelected));
  }
  refreshEditor();
}

function fillLastPage(item) {
  const initial = computeLayout().result;
  const pagesNow = Math.max(1, initial.pages.length);
  const start = item.copies;
  while (item.copies < 999) {
    item.copies += 1;
    const next = computeLayout().result;
    if (next.oversize.some((fid) => itemIdOf(fid) === item.id) || next.pages.length > pagesNow) {
      item.copies -= 1;
      break;
    }
  }
  const added = item.copies - start;
  renderList();
  updateSheet();
  toast(added > 0 ? `Se agregaron ${added} copias de “${item.name}”.` : 'Ya no cabe otra copia en la última hoja.');
}

els.list.addEventListener('click', (e) => {
  const li = e.target.closest('.item');
  if (!li) return;
  const item = itemById(li.dataset.id);
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'remove') return removeItem(item.id);
  if (action === 'png') return downloadPng(item);
  if (action === 'svg') return downloadItemTileSvg(item);
  if (action === 'fill') return fillLastPage(item);
  if (e.target.closest('input, label')) return;
  selectItem(item.id);
});

els.list.addEventListener('input', (e) => {
  if (!e.target.matches('.copies input')) return;
  const item = itemById(e.target.closest('.item').dataset.id);
  item.copies = Math.round(toNumber(e.target.value, item.copies, 0, 999));
  updateSheet();
});

/* ---------- Editor ---------- */

function refreshEditor() {
  const item = selectedItem();
  editor.setItem(item);
  editor.setOverlay({ safeMm: state.safeMm, bleedMm: state.sheet.bleedMm });
  els.controls.disabled = !item;
  if (item) syncEditorControls(item);
  else els.quality.textContent = '';
}

function syncEditorControls(item) {
  if (document.activeElement !== els.sizeCm) els.sizeCm.value = String(Number((item.sizeMm / 10).toFixed(2)));
  els.sizeIn.textContent = `= ${formatNumber(mmToInches(item.sizeMm))} in`;
  els.zoom.value = String(item.view.zoom);
  els.rotation.value = String(item.view.rotation);
  els.rotationOut.textContent = `${formatNumber(item.view.rotation, 1)}°`;
  els.background.value = item.background;
  for (const chip of els.sizeChips.children) {
    chip.setAttribute('aria-pressed', String(Math.abs(Number(chip.dataset.cm) * 10 - item.sizeMm) < 0.01));
  }
  updateQuality(item);
}

function updateQuality(item) {
  const dpi = effectiveDpi(Math.min(item.width, item.height) / item.view.zoom, item.sizeMm);
  const px = Math.round(mmToPx(item.sizeMm));
  let level;
  let text;
  if (dpi >= DPI_GOOD) {
    level = 'good';
    text = 'buena para imprimir';
  } else if (dpi >= DPI_OK) {
    level = 'ok';
    text = 'aceptable; puede verse algo suave';
  } else {
    level = 'low';
    text = 'baja: se verá borrosa. Usa una foto más grande, menos zoom o un tamaño menor';
  }
  els.quality.dataset.level = level;
  els.quality.textContent = `Resolución efectiva: ${Math.round(dpi)} DPI, ${text}. PNG de ${px} × ${px} px a ${EXPORT_DPI} DPI.`;
}

function editSelected(mutate, { thumbnail = true } = {}) {
  const item = selectedItem();
  if (!item) return;
  mutate(item);
  clampView(item);
  editor.draw();
  syncEditorControls(item);
  if (thumbnail) markThumbnailDirty(item);
}

function setSelectedSize(mm) {
  editSelected(
    (item) => {
      item.sizeMm = mm;
      state.lastSizeMm = mm;
      updateItemMeta(item);
    },
    { thumbnail: false },
  );
  saveSettings();
  updateSheet();
}

function normalizeAngle(deg) {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a === -180) a = 180;
  return a;
}

els.sizeChips.append(
  ...SIZE_PRESETS_CM.map((cm) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.cm = String(cm);
    b.textContent = `${formatNumber(cm)} cm`;
    b.addEventListener('click', () => setSelectedSize(cm * 10));
    return b;
  }),
);

els.sizeCm.addEventListener('input', () => {
  const cm = parseFloat(els.sizeCm.value.replace(',', '.'));
  if (Number.isFinite(cm) && cm >= 0.5 && cm <= 60) setSelectedSize(cm * 10);
});
els.sizeCm.addEventListener('blur', () => {
  const item = selectedItem();
  if (item) els.sizeCm.value = String(Number((item.sizeMm / 10).toFixed(2)));
});

els.applySizeAll.addEventListener('click', () => {
  const item = selectedItem();
  if (!item) return;
  state.items.forEach((i) => (i.sizeMm = item.sizeMm));
  renderList();
  updateSheet();
  toast(`Todas las imágenes quedaron en ${cmLabel(item.sizeMm)}.`);
});

els.zoom.min = String(MIN_ZOOM);
els.zoom.max = String(MAX_ZOOM);
els.zoom.addEventListener('input', () => editSelected((item) => (item.view.zoom = Number(els.zoom.value))));
els.rotation.addEventListener('input', () => editSelected((item) => (item.view.rotation = Number(els.rotation.value))));
els.rotLeft.addEventListener('click', () => editSelected((item) => (item.view.rotation = normalizeAngle(item.view.rotation - 90))));
els.rotRight.addEventListener('click', () => editSelected((item) => (item.view.rotation = normalizeAngle(item.view.rotation + 90))));
els.flip.addEventListener('click', () => editSelected((item) => (item.view.flipX = !item.view.flipX)));
els.resetView.addEventListener('click', () => editSelected((item) => (item.view = initialView(item.width, item.height))));
els.background.addEventListener('input', () => editSelected((item) => (item.background = els.background.value)));

els.safeMm.value = String(state.safeMm);
els.safeMm.addEventListener('input', () => {
  state.safeMm = toNumber(els.safeMm.value, state.safeMm, 0, 10);
  editor.setOverlay({ safeMm: state.safeMm });
  saveSettings();
});

els.downloadPng.addEventListener('click', () => {
  const item = selectedItem();
  if (item) downloadPng(item);
});

/* ---------- Hoja ---------- */

if (els.mat) {
  els.mat.append(...Object.entries(CRICUT_MATS).map(([key, mat]) => new Option(mat.label, key)));
}
els.paper.append(...Object.entries(PAPER_SIZES).map(([key, paper]) => new Option(paper.label, key)));

function syncSheetForm() {
  const s = state.sheet;
  if (els.mat) els.mat.value = s.mat;
  els.paper.value = s.paper;
  els.margin.value = String(s.marginMm);
  els.gap.value = String(s.gapMm);
  els.bleed.value = String(s.bleedMm);
  els.mode.value = s.mode;
  els.cutGuide.checked = s.cutGuide;
  if (els.imageBox) els.imageBox.checked = s.imageBox;
  els.verificationBar.checked = s.verificationBar;
}

function readSheetForm() {
  const s = state.sheet;
  const prevMat = s.mat;
  if (els.mat && CRICUT_MATS[els.mat.value]) {
    s.mat = els.mat.value;
  }
  s.paper = PAPER_SIZES[els.paper.value] ? els.paper.value : s.paper;
  s.marginMm = toNumber(els.margin.value, s.marginMm, 0, 40);
  s.gapMm = toNumber(els.gap.value, s.gapMm, 0, 30);
  s.bleedMm = toNumber(els.bleed.value, s.bleedMm, 0, 5);
  s.mode = els.mode.value === 'grid' ? 'grid' : 'auto';
  s.cutGuide = els.cutGuide.checked;
  if (els.imageBox) s.imageBox = els.imageBox.checked;
  s.verificationBar = els.verificationBar.checked;

  if (prevMat === 'none' && s.mat !== 'none' && s.bleedMm === 0) {
    s.bleedMm = 1.5;
    els.bleed.value = '1.5';
    s.cutGuide = false;
    els.cutGuide.checked = false;
    toast('Modo Cricut Joy: se activó 1.5 mm de sangrado para evitar bordes blancos al cortar.');
  }
}

els.sheetForm.addEventListener('input', () => {
  readSheetForm();
  saveSettings();
  editor.setOverlay({ bleedMm: state.sheet.bleedMm });
  updateSheet();
});
els.sheetForm.addEventListener('submit', (e) => e.preventDefault());

function computeLayout() {
  const paper = PAPER_SIZES[state.sheet.paper];
  const mat = CRICUT_MATS[state.sheet.mat];
  const figures = [];
  for (const item of state.items) {
    for (let n = 0; n < item.copies; n++) {
      figures.push({ id: `${item.id}|${n}`, size: item.sizeMm, allowsHex: SHAPES[item.shape].allowsHexPacking });
    }
  }
  const result = layoutSheet(figures, {
    pageWidth: paper.width,
    pageHeight: paper.height,
    margin: state.sheet.marginMm,
    gap: state.sheet.gapMm,
    bleed: state.sheet.bleedMm,
    mode: state.sheet.mode,
    mat,
    imageBox: state.sheet.imageBox,
  });
  return { paper, mat, result };
}

const itemIdOf = (figureId) => figureId.split('|')[0];

function updateSheet() {
  const { paper, mat, result } = computeLayout();
  const total = result.pages.reduce((sum, p) => sum + p.length, 0);
  const notes = [];

  if (total === 0) {
    notes.push(state.items.length ? 'No hay copias para acomodar.' : 'Sube imágenes para ver cómo quedan en la hoja.');
  } else {
    const perPage = result.pages.length > 1 ? ` (${result.pages.map((p) => p.length).join(' + ')})` : '';
    let modeNote = '';
    if (mat.mode === 'tile') modeNote = ' · con recuadro individual 1 a 1';
    else if (mat.mode === 'strip') modeNote = ' · acomodo en tiras Joy';
    else if (result.strategy === 'hex') modeNote = ' · acomodo en tresbolillo';

    notes.push(
      `${total} ${total === 1 ? 'figura' : 'figuras'} en ${result.pages.length} ${
        result.pages.length === 1 ? 'hoja' : 'hojas'
      }${perPage}${modeNote}.`,
    );
  }

  const oversizeNames = [...new Set(result.oversize.map(itemIdOf))].map((id) => `“${itemById(id)?.name}”`);
  if (oversizeNames.length) {
    const target = mat.mode !== 'none' ? 'en el tapete Cricut Joy o en la hoja' : 'en la hoja con estos márgenes';
    notes.push(`No caben ${target}: ${oversizeNames.join(', ')}.`);
  }
  if (state.sheet.verificationBar && state.sheet.marginMm < MIN_MARGIN_FOR_BAR_MM) {
    notes.push(`La barra de 5 cm necesita un margen de al menos ${MIN_MARGIN_FOR_BAR_MM} mm; no se incluirá.`);
  }

  els.summary.textContent = notes.join(' ');
  els.summary.classList.toggle('warn', oversizeNames.length > 0);
  els.downloadPdf.disabled = total === 0;

  if (els.downloadSvg) {
    els.downloadSvg.hidden = mat.mode === 'none';
    els.downloadSvg.disabled = total === 0;
    els.downloadSvg.textContent =
      mat.mode === 'tile' ? 'Descargar SVG individuales de corte' : 'Descargar SVG de corte por tiras';
  }

  renderPreview(paper, result);
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

function renderPreview(paper, result) {
  const { marginMm: m, bleedMm, imageBox } = state.sheet;
  const sheets = result.pages.map((page, index) => {
    const root = svg('svg', {
      viewBox: `0 0 ${paper.width} ${paper.height}`,
      class: 'sheet',
      role: 'img',
      'aria-label': `Hoja ${index + 1} de ${result.pages.length}: ${page.length} figuras`,
    });
    root.append(
      svg('rect', { x: 0, y: 0, width: paper.width, height: paper.height, class: 'sheet-paper' }),
      svg('rect', { x: m, y: m, width: paper.width - 2 * m, height: paper.height - 2 * m, class: 'sheet-margin' }),
    );
    for (const s of result.stripsPerPage?.[index] ?? []) {
      root.append(svg('rect', { x: s.x, y: s.y, width: s.width, height: s.height, class: 'sheet-strip' }));
    }
    for (const p of page) {
      const item = itemById(itemIdOf(p.id));
      if (p.tile) {
        root.append(
          svg('rect', {
            x: p.cx - p.tile.size / 2,
            y: p.cy - p.tile.size / 2,
            width: p.tile.size,
            height: p.tile.size,
            class: 'sheet-tile',
          }),
        );
      }
      if (imageBox) {
        root.append(
          svg('rect', {
            x: p.cx - p.footprint / 2,
            y: p.cy - p.footprint / 2,
            width: p.footprint,
            height: p.footprint,
            class: 'sheet-box',
          }),
        );
      }
      if (bleedMm > 0) root.append(svg('circle', { cx: p.cx, cy: p.cy, r: p.footprint / 2, class: 'sheet-bleed' }));
      const image = svg('image', { x: p.cx - p.size / 2, y: p.cy - p.size / 2, width: p.size, height: p.size });
      image.setAttribute('href', item.thumbUrl ?? '');
      root.append(image);
    }
    const figure = document.createElement('figure');
    const caption = document.createElement('figcaption');
    caption.textContent = `Hoja ${index + 1} · ${page.length}`;
    figure.append(root, caption);
    return figure;
  });
  els.preview.replaceChildren(...sheets);
}

/* ---------- Exportar ---------- */

async function downloadPng(item) {
  try {
    const blob = await canvasToBlob(renderForPng(item), 'image/png');
    const bytes = setPngDpi(new Uint8Array(await blob.arrayBuffer()), EXPORT_DPI);
    const cm = String(Number((item.sizeMm / 10).toFixed(2)));
    downloadBlob(new Blob([bytes], { type: 'image/png' }), `${fileSafe(item.name)}-${cm}cm.png`);
  } catch (err) {
    console.error(err);
    toast(`No se pudo generar el PNG de “${item.name}”: ${err.message}`);
  }
}

function downloadItemTileSvg(item) {
  const tile = computeTileSpec(item.sizeMm, state.sheet.bleedMm, CRICUT_MATS['joy-tile']);
  if (!tile) {
    toast('Esta medida excede el ancho del tapete de Cricut Joy (máximo ~10.5 cm).');
    return;
  }
  const cm = String(Number((item.sizeMm / 10).toFixed(2)));
  const svgText = createTileSvg({ tile, cut: item.sizeMm, shape: SHAPES[item.shape] });
  downloadBlob(new Blob([svgText], { type: 'image/svg+xml' }), `${fileSafe(item.name)}-${cm}cm-joy.svg`);
  if (state.sheet.mat !== 'joy-tile') {
    toast('SVG individual descargado. Recuerda elegir “Recuadro individual por imagen” antes de bajar el PDF.');
  } else {
    toast(`SVG individual de “${item.name}” (${cm} cm) listo para Design Space.`);
  }
}

els.downloadAllPng.addEventListener('click', async () => {
  els.downloadAllPng.disabled = true;
  for (const item of state.items) {
    await downloadPng(item);
    await new Promise((r) => setTimeout(r, 350));
  }
  els.downloadAllPng.disabled = state.items.length === 0;
});

els.downloadSvg?.addEventListener('click', async () => {
  const { mat, result } = computeLayout();
  if (!result.pages.length) return;
  const stamp = timestamp();

  if (mat.mode === 'tile') {
    const uniqueSpecs = new Map();
    for (const p of result.pages.flat()) {
      const item = itemById(itemIdOf(p.id));
      const key = `${item.shape}|${p.size.toFixed(3)}`;
      if (!uniqueSpecs.has(key)) {
        uniqueSpecs.set(key, { shapeKey: item.shape, shape: SHAPES[item.shape], cut: p.size, tile: p.tile });
      }
    }

    const labels = [];
    for (const spec of uniqueSpecs.values()) {
      const cm = String(Number((spec.cut / 10).toFixed(2)));
      labels.push(`${cm} cm`);
      const svgText = createTileSvg({ tile: spec.tile, cut: spec.cut, shape: spec.shape });
      downloadBlob(
        new Blob([svgText], { type: 'image/svg+xml' }),
        `corte-joy-${spec.shapeKey}-${cm}cm-${stamp}.svg`,
      );
      await new Promise((r) => setTimeout(r, 250));
    }
    toast(
      `SVG listo (${uniqueSpecs.size}): ${labels.join(', ')}. Sube el archivo a Design Space y úsalo para recortar cada recuadro de esa medida en (0,0).`,
    );
    return;
  }

  if (mat.mode === 'strip' && result.stripsPerPage?.length) {
    let count = 0;
    for (let pIdx = 0; pIdx < result.stripsPerPage.length; pIdx++) {
      for (const strip of result.stripsPerPage[pIdx]) {
        count++;
        const placements = strip.placements.map((p) => ({
          cx: p.cx,
          cy: p.cy,
          cut: p.size,
          shape: SHAPES[itemById(itemIdOf(p.id)).shape],
        }));
        const svgText = createStripSvg(strip, placements);
        const suffix =
          result.pages.length === 1 && result.stripsPerPage[0].length === 1
            ? ''
            : `-hoja${pIdx + 1}-tira${strip.index + 1}`;
        downloadBlob(new Blob([svgText], { type: 'image/svg+xml' }), `corte-joy${suffix}-${stamp}.svg`);
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    toast(`SVG de tiras listo (${count}). Súbelo a Design Space y corta directo en el tapete.`);
  }
});

els.downloadPdf.addEventListener('click', async () => {
  const { paper, result } = computeLayout();
  if (!result.pages.length) return;
  const label = els.downloadPdf.textContent;
  els.downloadPdf.disabled = true;
  els.downloadPdf.textContent = 'Generando PDF…';
  try {
    const images = new Map();
    for (const id of new Set(result.pages.flat().map((p) => itemIdOf(p.id)))) {
      const canvas = renderForPdf(itemById(id), state.sheet.bleedMm);
      const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
      images.set(id, { jpeg: new Uint8Array(await blob.arrayBuffer()), widthPx: canvas.width, heightPx: canvas.height });
    }
    const pages = result.pages.map((page) =>
      page.map((p) => {
        const id = itemIdOf(p.id);
        return {
          imageKey: id,
          cx: p.cx,
          cy: p.cy,
          outer: p.footprint,
          cut: p.size,
          tile: p.tile ?? null,
          shape: SHAPES[itemById(id).shape],
        };
      }),
    );
    const bytes = createSheetPdf({
      pageWidth: paper.width,
      pageHeight: paper.height,
      margin: state.sheet.marginMm,
      images,
      pages,
      strips: result.stripsPerPage ?? [],
      cutGuide: state.sheet.cutGuide,
      imageBox: state.sheet.imageBox,
      verificationBar: state.sheet.verificationBar && state.sheet.marginMm >= MIN_MARGIN_FOR_BAR_MM,
    });
    downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `hoja-${state.sheet.paper}-${timestamp()}.pdf`);
    toast('PDF listo. Imprímelo al 100 % / tamaño real y mide la barra de 5 cm.');
  } catch (err) {
    console.error(err);
    toast(`No se pudo generar el PDF: ${err.message}`);
  } finally {
    els.downloadPdf.textContent = label;
    els.downloadPdf.disabled = false;
  }
});

/* ---------- Subir: botón, arrastrar y pegar ---------- */

els.fileInput.addEventListener('change', () => {
  addFiles(els.fileInput.files);
  els.fileInput.value = '';
});

let dragDepth = 0;
document.addEventListener('dragenter', (e) => {
  if (![...(e.dataTransfer?.types ?? [])].includes('Files')) return;
  dragDepth++;
  els.dropzone.classList.add('dragging');
});
document.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) els.dropzone.classList.remove('dragging');
});
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  els.dropzone.classList.remove('dragging');
  if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
});
document.addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files ?? [])];
  if (files.length) addFiles(files);
});

/* ---------- Inicio ---------- */

syncSheetForm();
renderList();
refreshEditor();
updateSheet();