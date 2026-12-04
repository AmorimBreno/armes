import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, parse, run, RuntimeError } from '../src/index.js';

test('lexer', () => {
  assert.deepEqual(tokenize('let x = 1').map(t => [t.type, t.value, t.line, t.col]),
    [['keyword', 'let', 1, 1], ['ident', 'x', 1, 5], ['op', '=', 1, 7], ['number', 1, 1, 9], ['eof', null, 1, 10]]);
});
test('parser', () => {
  const p = parse('1 + 2 * 3');
  assert.equal(p.type, 'Program');
  assert.equal(p.body[0].type, 'ExprStmt');
  assert.equal(p.body[0].expr.op, '+');
  assert.equal(p.body[0].expr.right.op, '*');
});
test('interpretador', () => {
  const r = run('fn dobro(x) { return x * 2 }\nlet l = map([1, 2, 3], dobro)\nprint("l =", l)\nlen(l)');
  assert.deepEqual(r.output, ['l = [2, 4, 6]']);
  assert.equal(r.value, 3);
  assert.throws(() => run('1 / 0'), RuntimeError);
});
