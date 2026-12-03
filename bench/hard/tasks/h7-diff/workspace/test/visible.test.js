import test from 'node:test';
import assert from 'node:assert/strict';
import { diff, patch, invert, hunks } from '../src/diff.js';

test('diff simples', () => {
  const a = ['a', 'b', 'c'], b = ['a', 'x', 'c'];
  const ops = diff(a, b);
  assert.equal(ops.filter(o => o.type !== 'equal').length, 2);
  assert.deepEqual(patch(a, ops), b);
});
test('invert', () => {
  const a = ['1', '2'], b = ['2', '3'];
  assert.deepEqual(patch(b, invert(diff(a, b))), a);
});
test('hunks sem mudança', () => { assert.deepEqual(hunks(diff(['a'], ['a'])), []); });
