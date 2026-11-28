import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSheetPdf } from '../src/pdf.js';
import { SHAPES } from '../src/shapes.js';

const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

function build(pages = 2) {
  const placements = [{ imageKey: 'a', cx: 40, cy: 40, outer: 54, cut: 50, shape: SHAPES.circle }];
  return createSheetPdf({
    pageWidth: 215.9,
    pageHeight: 279.4,
    margin: 10,
    images: new Map([['a', { jpeg: fakeJpeg, widthPx: 2, heightPx: 2 }]]),
    pages: Array.from({ length: pages }, () => placements),
    cutGuide: true,
    verificationBar: true,
  });
}

const latin1 = (bytes) => Buffer.from(bytes).toString('latin1');

test('estructura válida: cabecera, xref con offsets correctos y %%EOF', () => {
  const bytes = build();
  const text = latin1(bytes);
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));

  const startxref = Number(text.match(/startxref\n(\d+)\n%%EOF/)[1]);
  assert.ok(text.startsWith('xref\n', startxref), 'startxref no apunta a la tabla xref');

  const [, count] = text.slice(startxref).match(/xref\n0 (\d+)\n/);
  const entries = text.slice(startxref).split('\n').slice(3, 3 + Number(count) - 1);
  entries.forEach((line, i) => {
    const offset = Number(line.slice(0, 10));
    assert.ok(text.startsWith(`${i + 1} 0 obj\n`, offset), `offset incorrecto para el objeto ${i + 1}`);
  });
});

test('una página por hoja y medidas en puntos', () => {
  const text = latin1(build(3));
  assert.match(text, /\/Type \/Pages \/Kids \[[^\]]+\] \/Count 3/);
  // Carta = 612 × 792 pt
  assert.match(text, /\/MediaBox \[0 0 612 792\]/);
});

test('la imagen se reutiliza entre páginas (un solo XObject)', () => {
  const text = latin1(build(3));
  assert.equal(text.match(/\/Subtype \/Image/g).length, 1);
});

test('el texto de la barra de verificación se codifica en Latin-1 (ñ = 0xF1)', () => {
  const bytes = build(1);
  assert.ok(latin1(bytes).includes('tamaño real'));
  assert.ok(!Buffer.from(bytes).includes(Buffer.from('ñ', 'utf8')), 'no debe llevar UTF-8');
});
