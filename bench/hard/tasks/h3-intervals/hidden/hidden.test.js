import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/intervals.js';

let seed = 2024;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const pick = a => a[Math.floor(rnd() * a.length)];
const ends = [-Infinity, -2, -1, 0, 0.5, 1, 2, 3, 3.5, 4, 5, 6, Infinity];
const rawI = () => ({ lo: pick(ends), hi: pick(ends), loClosed: rnd() < 0.5, hiClosed: rnd() < 0.5 });
const rawSet = () => Array.from({ length: Math.floor(rnd() * 5) }, rawI);
const clone = x => JSON.parse(JSON.stringify(x, (k, v) => v === Infinity ? '#inf' : v === -Infinity ? '#-inf' : v), (k, v) => v === '#inf' ? Infinity : v === '#-inf' ? -Infinity : v);
// oráculo: pertinência na definição crua, sem normalização
const mem = (set, x) => set.some(i => (x > i.lo || (x === i.lo && i.loClosed && i.lo !== -Infinity)) && (x < i.hi || (x === i.hi && i.hiClosed && i.hi !== Infinity)));
const pts = []; for (let x = -4; x <= 8; x += 0.25) pts.push(x); pts.push(-1e9, 1e9, 1e-9, 0.5 + 1e-9, 3 - 1e-9);
const canonical = n => {
  assert.ok(Array.isArray(n));
  for (let k = 0; k < n.length; k++) {
    const i = n[k];
    assert.deepEqual(Object.keys(i).sort(), ['hi', 'hiClosed', 'lo', 'loClosed']);
    assert.ok(i.lo < i.hi || (i.lo === i.hi && i.loClosed && i.hiClosed), 'vazio na saída');
    if (i.lo === -Infinity) assert.equal(i.loClosed, false);
    if (i.hi === Infinity) assert.equal(i.hiClosed, false);
    if (k) { const p = n[k - 1]; assert.ok(p.hi < i.lo || (p.hi === i.lo && !p.hiClosed && !i.loClosed), `não fundido/desordenado: ${JSON.stringify(n)}`); }
  }
};

