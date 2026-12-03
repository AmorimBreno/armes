import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../src/regex.js';

test('literal e posição', () => {
  const r = compile('b+c').exec('aabbbcd');
  assert.equal(r.index, 2); assert.equal(r.end, 6); assert.deepEqual(r.captures, ['bbbc']);
});
test('captura e alternância', () => {
  assert.deepEqual(compile('(a|ab)(c|bcd)').exec('abcd').captures, ['abcd', 'a', 'bcd']);
});
test('sem correspondência', () => { assert.equal(compile('x').exec('abc'), null); });
test('padrão inválido', () => { assert.throws(() => compile('(a'), SyntaxError); });
