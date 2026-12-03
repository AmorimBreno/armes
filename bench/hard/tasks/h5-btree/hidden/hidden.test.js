import test from 'node:test';
import assert from 'node:assert/strict';
import { BTree } from '../src/btree.js';

let seed = 99;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const ri = n => Math.floor(rnd() * n);

function validate(tree, cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)) {
  const t = tree.t ?? tree.degree ?? tree._t; const T = t;
  let leafDepth = -1, count = 0;
  const walk = (n, depth, lo, hi, isRoot) => {
    assert.ok(Array.isArray(n.keys) && Array.isArray(n.vals) && Array.isArray(n.children), 'forma do nó');
    assert.equal(n.vals.length, n.keys.length);
    assert.ok(n.keys.length <= 2 * T - 1, 'nó cheio demais');
    if (!isRoot) assert.ok(n.keys.length >= T - 1, `nó com poucas chaves (${n.keys.length} < ${T - 1})`);
    else if (n.children.length) assert.ok(n.keys.length >= 1, 'raiz interna sem chaves');
    for (let i = 0; i < n.keys.length; i++) {
      if (i) assert.ok(cmp(n.keys[i - 1], n.keys[i]) < 0, 'chaves fora de ordem');
      if (lo !== undefined) assert.ok(cmp(lo, n.keys[i]) < 0, 'viola separador esquerdo');
      if (hi !== undefined) assert.ok(cmp(n.keys[i], hi) < 0, 'viola separador direito');
    }
    count += n.keys.length;
    if (!n.children.length) { if (leafDepth < 0) leafDepth = depth; assert.equal(depth, leafDepth, 'folhas em profundidades diferentes'); return; }
    assert.equal(n.children.length, n.keys.length + 1, 'filhos != chaves+1');
    for (let i = 0; i < n.children.length; i++) walk(n.children[i], depth + 1, i ? n.keys[i - 1] : lo, i < n.keys.length ? n.keys[i] : hi, false);
  };
  walk(tree.root, 0, undefined, undefined, true);
  assert.equal(count, tree.size);
}

// o grau mínimo precisa ser descoberto sem exigir um nome de propriedade específico: usamos o wrapper
function make(t, cmp) { const tr = cmp ? new BTree(t, cmp) : new BTree(t); Object.defineProperty(tr, 't', { value: t, configurable: true, writable: true }); return tr; }

