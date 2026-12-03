import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, union, format, parse, complement } from '../src/intervals.js';
const I = (lo, hi, loClosed = true, hiClosed = false) => ({ lo, hi, loClosed, hiClosed });

test('funde sobrepostos', () => {
  assert.deepEqual(normalize([I(3, 5), I(1, 4)]), [I(1, 5)]);
});
test('não funde quando falta o ponto', () => {
  assert.equal(format(union([I(1, 2, true, false)], [I(2, 3, false, true)])), '[1, 2) ∪ (2, 3]');
});
test('parse/format', () => { assert.equal(format(parse('(-inf, 2] U {5}')), '(-∞, 2] ∪ {5}'); });
test('complemento do vazio', () => { assert.equal(format(complement([])), '(-∞, +∞)'); });
