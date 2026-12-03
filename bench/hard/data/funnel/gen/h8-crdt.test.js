import test from 'node:test';
import assert from 'node:assert/strict';
import { Replica } from '../src/rga.js';

test('construtor com id único', () => {
  const a = new Replica('alice');
  const b = new Replica('bob');
  assert.ok(a);
  assert.ok(b);
});

test('insert retorna operação JSON pura', () => {
  const a = new Replica('a');
  const op = a.insert(0, 'x');
  const serialized = JSON.parse(JSON.stringify(op));
  assert.deepEqual(op, serialized);
});

test('insertText retorna lista de operações', () => {
  const a = new Replica('a');
  const ops = a.insertText(0, 'abc');
  assert.equal(Array.isArray(ops), true);
  assert.equal(ops.length, 3);
  ops.forEach(op => {
    const serialized = JSON.parse(JSON.stringify(op));
    assert.deepEqual(op, serialized);
  });
});

test('insertText com string vazia retorna lista vazia', () => {
  const a = new Replica('a');
  const ops = a.insertText(0, '');
  assert.deepEqual(ops, []);
});

test('delete retorna operação JSON pura', () => {
  const a = new Replica('a');
  a.insert(0, 'x');
  const op = a.delete(0);
  const serialized = JSON.parse(JSON.stringify(op));
  assert.deepEqual(op, serialized);
});

test('text() retorna string vazia inicialmente', () => {
  const a = new Replica('a');
  assert.equal(a.text(), '');
});

test('insert local muda text()', () => {
  const a = new Replica('a');
  a.insert(0, 'x');
  assert.equal(a.text(), 'x');
});

test('insertText local muda text()', () => {
  const a = new Replica('a');
  a.insertText(0, 'abc');
  assert.equal(a.text(), 'abc');
});

test('delete local remove caractere', () => {
  const a = new Replica('a');
  a.insertText(0, 'abc');
  a.delete(1);
  assert.equal(a.text(), 'ac');
});

test('insert fora de range lança RangeError', () => {
  const a = new Replica('a');
  a.insertText(0, 'ab');
  assert.throws(() => a.insert(3, 'x'), RangeError);
  assert.throws(() => a.insert(-1, 'x'), RangeError);
});

test('delete fora de range lança RangeError', () => {
  const a = new Replica('a');
  a.insertText(0, 'ab');
  assert.throws(() => a.delete(2), RangeError);
  assert.throws(() => a.delete(-1), RangeError);
});

test('insert com mais de um caractere lança erro', () => {
  const a = new Replica('a');
  assert.throws(() => a.insert(0, 'xy'));
});

test('insert com string vazia lança erro', () => {
  const a = new Replica('a');
  assert.throws(() => a.insert(0, ''));
});

test('apply operação própria já aplicada não muda nada', () => {
  const a = new Replica('a');
  const op = a.insert(0, 'x');
  a.apply(op);
  assert.equal(a.text(), 'x');
});

test('apply operação remota muda text()', () => {
  const a = new Replica('a');
  const b = new Replica('b');
  const op = b.insert(0, 'y');
  a.apply(op);
  assert.equal(a.text(), 'y');
});

test('duas réplicas convergem com operações em ordem', () => {
  const a = new Replica('a');
  const b = new Replica('b');
  const ops = a.insertText(0, 'hi');
  for (const op of ops) b.apply(op);
  const oa = a.insert(2, '!');
  const ob = b.insert(0, '>');
  b.apply(oa);
  a.apply(ob);
  assert.equal(a.text(), b.text());
  assert.equal(a.text(), '>hi!');
});

test('duas réplicas convergem com operações fora de ordem', () => {
  const a = new Replica('a');
  const b = new Replica('b');
  const ops = a.insertText(0, 'ab');
  const oa = a.insert(2, 'x');
  const ob = b.insert(0, 'y');
  b.apply(oa);
  b.apply(ob);
  a.apply(ops[1]);
  a.apply(ops[0]);
  a.apply(ob);
  assert.equal(a.text(), b.text());
});

test('pending() retorna 0 inicialmente', () => {
  const a = new Replica('a');
  assert.equal(a.pending(), 0);
});

test('pending() reflete operações aguardando dependências', () => {
  const a = new Replica('a');
  const b = new Replica('b');
  const op1 = b.insert(0, 'x');
  const op2 = b.insert(1, 'y');
  a.apply(op2);
  assert.equal(a.pending(), 1);
  a.apply(op1);
  assert.equal(a.pending(), 0);
  assert.equal(a.text(), 'xy');
});

test('delete remoto remove caractere', () => {
  const a = new Replica('a');
  const b = new Replica('b');
  const ops = a.insertText(0, 'abc');
  for (const op of ops) b.apply(op);
  const del = a.delete(1);
  b.apply(del);
  assert.equal(b.text(), 'ac');
});

test('caractere removido nunca reaparece', () => {
  const a = new Replica('a');
  const b = new Replica('b');
  a.insertText(0, 'ab');
  const del = a.delete(0);
  const ins = b.insert(0, 'x');
  b.apply(del);
  a.apply(ins);
  assert.equal(a.text(), 'xb');
  assert.equal(b.text(), 'xb');
});

test('sem intercalação: trechos contíguos concorrentes ficam inteiros', () => {
  const a = new Replica('a');
  const b = new Replica('b');
  const opsA = a.insertText(0, 'abc');
  const opsB = b.insertText(0, 'xyz');
  for (const op of opsB) a.apply(op);
  for (const op of opsA) b.apply(op);
  const textA = a.text();
  const textB = b.text();
  assert.equal(textA, textB);
  assert(textA.includes('abc') && textA.includes('xyz'));
  assert(textA.indexOf('abc') === textA.lastIndexOf('a') - 0 || textA.indexOf('xyz') === textA.lastIndexOf('x') - 0);
});

test('apply com duplicatas é idempotente', () => {
  const a = new Replica('a');
  const b = new Replica('b');
  const op = a.insert(0, 'x');
  b.apply(op);
  b.apply(op);
  b.apply(op);
  assert.equal(b.text(), 'x');
});

test('edição local complexa preserva intenção', () => {
  const a = new Replica('a');
  a.insertText(0, 'abc');
  a.insert(1, 'X');
  a.delete(0);
  assert.equal(a.text(), 'Xbc');
});