import test from 'node:test';
import assert from 'node:assert/strict';
import { satisfies, maxSatisfying, solve, compareVersions } from '../src/solver.js';

test('compareVersions: versão igual retorna 0', () => {
  assert.equal(compareVersions('1.2.3', '1.2.3'), 0);
  assert.equal(compareVersions('0.0.0', '0.0.0'), 0);
  assert.equal(compareVersions('10.20.30', '10.20.30'), 0);
});

test('compareVersions: primeira maior retorna 1', () => {
  assert.equal(compareVersions('2.0.0', '1.9.9'), 1);
  assert.equal(compareVersions('1.3.0', '1.2.9'), 1);
  assert.equal(compareVersions('1.2.4', '1.2.3'), 1);
});

test('compareVersions: primeira menor retorna -1', () => {
  assert.equal(compareVersions('1.9.9', '2.0.0'), -1);
  assert.equal(compareVersions('1.2.9', '1.3.0'), -1);
  assert.equal(compareVersions('1.2.3', '1.2.4'), -1);
});

test('satisfies: range vazio aceita qualquer versão', () => {
  assert.equal(satisfies('1.2.3', ''), true);
  assert.equal(satisfies('0.0.0', ''), true);
  assert.equal(satisfies('999.999.999', ''), true);
});

test('satisfies: asterisco aceita qualquer versão', () => {
  assert.equal(satisfies('1.2.3', '*'), true);
  assert.equal(satisfies('0.0.0', '*'), true);
  assert.equal(satisfies('1.0.0', 'x'), true);
  assert.equal(satisfies('2.3.4', 'X'), true);
});

test('satisfies: versão exata com =', () => {
  assert.equal(satisfies('1.2.3', '=1.2.3'), true);
  assert.equal(satisfies('1.2.4', '=1.2.3'), false);
  assert.equal(satisfies('1.2.3', '1.2.3'), true);
});

test('satisfies: operadores de comparação simples', () => {
  assert.equal(satisfies('1.2.4', '>1.2.3'), true);
  assert.equal(satisfies('1.2.3', '>1.2.3'), false);
  assert.equal(satisfies('1.2.3', '>=1.2.3'), true);
  assert.equal(satisfies('1.2.2', '>=1.2.3'), false);
  assert.equal(satisfies('1.2.2', '<1.2.3'), true);
  assert.equal(satisfies('1.2.3', '<1.2.3'), false);
  assert.equal(satisfies('1.2.3', '<=1.2.3'), true);
  assert.equal(satisfies('1.2.4', '<=1.2.3'), false);
});

test('satisfies: til (~) com versão completa', () => {
  assert.equal(satisfies('1.2.3', '~1.2.3'), true);
  assert.equal(satisfies('1.2.4', '~1.2.3'), true);
  assert.equal(satisfies('1.3.0', '~1.2.3'), false);
  assert.equal(satisfies('2.2.3', '~1.2.3'), false);
});

test('satisfies: til (~) com versão parcial', () => {
  assert.equal(satisfies('1.2.0', '~1.2'), true);
  assert.equal(satisfies('1.2.5', '~1.2'), true);
  assert.equal(satisfies('1.3.0', '~1.2'), false);
  assert.equal(satisfies('1.0.0', '~1'), true);
  assert.equal(satisfies('1.9.9', '~1'), true);
  assert.equal(satisfies('2.0.0', '~1'), false);
});

test('satisfies: circunflexo (^) com versão completa', () => {
  assert.equal(satisfies('1.2.3', '^1.2.3'), true);
  assert.equal(satisfies('1.9.9', '^1.2.3'), true);
  assert.equal(satisfies('2.0.0', '^1.2.3'), false);
  assert.equal(satisfies('0.2.3', '^0.2.3'), true);
  assert.equal(satisfies('0.3.0', '^0.2.3'), false);
  assert.equal(satisfies('0.0.3', '^0.0.3'), true);
  assert.equal(satisfies('0.0.4', '^0.0.3'), false);
});

test('satisfies: circunflexo (^) com versão parcial', () => {
  assert.equal(satisfies('1.2.0', '^1.2'), true);
  assert.equal(satisfies('1.9.9', '^1.2'), true);
  assert.equal(satisfies('2.0.0', '^1.2'), false);
  assert.equal(satisfies('0.2.0', '^0.2'), true);
  assert.equal(satisfies('0.3.0', '^0.2'), false);
  assert.equal(satisfies('0.0.0', '^0.0'), true);
  assert.equal(satisfies('0.1.0', '^0.0'), false);
  assert.equal(satisfies('1.0.0', '^0'), true);
  assert.equal(satisfies('1.5.0', '^1.x'), true);
  assert.equal(satisfies('2.0.0', '^1.x'), false);
});

