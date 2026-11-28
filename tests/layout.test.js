import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutSheet, capacityPerPage } from '../src/layout.js';
import { PAPER_SIZES } from '../src/units.js';

const letter = { pageWidth: PAPER_SIZES.letter.width, pageHeight: PAPER_SIZES.letter.height };

function copies(n, size, prefix = 'f') {
  return Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, size }));
}

/** Verifica márgenes y que ninguna huella circular invada la separación mínima. */
function assertValid(result, opts) {
  for (const page of result.pages) {
    for (const p of page) {
      const r = p.footprint / 2;
      assert.ok(p.cx - r >= opts.margin - 1e-6, `se sale por la izquierda: ${JSON.stringify(p)}`);
      assert.ok(p.cy - r >= opts.margin - 1e-6, `se sale por arriba: ${JSON.stringify(p)}`);
      assert.ok(p.cx + r <= opts.pageWidth - opts.margin + 1e-6, `se sale por la derecha: ${JSON.stringify(p)}`);
      assert.ok(p.cy + r <= opts.pageHeight - opts.margin + 1e-6, `se sale por abajo: ${JSON.stringify(p)}`);
    }
    for (let i = 0; i < page.length; i++) {
      for (let j = i + 1; j < page.length; j++) {
        const a = page[i];
        const b = page[j];
        const dist = Math.hypot(a.cx - b.cx, a.cy - b.cy);
        const min = a.footprint / 2 + b.footprint / 2 + opts.gap;
        assert.ok(dist >= min - 1e-6, `figuras demasiado juntas: ${a.id} y ${b.id} (${dist} < ${min})`);
      }
    }
  }
}

test('cuadrícula: 12 círculos de 5 cm por hoja Carta con margen 10 mm y separación 3 mm', () => {
  const opts = { ...letter, margin: 10, gap: 3, bleed: 0, mode: 'grid' };
  const result = layoutSheet(copies(12, 50), opts);
  assert.equal(result.pages.length, 1);
  assert.equal(result.pages[0].length, 12);
  assert.equal(result.strategy, 'grid');
  assertValid(result, opts);

  const overflow = layoutSheet(copies(13, 50), opts);
  assert.equal(overflow.pages.length, 2);
});

test('máximo aprovechamiento: el tresbolillo mete 15 círculos de 5 cm en la misma hoja', () => {
  const opts = { ...letter, margin: 10, gap: 3, bleed: 0, mode: 'auto' };
  assert.equal(capacityPerPage(50, opts, false), 12);
  assert.equal(capacityPerPage(50, opts, true), 15);
  const result = layoutSheet(copies(15, 50), opts);
  assert.equal(result.strategy, 'hex');
  assert.equal(result.pages.length, 1);
  assertValid(result, opts);
});

test('máximo aprovechamiento se queda con la cuadrícula cuando el tresbolillo no gana', () => {
  // 1 círculo: ambas estrategias usan una hoja y el mismo alto.
  const opts = { ...letter, margin: 10, gap: 3, bleed: 0, mode: 'auto' };
  const result = layoutSheet(copies(1, 50), opts);
  assert.equal(result.strategy, 'grid');
});

test('tamaños mezclados: todo cabe sin encimarse y sin salirse', () => {
  for (const mode of ['grid', 'auto']) {
    const opts = { ...letter, margin: 8, gap: 2, bleed: 1.5, mode };
    const figures = [...copies(7, 60, 'a'), ...copies(9, 35, 'b'), ...copies(20, 25, 'c'), ...copies(3, 72, 'd')];
    const result = layoutSheet(figures, opts);
    const placed = result.pages.flat().map((p) => p.id).sort();
    assert.deepEqual(placed, figures.map((f) => f.id).sort());
    assertValid(result, opts);
  }
});

test('el sangrado cuenta como espacio ocupado', () => {
  const sinSangrado = { ...letter, margin: 10, gap: 3, bleed: 0, mode: 'grid' };
  const conSangrado = { ...sinSangrado, bleed: 2 };
  assert.ok(capacityPerPage(50, conSangrado) <= capacityPerPage(50, sinSangrado));
  assertValid(layoutSheet(copies(30, 50), conSangrado), conSangrado);
});

test('una figura más grande que el área útil se reporta y no se coloca', () => {
  const opts = { ...letter, margin: 10, gap: 3, bleed: 0, mode: 'grid' };
  const result = layoutSheet([{ id: 'grande', size: 200 }, { id: 'ok', size: 50 }], opts);
  assert.deepEqual(result.oversize, ['grande']);
  assert.equal(result.pages.flat().length, 1);
});

test('el tresbolillo no se usa en figuras que no lo permiten', () => {
  const opts = { ...letter, margin: 10, gap: 3, bleed: 0, mode: 'auto' };
  const figures = copies(15, 50).map((f) => ({ ...f, allowsHex: false }));
  const result = layoutSheet(figures, opts);
  assert.equal(result.strategy, 'grid');
  assert.equal(result.pages.length, 2);
});
