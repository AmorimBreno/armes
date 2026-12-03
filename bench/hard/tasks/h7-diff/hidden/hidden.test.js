import test from 'node:test';
import assert from 'node:assert/strict';
import { diff, patch, invert, hunks } from '../src/diff.js';

let seed = 4242; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; const ri = n => Math.floor(rnd() * n);
const lcsLen = (a, b) => { let p = new Uint32Array(b.length + 1); for (const x of a) { const c = new Uint32Array(b.length + 1); for (let j = 0; j < b.length; j++) c[j + 1] = x === b[j] ? p[j] + 1 : Math.max(p[j + 1], c[j]); p = c; } return p[b.length]; };
function checkValid(a, b, ops) {
  assert.ok(Array.isArray(ops));
  const A = [], B = [];
  for (const o of ops) { assert.ok(['equal', 'delete', 'insert'].includes(o.type), 'tipo inválido'); assert.equal(typeof o.line, 'string'); if (o.type !== 'insert') A.push(o.line); if (o.type !== 'delete') B.push(o.line); }
  assert.deepEqual(A, a); assert.deepEqual(B, b);
}
const edits = ops => ops.filter(o => o.type !== 'equal').length;

test('casos pequenos', () => {
  const cases = [[[], []], [[], ['a']], [['a'], []], [['a'], ['a']], [['a', 'b'], ['b', 'a']], [['a', 'b', 'c', 'a', 'b', 'b', 'a'], ['c', 'b', 'a', 'b', 'a', 'c']], [['x', 'x', 'x'], ['x']], [['x'], ['x', 'x', 'x']]];
  for (const [a, b] of cases) { const ops = diff(a, b); checkValid(a, b, ops); assert.equal(edits(ops), a.length + b.length - 2 * lcsLen(a, b), JSON.stringify([a, b])); assert.deepEqual(patch(a, ops), b); }
});
test('fuzz: válido e mínimo contra LCS por DP', () => {
  for (let k = 0; k < 2500; k++) {
    const alpha = 'abcd'.slice(0, 2 + ri(3));
    const a = Array.from({ length: ri(25) }, () => alpha[ri(alpha.length)]), b = Array.from({ length: ri(25) }, () => alpha[ri(alpha.length)]);
    const ops = diff(a, b); checkValid(a, b, ops); assert.equal(edits(ops), a.length + b.length - 2 * lcsLen(a, b), JSON.stringify([a, b]));
    assert.deepEqual(patch(a, ops), b); assert.deepEqual(patch(b, invert(ops)), a);
  }
});
test('fuzz: sequências com blocos movidos/duplicados', () => {
  for (let k = 0; k < 200; k++) {
    const a = Array.from({ length: 60 + ri(60) }, () => 'l' + ri(15)); let b = [...a];
    for (let e = 0; e < 8; e++) { const t = ri(4), i = ri(b.length), j = Math.min(b.length, i + ri(10)); if (t === 0) b.splice(i, j - i); else if (t === 1) b.splice(i, 0, ...Array.from({ length: ri(6) }, () => 'n' + ri(5))); else if (t === 2) b.splice(ri(b.length), 0, ...b.slice(i, j)); else b[i] = 'z' + ri(3); }
    const ops = diff(a, b); checkValid(a, b, ops); assert.equal(edits(ops), a.length + b.length - 2 * lcsLen(a, b));
  }
});
test('patch lança quando não casa', () => {
  const ops = diff(['a', 'b'], ['a', 'c']);
  assert.throws(() => patch(['a', 'x'], ops)); assert.throws(() => patch(['a'], ops)); assert.throws(() => patch(['a', 'b', 'c'], ops));
  assert.throws(() => patch([], [{ type: 'delete', line: 'q' }]));
});
test('invert troca insert e delete e não modifica a entrada', () => {
  const ops = [{ type: 'equal', line: 'a' }, { type: 'delete', line: 'b' }, { type: 'insert', line: 'c' }]; const snap = JSON.stringify(ops);
  assert.deepEqual(invert(ops), [{ type: 'equal', line: 'a' }, { type: 'insert', line: 'b' }, { type: 'delete', line: 'c' }]); assert.equal(JSON.stringify(ops), snap);
});
const lines = n => Array.from({ length: n }, (_, i) => 'linha ' + i);
test('hunks: exemplos', () => {
  const a = lines(20), b = [...a]; b[9] = 'mudou';
  let h = hunks(diff(a, b), 3); assert.equal(h.length, 1);
  assert.deepEqual([h[0].aStart, h[0].aCount, h[0].bStart, h[0].bCount], [7, 7, 7, 7]); assert.equal(h[0].ops.length, 8);
  // inserção pura no topo: aCount 0 => aStart 0
  h = hunks(diff(['x'], ['n', 'x']), 0); assert.deepEqual(h.map(x => [x.aStart, x.aCount, x.bStart, x.bCount]), [[0, 0, 1, 1]]);
  // remoção pura no fim
  h = hunks(diff(['x', 'y', 'z'], ['x', 'y']), 0); assert.deepEqual(h.map(x => [x.aStart, x.aCount, x.bStart, x.bCount]), [[3, 1, 2, 0]]);
  // dois grupos separados por exatamente 2*context iguais: mesmo hunk; por 2*context+1: hunks separados
  const base = lines(30);
  const mk = gap => { const b2 = [...base]; b2[5] = 'A'; b2[5 + gap + 1] = 'B'; return b2; };
  assert.equal(hunks(diff(base, mk(6)), 3).length, 1); assert.equal(hunks(diff(base, mk(7)), 3).length, 2);
  assert.equal(hunks(diff(base, mk(2)), 1).length, 1); assert.equal(hunks(diff(base, mk(3)), 1).length, 2);
  // contexto nas bordas do arquivo é truncado
  const e = [...base]; e[0] = 'Z'; h = hunks(diff(base, e), 3); assert.deepEqual([h[0].aStart, h[0].aCount, h[0].bStart, h[0].bCount], [1, 4, 1, 4]);
});
test('hunks: consistência em fuzz (reconstruir a partir de hunks)', () => {
  for (let k = 0; k < 300; k++) {
    const a = Array.from({ length: 5 + ri(40) }, () => 'l' + ri(6)), b = Array.from({ length: 5 + ri(40) }, () => 'l' + ri(6)); const ctx = ri(4);
    const ops = diff(a, b), hs = hunks(ops, ctx);
    // aplicar os hunks sobre a: trechos fora dos hunks são copiados; cada hunk, ao ser aplicado, deve casar com a em aStart
    let out = [], pos = 0;
    for (const h of hs) {
      const start0 = h.aCount ? h.aStart - 1 : h.aStart;
      assert.ok(start0 >= pos, 'hunks sobrepostos'); out.push(...a.slice(pos, start0)); pos = start0;
      assert.equal(h.ops.filter(o => o.type !== 'insert').length, h.aCount); assert.equal(h.ops.filter(o => o.type !== 'delete').length, h.bCount);
      for (const o of h.ops) { if (o.type === 'insert') out.push(o.line); else { assert.equal(a[pos], o.line); pos++; if (o.type === 'equal') out.push(o.line); } }
      assert.equal(h.bCount ? h.bStart - 1 : h.bStart, out.length - h.bCount);
      assert.equal(h.ops[0].type !== 'equal' || ctx > 0, true);
    }
    out.push(...a.slice(pos)); assert.deepEqual(out, b);
    for (let i = 1; i < hs.length; i++) { /* entre hunks consecutivos há mais de 2*ctx linhas iguais */ const prevEnd = (hs[i - 1].aCount ? hs[i - 1].aStart - 1 : hs[i - 1].aStart) + hs[i - 1].aCount; const st = hs[i].aCount ? hs[i].aStart - 1 : hs[i].aStart; assert.ok(st - prevEnd >= 0); }
    if (!edits(ops)) assert.deepEqual(hs, []);
  }
});
test('desempenho: 20 000 linhas com poucas alterações', () => {
  const a = Array.from({ length: 20000 }, (_, i) => 'linha número ' + i); const b = [...a];
  for (let e = 0; e < 25; e++) { const i = ri(b.length); if (e % 3 === 0) b.splice(i, 1 + ri(3)); else if (e % 3 === 1) b.splice(i, 0, 'novo ' + e, 'novo2 ' + e); else b[i] = 'trocada ' + e; }
  const t = Date.now(); const ops = diff(a, b); const dt = Date.now() - t;
  checkValid(a, b, ops); assert.ok(dt < 2000, 'lento: ' + dt + 'ms');
  assert.ok(edits(ops) <= 25 * 4); assert.equal(edits(ops), a.length + b.length - 2 * lcsLen(a, b));
});
test('desempenho: 20 000 linhas repetitivas', () => {
  const a = Array.from({ length: 20000 }, (_, i) => 'r' + (i % 7)); const b = [...a]; b.splice(5000, 3); b.splice(12000, 0, 'q', 'q');
  const t = Date.now(); const ops = diff(a, b); checkValid(a, b, ops); assert.ok(Date.now() - t < 3000, 'lento');
  assert.equal(edits(ops), 5);
});
test('desempenho: dois arquivos de 1 500 linhas totalmente diferentes', () => {
  const a = Array.from({ length: 1500 }, (_, i) => 'a' + i), b = Array.from({ length: 1500 }, (_, i) => 'b' + i);
  const t = Date.now(); const ops = diff(a, b); checkValid(a, b, ops); assert.equal(edits(ops), 3000); assert.ok(Date.now() - t < 6000, 'lento: ' + (Date.now() - t));
});