test('satisfies: versão parcial sem operador', () => {
  assert.equal(satisfies('1.2.0', '1.2'), true);
  assert.equal(satisfies('1.2.5', '1.2'), true);
  assert.equal(satisfies('1.3.0', '1.2'), false);
  assert.equal(satisfies('1.0.0', '1'), true);
  assert.equal(satisfies('1.9.9', '1'), true);
  assert.equal(satisfies('2.0.0', '1'), false);
});

test('satisfies: versão parcial com operadores', () => {
  assert.equal(satisfies('1.3.0', '>1.2'), true);
  assert.equal(satisfies('1.2.0', '>1.2'), false);
  assert.equal(satisfies('1.2.0', '>=1.2'), true);
  assert.equal(satisfies('1.1.9', '>=1.2'), false);
  assert.equal(satisfies('1.2.9', '<1.2'), false);
  assert.equal(satisfies('1.1.9', '<1.2'), true);
  assert.equal(satisfies('1.9.9', '<=1.2'), true);
  assert.equal(satisfies('1.3.0', '<=1.2'), false);
  assert.equal(satisfies('1.9.9', '<=1'), true);
  assert.equal(satisfies('2.0.0', '<=1'), false);
  assert.equal(satisfies('2.0.0', '>1'), true);
  assert.equal(satisfies('1.9.9', '>1'), false);
});

test('satisfies: hífen (range)', () => {
  assert.equal(satisfies('1.2.3', '1.2.3 - 2.3.4'), true);
  assert.equal(satisfies('2.0.0', '1.2.3 - 2.3.4'), true);
  assert.equal(satisfies('2.3.4', '1.2.3 - 2.3.4'), true);
  assert.equal(satisfies('1.2.2', '1.2.3 - 2.3.4'), false);
  assert.equal(satisfies('2.3.5', '1.2.3 - 2.3.4'), false);
  assert.equal(satisfies('1.2.0', '1.2 - 2.3.4'), true);
  assert.equal(satisfies('2.3.9', '1.2.3 - 2.3'), true);
  assert.equal(satisfies('2.4.0', '1.2.3 - 2.3'), false);
  assert.equal(satisfies('2.9.9', '1.2.3 - 2'), true);
  assert.equal(satisfies('3.0.0', '1.2.3 - 2'), false);
});

test('satisfies: alternativas com ||', () => {
  assert.equal(satisfies('1.0.0', '^1.0.0 || ^2.0.0'), true);
  assert.equal(satisfies('2.5.0', '^1.0.0 || ^2.0.0'), true);
  assert.equal(satisfies('3.0.0', '^1.0.0 || ^2.0.0'), false);
  assert.equal(satisfies('0.5.0', '1.0.0 || 0.5.0'), true);
});

test('satisfies: múltiplos comparadores (AND)', () => {
  assert.equal(satisfies('1.5.0', '>=1.0.0 <2.0.0'), true);
  assert.equal(satisfies('2.0.0', '>=1.0.0 <2.0.0'), false);
  assert.equal(satisfies('0.9.0', '>=1.0.0 <2.0.0'), false);
  assert.equal(satisfies('1.2.3', '>1.0.0 <=1.5.0'), true);
  assert.equal(satisfies('1.0.0', '>1.0.0 <=1.5.0'), false);
});

test('satisfies: range inválido lança TypeError', () => {
  assert.throws(() => satisfies('1.0.0', 'invalid'), TypeError);
  assert.throws(() => satisfies('1.0.0', '1.2.3.4'), TypeError);
  assert.throws(() => satisfies('1.0.0', '>>1.0.0'), TypeError);
});

test('maxSatisfying: retorna maior versão que satisfaz', () => {
  assert.equal(maxSatisfying(['1.0.0', '1.5.0', '2.0.0'], '^1.0.0'), '1.5.0');
  assert.equal(maxSatisfying(['0.1.0', '0.2.0', '0.3.0'], '^0.2.0'), '0.2.0');
  assert.equal(maxSatisfying(['1.0.0', '2.0.0', '3.0.0'], '2.0.0'), '2.0.0');
});

test('maxSatisfying: retorna null se nenhuma satisfaz', () => {
  assert.equal(maxSatisfying(['1.0.0', '1.5.0'], '^2.0.0'), null);
  assert.equal(maxSatisfying([], '^1.0.0'), null);
});

test('maxSatisfying: array vazio retorna null', () => {
  assert.equal(maxSatisfying([], '*'), null);
});