test('exemplos de fusão', () => {
  const I = (lo, hi, a, b) => ({ lo, hi, loClosed: a, hiClosed: b });
  assert.deepEqual(S.normalize([I(1, 2, true, false), I(2, 3, true, true)]), [I(1, 3, true, true)]);
  assert.deepEqual(S.normalize([I(1, 2, true, true), I(2, 3, false, true)]), [I(1, 3, true, true)]);
  assert.deepEqual(S.normalize([I(1, 2, true, false), I(2, 3, false, true)]), [I(1, 2, true, false), I(2, 3, false, true)]);
  assert.deepEqual(S.normalize([I(5, 5, true, true), I(5, 5, true, false), I(7, 6, true, true)]), [I(5, 5, true, true)]);
  assert.deepEqual(S.normalize([I(-Infinity, 3, true, true), I(1, Infinity, true, true)]), [I(-Infinity, Infinity, false, false)]);
  assert.deepEqual(S.normalize([I(1, 4, true, true), I(2, 3, false, false)]), [I(1, 4, true, true)]);
  assert.deepEqual(S.normalize([I(1, 3, true, false), I(1, 3, true, true)]), [I(1, 3, true, true)]);
  assert.deepEqual(S.normalize([I(1, 3, false, true), I(1, 3, true, false)]), [I(1, 3, true, true)]);
});
test('não modifica a entrada', () => {
  const a = [{ lo: 3, hi: 5, loClosed: true, hiClosed: true }, { lo: 1, hi: 4, loClosed: true, hiClosed: false }];
  const c = clone(a); S.normalize(a); S.union(a, a); S.complement(a); assert.deepEqual(a, c);
});
test('normalize preserva pertinência e é canônica (fuzz)', () => {
  for (let k = 0; k < 600; k++) { const a = rawSet(), n = S.normalize(a); canonical(n); for (const x of pts) assert.equal(S.contains(a, x), mem(a, x)); for (const x of pts) assert.equal(mem(n, x), mem(a, x), JSON.stringify(a) + ' x=' + x); assert.deepEqual(S.normalize(n), n); }
});
test('operações binárias contra o oráculo (fuzz)', () => {
  const ops = { union: (p, q) => p || q, intersect: (p, q) => p && q, difference: (p, q) => p && !q, symmetricDifference: (p, q) => p !== q };
  for (let k = 0; k < 500; k++) {
    const a = rawSet(), b = rawSet();
    for (const [name, f] of Object.entries(ops)) {
      const r = S[name](a, b); canonical(r);
      for (const x of pts) assert.equal(mem(r, x), f(mem(a, x), mem(b, x)), `${name} ${JSON.stringify(a)} ${JSON.stringify(b)} x=${x}`);
    }
    const c = S.complement(a); canonical(c);
    for (const x of pts) assert.equal(mem(c, x), !mem(a, x));
    assert.equal(S.isSubset(a, b), pts.every(x => !mem(a, x) || mem(b, x)) && S.difference(a, b).length === 0);
  }
});
test('subconjunto com pontos isolados', () => {
  const P = x => ({ lo: x, hi: x, loClosed: true, hiClosed: true });
  assert.equal(S.isSubset([P(2)], [{ lo: 1, hi: 3, loClosed: false, hiClosed: false }]), true);
  assert.equal(S.isSubset([{ lo: 1, hi: 3, loClosed: false, hiClosed: false }], [{ lo: 1, hi: 3, loClosed: true, hiClosed: true }]), true);
  assert.equal(S.isSubset([{ lo: 1, hi: 3, loClosed: true, hiClosed: true }], [{ lo: 1, hi: 3, loClosed: false, hiClosed: true }]), false);
});
test('measure', () => {
  const I = (lo, hi, a = true, b = false) => ({ lo, hi, loClosed: a, hiClosed: b });
  assert.equal(S.measure([]), 0); assert.equal(S.measure([I(2, 2, true, true)]), 0);
  assert.equal(S.measure([I(0, 2), I(1, 3), I(10, 11)]), 4); assert.equal(S.measure([I(0, Infinity)]), Infinity);
  assert.equal(S.measure([I(0, 1), I(1, 2, false, true)]), 2);
});
test('format', () => {
  const I = (lo, hi, a = true, b = false) => ({ lo, hi, loClosed: a, hiClosed: b });
  assert.equal(S.format([]), '∅'); assert.equal(S.format([I(3, 3, true, true)]), '{3}');
  assert.equal(S.format([I(5, Infinity), I(-Infinity, 2, false, true)]), '(-∞, 2] ∪ [5, +∞)');
  assert.equal(S.format([I(0.5, 1.5, false, false)]), '(0.5, 1.5)');
  assert.equal(S.format([I(1, 2), I(2, 3, false, true)]), '[1, 2) ∪ (2, 3]');
  assert.equal(S.format([I(-1.5, 2, true, true)]), '[-1.5, 2]');
});
test('parse e roundtrip', () => {
  for (let k = 0; k < 300; k++) { const a = S.normalize(rawSet()); assert.deepEqual(S.parse(S.format(a)), a); }
  const I = (lo, hi, a = true, b = false) => ({ lo, hi, loClosed: a, hiClosed: b });
  assert.deepEqual(S.parse('  [ 1 ,3 )U( 3,  4.5]  '), [I(1, 3), I(3, 4.5, false, true)]);
  assert.deepEqual(S.parse('(-inf, +inf)'), [I(-Infinity, Infinity, false, false)]);
  assert.deepEqual(S.parse('(−∞, 0) ∪ {0} ∪ (0, ∞)'.replace('−', '-')), [I(-Infinity, Infinity, false, false)]);
  assert.deepEqual(S.parse('[1,2] ∪ [2,3]'), [I(1, 3, true, true)]);
  assert.deepEqual(S.parse('{-2.5}'), [I(-2.5, -2.5, true, true)]);
  assert.deepEqual(S.parse('∅'), []);
  assert.deepEqual(S.parse('(3, 3)'), []);
  for (const bad of ['', '[1,2', '1,2', '[1;2]', '[1,2,3]', '[a,b]', '[1,2] [3,4]', '{1', '[1,2] ∪', '∪ [1,2]', '[1, 2] ∪ x']) assert.throws(() => S.parse(bad), SyntaxError, JSON.stringify(bad));
});
