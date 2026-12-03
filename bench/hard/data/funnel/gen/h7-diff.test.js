import test from 'node:test';
import assert from 'node:assert/strict';
import { diff, patch, invert, hunks } from '../src/diff.js';

test('diff arrays vazios', () => {
  const ops = diff([], []);
  assert.deepEqual(ops, []);
});

test('diff a vazio', () => {
  const ops = diff([], ['x', 'y']);
  assert.equal(ops.length, 2);
  assert.equal(ops[0].type, 'insert');
  assert.equal(ops[0].line, 'x');
  assert.equal(ops[1].type, 'insert');
  assert.equal(ops[1].line, 'y');
});

test('diff b vazio', () => {
  const ops = diff(['x', 'y'], []);
  assert.equal(ops.length, 2);
  assert.equal(ops[0].type, 'delete');
  assert.equal(ops[0].line, 'x');
  assert.equal(ops[1].type, 'delete');
  assert.equal(ops[1].line, 'y');
});

test('diff idênticos', () => {
  const a = ['a', 'b', 'c'];
  const ops = diff(a, a);
  assert.equal(ops.length, 3);
  assert.equal(ops.every(o => o.type === 'equal'), true);
});

test('diff simples substituição', () => {
  const a = ['a', 'b', 'c'];
  const b = ['a', 'x', 'c'];
  const ops = diff(a, b);
  assert.deepEqual(patch(a, ops), b);
  const changes = ops.filter(o => o.type !== 'equal');
  assert.equal(changes.length, 2);
});

test('diff mínimo com múltiplas mudanças', () => {
  const a = ['1', '2', '3', '4'];
  const b = ['1', 'a', '3', 'b'];
  const ops = diff(a, b);
  assert.deepEqual(patch(a, ops), b);
  const edits = ops.filter(o => o.type !== 'equal').length;
  assert.equal(edits, 2);
});

test('patch válido consome todas as linhas', () => {
  const a = ['x', 'y', 'z'];
  const b = ['x', 'a', 'z'];
  const ops = diff(a, b);
  assert.deepEqual(patch(a, ops), b);
});

test('patch lança erro se delete não bate', () => {
  const a = ['x', 'y'];
  const ops = [{ type: 'delete', line: 'z' }];
  assert.throws(() => patch(a, ops), Error);
});

test('patch lança erro se equal não bate', () => {
  const a = ['x', 'y'];
  const ops = [{ type: 'equal', line: 'z' }];
  assert.throws(() => patch(a, ops), Error);
});

test('patch lança erro se consome a menos', () => {
  const a = ['x', 'y'];
  const ops = [{ type: 'equal', line: 'x' }];
  assert.throws(() => patch(a, ops), Error);
});

test('patch lança erro se consome a mais', () => {
  const a = ['x'];
  const ops = [
    { type: 'equal', line: 'x' },
    { type: 'delete', line: 'y' }
  ];
  assert.throws(() => patch(a, ops), Error);
});

test('invert troca delete e insert', () => {
  const ops = [
    { type: 'delete', line: 'a' },
    { type: 'insert', line: 'b' },
    { type: 'equal', line: 'c' }
  ];
  const inv = invert(ops);
  assert.equal(inv[0].type, 'insert');
  assert.equal(inv[0].line, 'a');
  assert.equal(inv[1].type, 'delete');
  assert.equal(inv[1].line, 'b');
  assert.equal(inv[2].type, 'equal');
  assert.equal(inv[2].line, 'c');
});

test('invert round-trip', () => {
  const a = ['1', '2', '3'];
  const b = ['1', 'x', '3', 'y'];
  const ops = diff(a, b);
  assert.deepEqual(patch(b, invert(ops)), a);
});

test('hunks sem mudanças', () => {
  const ops = diff(['a'], ['a']);
  assert.deepEqual(hunks(ops), []);
});

test('hunks com uma mudança', () => {
  const a = ['a', 'b', 'c'];
  const b = ['a', 'x', 'c'];
  const ops = diff(a, b);
  const h = hunks(ops, 3);
  assert.equal(h.length, 1);
  assert.equal(h[0].aStart, 1);
  assert.equal(h[0].bStart, 1);
  assert.equal(h[0].aCount, 3);
  assert.equal(h[0].bCount, 3);
});

test('hunks context padrão', () => {
  const a = Array(10).fill('x');
  const b = Array(10).fill('x');
  b[5] = 'y';
  const ops = diff(a, b);
  const h = hunks(ops);
  assert.equal(h.length, 1);
  assert.ok(h[0].aCount <= 7);
  assert.ok(h[0].bCount <= 7);
});

test('hunks context zero', () => {
  const a = ['a', 'b', 'c', 'd', 'e'];
  const b = ['a', 'x', 'c', 'd', 'e'];
  const ops = diff(a, b);
  const h = hunks(ops, 0);
  assert.equal(h.length, 1);
  assert.equal(h[0].aCount, 1);
  assert.equal(h[0].bCount, 1);
});

test('hunks múltiplos grupos próximos', () => {
  const a = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const b = ['a', 'x', 'c', 'd', 'e', 'y', 'g'];
  const ops = diff(a, b);
  const h = hunks(ops, 1);
  assert.ok(h.length >= 1);
  h.forEach(hunk => {
    assert.ok(hunk.aStart >= 1);
    assert.ok(hunk.bStart >= 1);
    assert.ok(hunk.aCount >= 0);
    assert.ok(hunk.bCount >= 0);
  });
});

test('hunks aStart é 1-based', () => {
  const a = ['x', 'y'];
  const b = ['a', 'x', 'y'];
  const ops = diff(a, b);
  const h = hunks(ops, 3);
  assert.equal(h[0].aStart, 1);
  assert.equal(h[0].bStart, 1);
});

test('hunks inserção no topo', () => {
  const a = ['x'];
  const b = ['a', 'x'];
  const ops = diff(a, b);
  const h = hunks(ops, 3);
  assert.equal(h.length, 1);
  assert.equal(h[0].aStart, 1);
  assert.equal(h[0].bStart, 1);
  assert.equal(h[0].aCount, 1);
  assert.equal(h[0].bCount, 2);
});

test('hunks deleção no topo', () => {
  const a = ['a', 'x'];
  const b = ['x'];
  const ops = diff(a, b);
  const h = hunks(ops, 3);
  assert.equal(h.length, 1);
  assert.equal(h[0].aStart, 1);
  assert.equal(h[0].bStart, 1);
});

test('diff e patch round-trip complexo', () => {
  const a = ['linha1', 'linha2', 'linha3', 'linha4', 'linha5'];
  const b = ['linha1', 'novo', 'linha3', 'linha4', 'outro'];
  const ops = diff(a, b);
  assert.deepEqual(patch(a, ops), b);
});