test('solve: resolução simples preferindo versão mais nova', () => {
  const reg = { a: { '1.0.0': {}, '1.1.0': {} } };
  assert.deepEqual(solve(reg, { a: '^1.0.0' }), { a: '1.1.0' });
});

test('solve: sem solução quando versão não satisfaz', () => {
  assert.equal(solve({ a: { '1.0.0': {} } }, { a: '^2.0.0' }), null);
});

test('solve: sem solução quando pacote não existe', () => {
  assert.equal(solve({}, { a: '^1.0.0' }), null);
});

test('solve: sem solução quando versão não existe no registro', () => {
  assert.equal(solve({ a: { '1.0.0': {} } }, { a: '2.0.0' }), null);
});

test('solve: com dependências simples', () => {
  const reg = {
    a: { '1.0.0': { b: '^1.0.0' } },
    b: { '1.0.0': {}, '1.1.0': {} }
  };
  const result = solve(reg, { a: '1.0.0' });
  assert.deepEqual(result, { a: '1.0.0', b: '1.1.0' });
});

test('solve: sem solução quando dependência não satisfaz', () => {
  const reg = {
    a: { '1.0.0': { b: '^2.0.0' } },
    b: { '1.0.0': {} }
  };
  assert.equal(solve(reg, { a: '1.0.0' }), null);
});

test('solve: com dependências transitivas', () => {
  const reg = {
    a: { '1.0.0': { b: '1.0.0' } },
    b: { '1.0.0': { c: '1.0.0' } },
    c: { '1.0.0': {} }
  };
  const result = solve(reg, { a: '1.0.0' });
  assert.deepEqual(result, { a: '1.0.0', b: '1.0.0', c: '1.0.0' });
});

test('solve: com ciclos de dependências', () => {
  const reg = {
    a: { '1.0.0': { b: '1.0.0' } },
    b: { '1.0.0': { a: '1.0.0' } }
  };
  const result = solve(reg, { a: '1.0.0' });
  assert.deepEqual(result, { a: '1.0.0', b: '1.0.0' });
});

test('solve: pacote depende de si mesmo', () => {
  const reg = {
    a: { '1.0.0': { a: '1.0.0' } }
  };
  const result = solve(reg, { a: '1.0.0' });
  assert.deepEqual(result, { a: '1.0.0' });
});

test('solve: múltiplas raízes', () => {
  const reg = {
    a: { '1.0.0': {} },
    b: { '2.0.0': {} }
  };
  const result = solve(reg, { a: '1.0.0', b: '2.0.0' });
  assert.deepEqual(result, { a: '1.0.0', b: '2.0.0' });
});

test('solve: múltiplas raízes com dependências compartilhadas', () => {
  const reg = {
    a: { '1.0.0': { c: '^1.0.0' } },
    b: { '1.0.0': { c: '^1.0.0' } },
    c: { '1.0.0': {}, '1.1.0': {} }
  };
  const result = solve(reg, { a: '1.0.0', b: '1.0.0' });
  assert.deepEqual(result, { a: '1.0.0', b: '1.0.0', c: '1.1.0' });
});

test('solve: sem solução quando raízes têm dependências conflitantes', () => {
  const reg = {
    a: { '1.0.0': { c: '^1.0.0' } },
    b: { '1.0.0': { c: '^2.0.0' } },
    c: { '1.0.0': {}, '2.0.0': {} }
  };
  assert.equal(solve(reg, { a: '1.0.0', b: '1.0.0' }), null);
});

test('solve: só inclui pacotes alcançáveis', () => {
  const reg = {
    a: { '1.0.0': { b: '1.0.0' } },
    b: { '1.0.0': {} },
    c: { '1.0.0': {} }
  };
  const result = solve(reg, { a: '1.0.0' });
  assert.deepEqual(result, { a: '1.0.0', b: '1.0.0' });
  assert(!result.hasOwnProperty('c'));
});

test('solve: múltiplas versões de um pacote, escolhe compatível', () => {
  const reg = {
    a: { '1.0.0': { b: '^1.0.0' } },
    b: { '1.0.0': {}, '1.5.0': {}, '2.0.0': {} }
  };
  const result = solve(reg, { a: '1.0.0' });
  assert.equal(result.b, '1.5.0');
});

test('solve: backtracking quando primeira escolha falha', () => {
  const reg = {
    a: { '1.0.0': { b: '1.0.0' }, '2.0.0': { b: '2.0.0' } },
    b: { '1.0.0': { c: '1.0.0' }, '2.0.0': {} },
    c: { '1.0.0': {} }
  };
  const result = solve(reg, { a: '^1.0.0' });
  assert(result !== null);
  assert(result.a === '2.0.0' || result.a === '1.0.0');
});