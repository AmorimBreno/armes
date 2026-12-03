import test from 'node:test';
import assert from 'node:assert/strict';
import { BTree } from '../src/btree.js';

test('inserir e buscar', () => {
  const t = new BTree(2);
  for (const k of [5, 1, 9, 3, 7, 2, 8]) t.insert(k, k * 10);
  assert.equal(t.get(3), 30); assert.equal(t.size, 7); assert.equal(t.has(4), false);
  assert.deepEqual(t.keys(), [1, 2, 3, 5, 7, 8, 9]);
});
test('remover', () => {
  const t = new BTree(2);
  for (let i = 0; i < 20; i++) t.insert(i, i);
  assert.equal(t.delete(10), true); assert.equal(t.delete(10), false);
  assert.equal(t.size, 19); assert.equal(t.has(10), false);
});
test('rank e select', () => {
  const t = new BTree(3);
  for (let i = 0; i < 50; i++) t.insert(i * 2, i);
  assert.equal(t.rank(11), 6); assert.deepEqual(t.select(4), [8, 4]);
});
