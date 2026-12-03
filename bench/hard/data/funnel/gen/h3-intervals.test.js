import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalize,
  union,
  intersect,
  difference,
  symmetricDifference,
  complement,
  contains,
  isSubset,
  measure,
  format,
  parse,
} from '../src/intervals.js';

const I = (lo, hi, loClosed = true, hiClosed = false) => ({
  lo,
  hi,
  loClosed,
  hiClosed,
});

test('normalize: remove intervalos vazios', () => {
  assert.deepEqual(normalize([I(3, 1)]), []);
});

test('normalize: ponto único [2,2]', () => {
  assert.deepEqual(normalize([I(2, 2, true, true)]), [I(2, 2, true, true)]);
});

test('normalize: intervalo vazio (2,2)', () => {
  assert.deepEqual(normalize([I(2, 2, false, false)]), []);
});

test('normalize: intervalo vazio [2,2)', () => {
  assert.deepEqual(normalize([I(2, 2, true, false)]), []);
});

test('normalize: ordena intervalos', () => {
  assert.deepEqual(normalize([I(5, 7), I(1, 3)]), [I(1, 3), I(5, 7)]);
});

test('normalize: funde sobrepostos', () => {
  assert.deepEqual(normalize([I(3, 5), I(1, 4)]), [I(1, 5)]);
});

test('normalize: não funde quando falta ponto', () => {
  assert.deepEqual(normalize([I(1, 2, true, false), I(2, 3, false, true)]), [
    I(1, 2, true, false),
    I(2, 3, false, true),
  ]);
});

test('normalize: funde quando toca e um contém', () => {
  assert.deepEqual(normalize([I(1, 2, true, true), I(2, 3, false, true)]), [
    I(1, 3, true, true),
  ]);
});

test('normalize: infinitos sempre abertos', () => {
  const result = normalize([I(-Infinity, 5, true, false)]);
  assert.equal(result[0].loClosed, false);
  assert.equal(result[0].hiClosed, false);
});

test('normalize: não modifica entrada', () => {
  const input = [I(3, 5), I(1, 4)];
  const original = JSON.stringify(input);
  normalize(input);
  assert.equal(JSON.stringify(input), original);
});

test('union: dois intervalos disjuntos', () => {
  assert.deepEqual(union([I(1, 2)], [I(3, 4)]), [I(1, 2), I(3, 4)]);
});

test('union: intervalos sobrepostos', () => {
  assert.deepEqual(union([I(1, 3)], [I(2, 4)]), [I(1, 4)]);
});

test('union: um contém o outro', () => {
  assert.deepEqual(union([I(1, 5)], [I(2, 3)]), [I(1, 5)]);
});

test('intersect: intervalos disjuntos', () => {
  assert.deepEqual(intersect([I(1, 2)], [I(3, 4)]), []);
});

test('intersect: intervalos sobrepostos', () => {
  assert.deepEqual(intersect([I(1, 3)], [I(2, 4)]), [I(2, 3)]);
});

test('intersect: um contém o outro', () => {
  assert.deepEqual(intersect([I(1, 5)], [I(2, 3)]), [I(2, 3)]);
});

test('difference: a - b disjuntos', () => {
  assert.deepEqual(difference([I(1, 3)], [I(4, 5)]), [I(1, 3)]);
});

test('difference: b contém a', () => {
  assert.deepEqual(difference([I(2, 3)], [I(1, 5)]), []);
});

test('difference: a contém b', () => {
  assert.deepEqual(difference([I(1, 5)], [I(2, 3)]), [
    I(1, 2, true, false),
    I(3, 5, false, true),
  ]);
});

test('symmetricDifference: disjuntos', () => {
  assert.deepEqual(symmetricDifference([I(1, 2)], [I(3, 4)]), [I(1, 2), I(3, 4)]);
});

test('symmetricDifference: sobrepostos', () => {
  const result = symmetricDifference([I(1, 3)], [I(2, 4)]);
  assert.deepEqual(result, [I(1, 2, true, false), I(3, 4, false, true)]);
});

test('complement: vazio', () => {
  assert.deepEqual(complement([]), [I(-Infinity, Infinity, false, false)]);
});

test('complement: intervalo finito', () => {
  assert.deepEqual(complement([I(2, 5)]), [
    I(-Infinity, 2, false, false),
    I(5, Infinity, false, false),
  ]);
});

test('complement: ponto único', () => {
  assert.deepEqual(complement([I(3, 3, true, true)]), [
    I(-Infinity, 3, false, false),
    I(3, Infinity, false, false),
  ]);
});

test('contains: ponto dentro', () => {
  assert.equal(contains([I(1, 5)], 3), true);
});

test('contains: ponto fora', () => {
  assert.equal(contains([I(1, 5)], 6), false);
});

test('contains: ponto na borda aberta', () => {
  assert.equal(contains([I(1, 5, true, false)], 5), false);
});

test('contains: ponto na borda fechada', () => {
  assert.equal(contains([I(1, 5, true, true)], 5), true);
});

test('contains: múltiplos intervalos', () => {
  assert.equal(contains([I(1, 2), I(4, 5)], 4.5), true);
  assert.equal(contains([I(1, 2), I(4, 5)], 3), false);
});

test('isSubset: a ⊆ b verdadeiro', () => {
  assert.equal(isSubset([I(2, 3)], [I(1, 5)]), true);
});

