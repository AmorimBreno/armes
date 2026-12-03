import test from 'node:test';
import assert from 'node:assert/strict';
import { BTree } from '../src/btree.js';

test('construtor com padrões', () => {
  const tree = new BTree();
  assert.equal(tree.size, 0);
  assert.ok(tree.root);
  assert.deepEqual(tree.root.keys, []);
  assert.deepEqual(tree.root.vals, []);
  assert.deepEqual(tree.root.children, []);
});

test('construtor com grau customizado', () => {
  const tree = new BTree(5);
  assert.equal(tree.size, 0);
});

test('construtor com comparador customizado', () => {
  const cmp = (a, b) => b - a;
  const tree = new BTree(3, cmp);
  tree.insert(1, 'a');
  tree.insert(2, 'b');
  assert.deepEqual(tree.keys(), [2, 1]);
});

test('inserir e get em árvore vazia', () => {
  const tree = new BTree(3);
  const isNew = tree.insert(5, 'cinco');
  assert.equal(isNew, true);
  assert.equal(tree.get(5), 'cinco');
  assert.equal(tree.size, 1);
});

test('inserir múltiplas chaves', () => {
  const tree = new BTree(3);
  for (const k of [5, 1, 9, 3, 7, 2, 8]) {
    tree.insert(k, k * 10);
  }
  assert.equal(tree.size, 7);
  assert.deepEqual(tree.keys(), [1, 2, 3, 5, 7, 8, 9]);
});

test('inserir chave duplicada retorna false e atualiza valor', () => {
  const tree = new BTree(3);
  const first = tree.insert(5, 'cinco');
  const second = tree.insert(5, 'CINCO');
  assert.equal(first, true);
  assert.equal(second, false);
  assert.equal(tree.get(5), 'CINCO');
  assert.equal(tree.size, 1);
});

test('has retorna boolean correto', () => {
  const tree = new BTree(3);
  tree.insert(10, 'dez');
  assert.equal(tree.has(10), true);
  assert.equal(tree.has(11), false);
});

test('get retorna undefined para chave inexistente', () => {
  const tree = new BTree(3);
  tree.insert(5, 'cinco');
  assert.equal(tree.get(99), undefined);
});

test('delete remove chave existente', () => {
  const tree = new BTree(3);
  tree.insert(5, 'cinco');
  const removed = tree.delete(5);
  assert.equal(removed, true);
  assert.equal(tree.size, 0);
  assert.equal(tree.has(5), false);
});

test('delete retorna false para chave inexistente', () => {
  const tree = new BTree(3);
  tree.insert(5, 'cinco');
  const removed = tree.delete(99);
  assert.equal(removed, false);
  assert.equal(tree.size, 1);
});

test('entries retorna array de pares em ordem', () => {
  const tree = new BTree(3);
  for (const k of [5, 1, 9, 3]) {
    tree.insert(k, k * 10);
  }
  assert.deepEqual(tree.entries(), [[1, 10], [3, 30], [5, 50], [9, 90]]);
});

test('keys retorna chaves em ordem', () => {
  const tree = new BTree(3);
  for (const k of [5, 1, 9, 3]) {
    tree.insert(k, k * 10);
  }
  assert.deepEqual(tree.keys(), [1, 3, 5, 9]);
});

test('values retorna valores em ordem de chaves', () => {
  const tree = new BTree(3);
  for (const k of [5, 1, 9, 3]) {
    tree.insert(k, k * 10);
  }
  assert.deepEqual(tree.values(), [10, 30, 50, 90]);
});

test('min retorna menor par ou undefined', () => {
  const tree = new BTree(3);
  assert.equal(tree.min(), undefined);
  tree.insert(5, 'cinco');
  tree.insert(3, 'três');
  assert.deepEqual(tree.min(), [3, 'três']);
});

test('max retorna maior par ou undefined', () => {
  const tree = new BTree(3);
  assert.equal(tree.max(), undefined);
  tree.insert(5, 'cinco');
  tree.insert(3, 'três');
  assert.deepEqual(tree.max(), [5, 'cinco']);
});

test('rank conta chaves estritamente menores', () => {
  const tree = new BTree(3);
  for (let i = 0; i < 50; i++) {
    tree.insert(i * 2, i);
  }
  assert.equal(tree.rank(0), 0);
  assert.equal(tree.rank(11), 6);
  assert.equal(tree.rank(100), 50);
});

test('select retorna i-ésima chave (0-based)', () => {
  const tree = new BTree(3);
  for (let i = 0; i < 50; i++) {
    tree.insert(i * 2, i);
  }
  assert.deepEqual(tree.select(0), [0, 0]);
  assert.deepEqual(tree.select(4), [8, 4]);
  assert.deepEqual(tree.select(49), [98, 49]);
});

test('select retorna undefined para índice fora de range', () => {
  const tree = new BTree(3);
  tree.insert(5, 'cinco');
  assert.equal(tree.select(-1), undefined);
  assert.equal(tree.select(1), undefined);
  assert.equal(tree.select(100), undefined);
});

test('range com limites definidos', () => {
  const tree = new BTree(3);
  for (let i = 0; i < 10; i++) {
    tree.insert(i, i * 10);
  }
  const result = tree.range(2, 7);
  assert.deepEqual(result, [[2, 20], [3, 30], [4, 40], [5, 50], [6, 60]]);
});

test('range com lo undefined', () => {
  const tree = new BTree(3);
  for (let i = 0; i < 10; i++) {
    tree.insert(i, i * 10);
  }
  const result = tree.range(undefined, 5);
  assert.deepEqual(result, [[0, 0], [1, 10], [2, 20], [3, 30], [4, 40]]);
});

test('range com hi undefined', () => {
  const tree = new BTree(3);
  for (let i = 0; i < 10; i++) {
    tree.insert(i, i * 10);
  }
  const result = tree.range(7, undefined);
  assert.deepEqual(result, [[7, 70], [8, 80], [9, 90]]);
});

test('range com ambos undefined', () => {
  const tree = new BTree(3);
  for (let i = 0; i < 5; i++) {
    tree.insert(i, i * 10);
  }
  const result = tree.range(undefined, undefined);
  assert.deepEqual(result, [[0, 0], [1, 10], [2, 20], [3, 30], [4, 40]]);
});

test('clear esvazia a árvore', () => {
  const tree = new BTree(3);
  for (let i = 0; i < 10; i++) {
    tree.insert(i, i);
  }
  tree.clear();
  assert.equal(tree.size, 0);
  assert.deepEqual(tree.keys(), []);
});

test('delete em árvore com múltiplas chaves mantém ordem', () => {
  const tree = new BTree(2);
  for (let i = 0; i < 20; i++) {
    tree.insert(i, i);
  }
  tree.delete(10);
  assert.equal(tree.size, 19);
  assert.equal(tree.has(10), false);
  assert.deepEqual(tree.keys(), Array.from({length: 20}, (_, i) => i).filter(i => i !== 10));
});