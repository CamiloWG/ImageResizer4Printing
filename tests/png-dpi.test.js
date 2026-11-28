import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { setPngDpi, readPngChunks, crc32 } from '../src/png-dpi.js';

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** PNG RGBA de 1×1 px hecho a mano. */
function tinyPng(extraChunks = []) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8; // bits
  ihdr[9] = 6; // RGBA
  const raw = Buffer.from([0, 255, 0, 0, 255]); // filtro 0 + un píxel rojo
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      ...extraChunks,
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

function physOf(bytes) {
  const chunks = readPngChunks(bytes).filter((c) => c.type === 'pHYs');
  return chunks.map((c) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset + c.dataStart, 9);
    return { x: view.getUint32(0), y: view.getUint32(4), unit: view.getUint8(8) };
  });
}

function assertCrcsValid(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (const c of readPngChunks(bytes)) {
    const expected = view.getUint32(c.end - 4);
    assert.equal(crc32(bytes.subarray(c.start + 4, c.end - 4)), expected, `CRC inválido en ${c.type}`);
  }
}

test('escribe pHYs de 300 DPI justo después de IHDR', () => {
  const out = setPngDpi(tinyPng(), 300);
  const types = readPngChunks(out).map((c) => c.type);
  assert.deepEqual(types, ['IHDR', 'pHYs', 'IDAT', 'IEND']);
  assert.deepEqual(physOf(out), [{ x: 11811, y: 11811, unit: 1 }]);
  assertCrcsValid(out);
});

test('reemplaza un pHYs existente en vez de duplicarlo', () => {
  const old = Buffer.alloc(9);
  old.writeUInt32BE(2835, 0); // 72 DPI
  old.writeUInt32BE(2835, 4);
  old[8] = 1;
  const out = setPngDpi(tinyPng([chunk('pHYs', old)]), 300);
  assert.deepEqual(physOf(out), [{ x: 11811, y: 11811, unit: 1 }]);
  assertCrcsValid(out);
});

test('rechaza archivos que no son PNG', () => {
  assert.throws(() => setPngDpi(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]), 300), /PNG válido/);
});
