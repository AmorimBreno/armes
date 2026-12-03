import test from 'node:test';
import assert from 'node:assert/strict';
import { Replica } from '../src/rga.js';

let seed = 777; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; const ri = n => Math.floor(rnd() * n);
const wire = op => JSON.parse(JSON.stringify(op));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = ri(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

test('edição local contra splice de string', () => {
  const r = new Replica('r'); let s = '';
  for (let k = 0; k < 600; k++) {
    if (rnd() < 0.65 || !s.length) { const i = ri(s.length + 1), c = String.fromCharCode(97 + ri(26)); r.insert(i, c); s = s.slice(0, i) + c + s.slice(i); }
    else { const i = ri(s.length); r.delete(i); s = s.slice(0, i) + s.slice(i + 1); }
    assert.equal(r.text(), s);
  }
});
test('insertText, índices inválidos e tipos', () => {
  const r = new Replica('r'); assert.deepEqual(r.insertText(0, ''), []); const ops = r.insertText(0, 'abc'); assert.equal(ops.length, 3); assert.equal(r.text(), 'abc');
  assert.throws(() => r.insert(4, 'x'), RangeError); assert.throws(() => r.insert(-1, 'x'), RangeError); assert.throws(() => r.delete(3), RangeError); assert.throws(() => r.delete(-1), RangeError);
  assert.equal(r.text(), 'abc'); assert.equal(r.pending(), 0);
});
test('operações são JSON puro e aplicar a própria operação é no-op', () => {
  const a = new Replica('a'); const ops = [...a.insertText(0, 'hey'), a.delete(1)];
  for (const o of ops) assert.deepEqual(wire(o), o);
  for (const o of ops) a.apply(wire(o)); assert.equal(a.text(), 'hy');
});
test('idempotência: duplicatas não mudam nada', () => {
  const a = new Replica('a'), b = new Replica('b'); const ops = [...a.insertText(0, 'abcdef'), a.delete(2), a.delete(0)];
  for (const o of shuffle([...ops, ...ops, ...ops])) b.apply(wire(o)); assert.equal(b.text(), a.text()); assert.equal(b.pending(), 0);
});
test('delete antes do insert fica pendente e é aplicado depois', () => {
  const a = new Replica('a'), b = new Replica('b'); const [i1, i2, i3] = a.insertText(0, 'xyz'); const d = a.delete(1);
  b.apply(wire(d)); assert.equal(b.text(), ''); assert.equal(b.pending(), 1);
  b.apply(wire(i3)); assert.equal(b.pending(), 2); b.apply(wire(i1)); b.apply(wire(i2));
  assert.equal(b.pending(), 0); assert.equal(b.text(), 'xz');
});
test('insert cuja âncora ainda não chegou fica pendente', () => {
  const a = new Replica('a'), b = new Replica('b'); const ops = a.insertText(0, 'abcd');
  for (const o of [...ops].reverse()) { b.apply(wire(o)); } assert.equal(b.pending(), 0); assert.equal(b.text(), 'abcd');
});
test('âncora removida: inserção concorrente depois de caractere apagado', () => {
  const a = new Replica('a'), b = new Replica('b'); const base = a.insertText(0, 'ac'); for (const o of base) b.apply(wire(o));
  const del = a.delete(0); const ins = b.insert(1, 'B');
  a.apply(wire(ins)); b.apply(wire(del)); assert.equal(a.text(), b.text()); assert.equal(a.text(), 'Bc');
});
test('sem intercalação: duas réplicas digitam na mesma posição, em ambas as ordens de entrega', () => {
  for (let trial = 0; trial < 40; trial++) {
    const a = new Replica('a'), b = new Replica('b'), c = new Replica('c');
    const base = a.insertText(0, '[]'); for (const o of base) { b.apply(wire(o)); c.apply(wire(o)); }
    const oa = a.insertText(1, 'ABCDE'), ob = b.insertText(1, 'vwxyz'), oc = c.insertText(1, '12345');
    const all = [...oa, ...ob, ...oc];
    const fin = [a, b, c].map(r => { for (const o of shuffle([...all])) r.apply(wire(o)); return r.text(); });
    assert.equal(new Set(fin).size, 1);
    assert.ok(/^\[(ABCDE|vwxyz|12345)(ABCDE|vwxyz|12345)(ABCDE|vwxyz|12345)\]$/.test(fin[0]) && new Set(fin[0].slice(1, -1).match(/.{5}/g)).size === 3, 'intercalou: ' + fin[0]);
  }
});
test('fuzz: réplicas editam em paralelo, entrega caótica, tudo converge e preserva intenção local', () => {
  for (let round = 0; round < 25; round++) {
    const n = 2 + ri(4); const reps = Array.from({ length: n }, (_, i) => new Replica('r' + i)); const log = []; let next = 0x4e00; const inserted = new Set(), deleted = new Set();
    const inbox = reps.map(() => []);
    const deliver = (i, k) => { for (let t = 0; t < k && inbox[i].length; t++) { const j = ri(inbox[i].length); const op = inbox[i][j]; if (rnd() < 0.7) inbox[i].splice(j, 1); reps[i].apply(wire(op)); } };
    for (let step = 0; step < 80; step++) {
      const i = ri(n), r = reps[i]; const before = r.text(); let ops = [];
      const roll = rnd();
      if (roll < 0.45 || !before.length) { const len = 1 + ri(4), s = Array.from({ length: len }, () => String.fromCharCode(next++)).join(''), at = ri(before.length + 1); ops = r.insertText(at, s); assert.equal(r.text(), before.slice(0, at) + s + before.slice(at)); for (const ch of s) inserted.add(ch); }
      else if (roll < 0.75) { const at = ri(before.length); const ch = before[at]; ops = [r.delete(at)]; deleted.add(ch); assert.equal(r.text(), before.slice(0, at) + before.slice(at + 1)); }
      else deliver(i, 1 + ri(4));
      for (const o of ops) { log.push(o); for (let j = 0; j < n; j++) if (j !== i) inbox[j].push(o); }
      if (rnd() < 0.3) deliver(ri(n), 3);
    }
    for (let i = 0; i < n; i++) for (const o of shuffle([...log, ...log.slice(0, 20)])) reps[i].apply(wire(o));
    const texts = reps.map(r => r.text());
    assert.equal(new Set(texts).size, 1, 'divergiram: ' + JSON.stringify(texts));
    assert.ok(reps.every(r => r.pending() === 0));
    const want = [...inserted].filter(c => !deleted.has(c)).sort().join(''); assert.equal([...texts[0]].sort().join(''), want, 'conjunto de caracteres final incorreto');
  }
});
test('desempenho', () => {
  const t0 = Date.now(); const r = new Replica('p'); for (let i = 0; i < 4000; i++) r.insert(ri(i + 1), 'x'); assert.equal(r.text().length, 4000);
  const a = new Replica('a'), b = new Replica('b'), c = new Replica('c'); const reps = [a, b, c]; const all = [];
  for (let i = 0; i < 1500; i++) { const x = reps[ri(3)]; const len = x.text().length; all.push(rnd() < 0.8 || !len ? x.insert(ri(len + 1), 'k') : x.delete(ri(len))); }
  for (const x of reps) for (const o of shuffle([...all])) x.apply(wire(o));
  assert.equal(a.text(), b.text()); assert.equal(b.text(), c.text()); assert.ok(Date.now() - t0 < 8000, 'lento: ' + (Date.now() - t0));
});