test('árvore vazia', () => {
  const tr = make(3);
  assert.equal(tr.size, 0); assert.equal(tr.get(1), undefined); assert.equal(tr.delete(1), false); assert.equal(tr.min(), undefined); assert.equal(tr.max(), undefined);
  assert.deepEqual(tr.entries(), []); assert.equal(tr.select(0), undefined); assert.equal(tr.rank(5), 0); validate(tr);
  assert.equal(tr.root.keys.length, 0); assert.deepEqual(tr.root.children, []);
});
test('inserir duplicado atualiza', () => {
  const tr = make(2); assert.equal(tr.insert(1, 'a'), true); assert.equal(tr.insert(1, 'b'), false); assert.equal(tr.size, 1); assert.equal(tr.get(1), 'b');
});
test('estresse aleatório contra oráculo, vários graus', () => {
  for (const t of [2, 3, 4, 7, 16]) {
    const tr = make(t), m = new Map();
    const space = 400;
    for (let step = 0; step < 6000; step++) {
      const k = ri(space);
      if (rnd() < 0.55) { const isNew = !m.has(k); assert.equal(tr.insert(k, step), isNew); m.set(k, step); }
      else { const had = m.delete(k); assert.equal(tr.delete(k), had); }
      if (step % 7 === 0 || step < 300) validate(tr);
      if (step % 37 === 0) {
        const sorted = [...m.keys()].sort((a, b) => a - b);
        assert.deepEqual(tr.keys(), sorted); assert.equal(tr.size, sorted.length);
        for (let q = 0; q < 5; q++) {
          const x = ri(space + 20) - 10;
          assert.equal(tr.get(x), m.get(x)); assert.equal(tr.has(x), m.has(x));
          assert.equal(tr.rank(x), sorted.filter(s => s < x).length);
          const lo = rnd() < 0.2 ? undefined : ri(space), hi = rnd() < 0.2 ? undefined : ri(space);
          assert.deepEqual(tr.range(lo, hi).map(e => e[0]), sorted.filter(s => (lo === undefined || s >= lo) && (hi === undefined || s < hi)));
          const i = ri(sorted.length + 2) - 1;
          const sel = tr.select(i); if (i >= 0 && i < sorted.length) assert.deepEqual(sel, [sorted[i], m.get(sorted[i])]); else assert.equal(sel, undefined);
        }
        if (sorted.length) { assert.deepEqual(tr.min(), [sorted[0], m.get(sorted[0])]); assert.deepEqual(tr.max(), [sorted.at(-1), m.get(sorted.at(-1))]); }
      }
    }
  }
});
test('remover tudo em ordem, ordem inversa e aleatória encolhe a altura', () => {
  for (const order of ['asc', 'desc', 'rand']) {
    const tr = make(3); const ks = Array.from({ length: 500 }, (_, i) => i);
    for (const k of [...ks].sort(() => rnd() - 0.5)) tr.insert(k, k);
    let seq = order === 'asc' ? ks : order === 'desc' ? [...ks].reverse() : [...ks].sort(() => rnd() - 0.5);
    for (const k of seq) { assert.equal(tr.delete(k), true); validate(tr); }
    assert.equal(tr.size, 0); assert.equal(tr.root.keys.length, 0); assert.deepEqual(tr.root.children, []);
  }
});
test('inserção ordenada deixa nós bem formados', () => {
  const tr = make(2); for (let i = 0; i < 1000; i++) { tr.insert(i, i); } validate(tr);
  const tr2 = make(2); for (let i = 1000; i > 0; i--) { tr2.insert(i, i); } validate(tr2);
});
test('comparador customizado (strings, ordem decrescente)', () => {
  const cmp = (a, b) => (a > b ? -1 : a < b ? 1 : 0);
  const tr = make(3, cmp); const words = Array.from({ length: 300 }, (_, i) => 'k' + ((i * 7919) % 1000));
  for (const w of words) tr.insert(w, w.length);
  validate(tr, cmp);
  const uniq = [...new Set(words)].sort().reverse();
  assert.deepEqual(tr.keys(), uniq); assert.equal(tr.rank(uniq[10]), 10); assert.deepEqual(tr.select(5)[0], uniq[5]);
  for (const w of uniq.slice(0, 100)) assert.equal(tr.delete(w), true);
  validate(tr, cmp); assert.deepEqual(tr.keys(), uniq.slice(100));
});
test('clear', () => { const tr = make(3); for (let i = 0; i < 100; i++) tr.insert(i, i); tr.clear(); assert.equal(tr.size, 0); validate(tr); tr.insert(1, 1); assert.deepEqual(tr.keys(), [1]); });
test('valores undefined/objetos preservados', () => {
  const tr = make(2), o = {}; tr.insert(1, undefined); tr.insert(2, o); assert.equal(tr.has(1), true); assert.equal(tr.get(2), o); assert.equal(tr.delete(1), true); assert.equal(tr.has(1), false);
});
test('desempenho: 200k inserções, rank/select e remoções', () => {
  const tr = make(16), n = 200000; const t0 = Date.now();
  const perm = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = ri(i + 1); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (const k of perm) tr.insert(k, k);
  for (let q = 0; q < 50000; q++) { const x = ri(n); assert.equal(tr.rank(x), x); assert.equal(tr.select(x)[0], x); }
  for (let i = 0; i < n; i += 2) tr.delete(perm[i]);
  assert.equal(tr.size, n / 2); validate(tr);
  assert.ok(Date.now() - t0 < 8000, 'lento: ' + (Date.now() - t0) + 'ms');
});
