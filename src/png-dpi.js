// Escribe la resolución (DPI) dentro de un PNG mediante el chunk pHYs.
// El canvas del navegador exporta PNG sin esa información y muchos programas
// suponen entonces 72 o 96 DPI, lo que cambia el tamaño físico al insertarlo.

import { dpiToPixelsPerMeter } from './units.js';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Lista los chunks de un PNG: [{type, start, end}] con start/end sobre el arreglo completo. */
export function readPngChunks(bytes) {
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) throw new Error('El archivo no es un PNG válido');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks = [];
  let pos = 8;
  while (pos < bytes.length) {
    const length = view.getUint32(pos);
    const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    const end = pos + 12 + length;
    if (end > bytes.length) throw new Error('PNG truncado');
    chunks.push({ type, start: pos, end, dataStart: pos + 8, length });
    pos = end;
    if (type === 'IEND') break;
  }
  return chunks;
}

function makeChunk(type, data) {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return chunk;
}

/** Devuelve una copia del PNG con el DPI indicado (reemplaza cualquier pHYs previo). */
export function setPngDpi(bytes, dpi) {
  const chunks = readPngChunks(bytes);
  if (chunks[0]?.type !== 'IHDR') throw new Error('PNG sin cabecera IHDR');

  const ppm = dpiToPixelsPerMeter(dpi);
  const data = new Uint8Array(9);
  const view = new DataView(data.buffer);
  view.setUint32(0, ppm);
  view.setUint32(4, ppm);
  data[8] = 1; // unidad: metro
  const phys = makeChunk('pHYs', data);

  const parts = [bytes.subarray(0, 8), bytes.subarray(chunks[0].start, chunks[0].end), phys];
  for (const c of chunks.slice(1)) {
    if (c.type !== 'pHYs') parts.push(bytes.subarray(c.start, c.end));
  }
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}
