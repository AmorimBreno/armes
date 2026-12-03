import test from 'node:test';
import assert from 'node:assert/strict';
import { Replica } from '../src/rga.js';

test('edição local', () => {
  const a = new Replica('a'); a.insertText(0, 'abc'); a.insert(1, 'X'); a.delete(0);
  assert.equal(a.text(), 'Xbc');
});
test('duas réplicas convergem', () => {
  const a = new Replica('a'), b = new Replica('b');
  const o1 = a.insertText(0, 'hi'); for (const o of o1) b.apply(o);
  const oa = a.insert(2, '!'), ob = b.insert(0, '>');
  b.apply(oa); a.apply(ob);
  assert.equal(a.text(), b.text()); assert.equal(a.text(), '>hi!');
});
