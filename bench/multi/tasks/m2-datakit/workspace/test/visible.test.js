import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPatch, diff, parseQuery, stringifyQuery, renderMarkdown, parseMoney, formatMoney, allocate, wrap, stringWidth } from '../src/index.js';

test('json patch', () => {
  assert.deepEqual(applyPatch({ a: [1] }, [{ op: 'add', path: '/a/-', value: 2 }, { op: 'add', path: '/b', value: 'x' }]), { a: [1, 2], b: 'x' });
  assert.deepEqual(diff({ a: 1 }, { a: 2 }), [{ op: 'replace', path: '/a', value: 2 }]);
});
test('query string', () => {
  assert.deepEqual(parseQuery('a[b]=1&c[]=x&c[]=y'), { a: { b: '1' }, c: ['x', 'y'] });
  assert.equal(stringifyQuery({ a: { b: 'x y' } }), 'a[b]=x%20y');
});
test('markdown', () => {
  assert.equal(renderMarkdown('# Oi\n\n**forte** e `código`'), '<h1>Oi</h1>\n<p><strong>forte</strong> e <code>código</code></p>\n');
});
test('dinheiro', () => {
  assert.equal(parseMoney('R$ 1.234,56'), 123456);
  assert.equal(formatMoney(123456), 'R$ 1.234,56');
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
});
test('texto', () => {
  assert.equal(stringWidth('日本'), 4);
  assert.equal(wrap('aa bb cc', 5), 'aa bb\ncc');
});
