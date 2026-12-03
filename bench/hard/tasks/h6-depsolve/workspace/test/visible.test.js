import test from 'node:test';
import assert from 'node:assert/strict';
import { satisfies, maxSatisfying, solve, compareVersions } from '../src/solver.js';

test('ranges básicos', () => {
  assert.equal(satisfies('1.2.3', '^1.0.0'), true);
  assert.equal(satisfies('2.0.0', '^1.0.0'), false);
  assert.equal(satisfies('0.2.9', '^0.2.3'), true);
  assert.equal(satisfies('0.3.0', '~0.2.3'), false);
  assert.equal(compareVersions('1.10.0', '1.9.0'), 1);
  assert.equal(maxSatisfying(['1.0.0', '1.5.0', '2.0.0'], '^1.0.0'), '1.5.0');
});
test('resolve simples preferindo o mais novo', () => {
  const reg = { a: { '1.0.0': {}, '1.1.0': {} } };
  assert.deepEqual(solve(reg, { a: '^1.0.0' }), { a: '1.1.0' });
});
test('sem solução', () => {
  assert.equal(solve({ a: { '1.0.0': {} } }, { a: '^2.0.0' }), null);
});