test('isSubset: a ⊆ b falso', () => {
  assert.equal(isSubset([I(1, 5)], [I(2, 3)]), false);
});

test('isSubset: vazio é subconjunto de tudo', () => {
  assert.equal(isSubset([], [I(1, 5)]), true);
});

test('isSubset: tudo é subconjunto de si mesmo', () => {
  assert.equal(isSubset([I(1, 5)], [I(1, 5)]), true);
});

test('measure: intervalo simples', () => {
  assert.equal(measure([I(1, 5)]), 4);
});

test('measure: múltiplos intervalos', () => {
  assert.equal(measure([I(1, 3), I(5, 7)]), 4);
});

test('measure: ponto único', () => {
  assert.equal(measure([I(3, 3, true, true)]), 0);
});

test('measure: ilimitado', () => {
  assert.equal(measure([I(-Infinity, 5)]), Infinity);
});

test('measure: vazio', () => {
  assert.equal(measure([]), 0);
});

test('format: intervalo simples', () => {
  assert.equal(format([I(1, 5)]), '[1, 5)');
});

test('format: ponto único', () => {
  assert.equal(format([I(3, 3, true, true)]), '{3}');
});

test('format: múltiplos intervalos', () => {
  assert.equal(format([I(1, 2), I(4, 5)]), '[1, 2) ∪ [4, 5)');
});

test('format: infinito negativo', () => {
  assert.equal(format([I(-Infinity, 5)]), '(-∞, 5)');
});

test('format: infinito positivo', () => {
  assert.equal(format([I(2, Infinity)]), '[2, +∞)');
});

test('format: vazio', () => {
  assert.equal(format([]), '∅');
});

test('format: ambos infinitos', () => {
  assert.equal(format([I(-Infinity, Infinity, false, false)]), '(-∞, +∞)');
});

test('parse: intervalo simples', () => {
  assert.deepEqual(parse('[1, 5)'), [I(1, 5)]);
});

test('parse: ponto único', () => {
  assert.deepEqual(parse('{3}'), [I(3, 3, true, true)]);
});

test('parse: múltiplos intervalos com U', () => {
  assert.deepEqual(parse('[1, 2) U [4, 5)'), [I(1, 2), I(4, 5)]);
});

test('parse: múltiplos intervalos com ∪', () => {
  assert.deepEqual(parse('[1, 2) ∪ [4, 5)'), [I(1, 2), I(4, 5)]);
});

test('parse: infinito com -inf', () => {
  assert.deepEqual(parse('(-inf, 5)'), [I(-Infinity, 5, false, false)]);
});

test('parse: infinito com +inf', () => {
  assert.deepEqual(parse('[2, +inf)'), [I(2, Infinity, true, false)]);
});

test('parse: infinito com ∞', () => {
  assert.deepEqual(parse('(-∞, 5]'), [I(-Infinity, 5, false, true)]);
});

test('parse: vazio', () => {
  assert.deepEqual(parse('∅'), []);
});

test('parse: espaços extras', () => {
  assert.deepEqual(parse('  [ 1 , 5 )  '), [I(1, 5)]);
});

test('parse: números decimais', () => {
  assert.deepEqual(parse('[1.5, 3.7)'), [I(1.5, 3.7)]);
});

test('parse: números negativos', () => {
  assert.deepEqual(parse('[-5, -2)'), [I(-5, -2)]);
});

test('parse: sintaxe inválida lança erro', () => {
  assert.throws(() => parse('[1, 5'), SyntaxError);
});

test('parse: intervalo inválido lança erro', () => {
  assert.throws(() => parse('[5, 1)'), SyntaxError);
});

test('parse: normaliza resultado', () => {
  assert.deepEqual(parse('[1, 3) ∪ [3, 5)'), [I(1, 5)]);
});

test('format/parse roundtrip', () => {
  const original = [I(1, 2), I(4, 5, true, true)];
  const formatted = format(original);
  const parsed = parse(formatted);
  assert.deepEqual(parsed, original);
});

test('complex union with multiple overlaps', () => {
  const a = [I(1, 3), I(5, 7)];
  const b = [I(2, 6)];
  assert.deepEqual(union(a, b), [I(1, 7)]);
});

test('complex intersect with multiple intervals', () => {
  const a = [I(1, 5), I(7, 10)];
  const b = [I(3, 8)];
  assert.deepEqual(intersect(a, b), [I(3, 5), I(7, 8)]);
});

test('difference creates multiple intervals', () => {
  const a = [I(1, 10)];
  const b = [I(3, 4), I(6, 7)];
  assert.deepEqual(difference(a, b), [
    I(1, 3, true, false),
    I(4, 6, false, false),
    I(7, 10, false, true),
  ]);
});

test('contains with infinity', () => {
  assert.equal(contains([I(-Infinity, Infinity, false, false)], 1000000), true);
  assert.equal(contains([I(-Infinity, 0, false, false)], -1000000), true);
});

test('isSubset with infinity', () => {
  assert.equal(isSubset([I(1, 5)], [I(-Infinity, Infinity, false, false)]), true);
});

test('measure with multiple intervals and infinity', () => {
  assert.equal(measure([I(1, 2), I(Infinity, Infinity, false, false)]), Infinity);
});