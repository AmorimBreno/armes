import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../src/regex.js';

test('literal simples', () => {
  const r = compile('abc').exec('xabcy');
  assert.equal(r.index, 1);
  assert.equal(r.end, 4);
  assert.deepEqual(r.captures, ['abc']);
});

test('literal sem correspondência', () => {
  assert.equal(compile('xyz').exec('abc'), null);
});

test('ponto casa qualquer caractere exceto quebra de linha', () => {
  const r = compile('a.c').exec('abc');
  assert.equal(r.index, 0);
  assert.deepEqual(r.captures, ['abc']);
});

test('ponto não casa quebra de linha sem flag s', () => {
  assert.equal(compile('a.c').exec('a\nc'), null);
});

test('ponto casa quebra de linha com flag s', () => {
  const r = compile('a.c', 's').exec('a\nc');
  assert.equal(r.index, 0);
  assert.deepEqual(r.captures, ['a\nc']);
});

test('escape literal de caractere especial', () => {
  const r = compile('a\\.b').exec('a.b');
  assert.equal(r.index, 0);
  assert.deepEqual(r.captures, ['a.b']);
});

test('quantificador guloso +', () => {
  const r = compile('b+c').exec('aabbbcd');
  assert.equal(r.index, 2);
  assert.equal(r.end, 6);
  assert.deepEqual(r.captures, ['bbbc']);
});

test('quantificador guloso *', () => {
  const r = compile('ab*c').exec('ac');
  assert.equal(r.index, 0);
  assert.deepEqual(r.captures, ['ac']);
});

test('quantificador guloso ?', () => {
  const r = compile('ab?c').exec('abc');
  assert.equal(r.index, 0);
  assert.deepEqual(r.captures, ['abc']);
});

test('quantificador preguiçoso +?', () => {
  const r = compile('b+?c').exec('aabbbcd');
  assert.equal(r.index, 2);
  assert.equal(r.end, 4);
  assert.deepEqual(r.captures, ['bbc']);
});

test('grupo de captura simples', () => {
  const r = compile('(abc)').exec('xabcy');
  assert.equal(r.index, 1);
  assert.deepEqual(r.captures, ['abc', 'abc']);
});

test('múltiplos grupos de captura', () => {
  const r = compile('(a)(b)(c)').exec('abc');
  assert.deepEqual(r.captures, ['abc', 'a', 'b', 'c']);
});

test('grupo não-captura', () => {
  const r = compile('(?:ab)c').exec('abc');
  assert.deepEqual(r.captures, ['abc']);
});

test('alternância com primeira opção', () => {
  const r = compile('(a|ab)(c|bcd)').exec('abcd');
  assert.deepEqual(r.captures, ['abcd', 'a', 'bcd']);
});

test('alternância com segunda opção', () => {
  const r = compile('(cat|dog)').exec('dog');
  assert.deepEqual(r.captures, ['dog', 'dog']);
});

test('classe de caracteres simples', () => {
  const r = compile('[abc]').exec('xby');
  assert.equal(r.index, 1);
  assert.deepEqual(r.captures, ['b']);
});

test('classe negada', () => {
  const r = compile('[^abc]').exec('abc');
  assert.equal(r, null);
});

test('intervalo em classe', () => {
  const r = compile('[a-z]').exec('A5b');
  assert.equal(r.index, 2);
  assert.deepEqual(r.captures, ['b']);
});

test('escape \\d em classe', () => {
  const r = compile('[\\d]').exec('a5b');
  assert.equal(r.index, 1);
  assert.deepEqual(r.captures, ['5']);
});

test('escape \\w fora de classe', () => {
  const r = compile('\\w+').exec('abc_123');
  assert.deepEqual(r.captures, ['abc_123']);
});

test('escape \\s fora de classe', () => {
  const r = compile('a\\sb').exec('a b');
  assert.deepEqual(r.captures, ['a b']);
});

test('âncora ^ no início', () => {
  const r = compile('^abc').exec('abc');
  assert.equal(r.index, 0);
});

test('âncora ^ não casa no meio', () => {
  assert.equal(compile('^abc').exec('xabc'), null);
});

test('âncora $ no fim', () => {
  const r = compile('abc$').exec('xabc');
  assert.equal(r.index, 1);
});

test('âncora $ não casa antes do fim', () => {
  assert.equal(compile('abc$').exec('abcx'), null);
});

test('âncora \\b em limite de palavra', () => {
  const r = compile('\\bcat\\b').exec('the cat sat');
  assert.equal(r.index, 4);
});

test('retrorreferência \\1', () => {
  const r = compile('(.)\\1').exec('aabbcc');
  assert.equal(r.index, 0);
  assert.deepEqual(r.captures, ['aa', 'a']);
});

test('retrorreferência a grupo não participante', () => {
  const r = compile('(a)?\\1').exec('');
  assert.equal(r.index, 0);
  assert.deepEqual(r.captures, ['', undefined]);
});

test('lookahead positivo', () => {
  const r = compile('a(?=b)').exec('ab');
  assert.equal(r.index, 0);
  assert.deepEqual(r.captures, ['a']);
});

test('lookahead positivo falha', () => {
  assert.equal(compile('a(?=b)').exec('ac'), null);
});

test('lookahead negativo', () => {
  const r = compile('a(?!b)').exec('ac');
  assert.equal(r.index, 0);
  assert.deepEqual(r.captures, ['a']);
});

test('lookahead negativo falha', () => {
  assert.equal(compile('a(?!b)').exec('ab'), null);
});

test('flag i ignora maiúsculas', () => {
  const r = compile('ABC', 'i').exec('abc');
  assert.equal(r.index, 0);
});

test('flag m âncora ^ em quebra de linha', () => {
  const r = compile('^abc', 'm').exec('x\nabc');
  assert.equal(r.index, 2);
});

test('flag m âncora $ em quebra de linha', () => {
  const r = compile('abc$', 'm').exec('abc\nx');
  assert.equal(r.index, 0);
});

test('quantificador {n}', () => {
  const r = compile('a{3}').exec('aaaa');
  assert.equal(r.index, 0);
  assert.deepEqual(r.captures, ['aaa']);
});

test('quantificador {n,}', () => {
  const r = compile('a{2,}').exec('aaaa');
  assert.deepEqual(r.captures, ['aaaa']);
});

test('quantificador {n,m}', () => {
  const r = compile('a{2,3}').exec('aaaa');
  assert.deepEqual(r.captures, ['aaa']);
});

test('quantificador {n,m}? preguiçoso', () => {
  const r = compile('a{2,3}?').exec('aaaa');
  assert.deepEqual(r.captures, ['aa']);
});

test('escape \\n', () => {
  const r = compile('a\\nb').exec('a\nb');
  assert.equal(r.index, 0);
});

test('escape \\t', () => {
  const r = compile('a\\tb').exec('a\tb');
  assert.equal(r.index, 0);
});

test('escape \\xHH', () => {
  const r = compile('\\x41').exec('A');
  assert.equal(r.index, 0);
});

test('escape \\uHHHH', () => {
  const r = compile('\\u0041').exec('A');
  assert.equal(r.index, 0);
});

test('parêntese não fechado lança SyntaxError', () => {
  assert.throws(() => compile('(abc'), SyntaxError);
});

test('classe não fechada lança SyntaxError', () => {
  assert.throws(() => compile('[abc'), SyntaxError);
});

test('quantificador sem alvo lança SyntaxError', () => {
  assert.throws(() => compile('*abc'), SyntaxError);
});

test('{n,m} com n > m lança SyntaxError', () => {
  assert.throws(() => compile('a{2,1}'), SyntaxError);
});

test('barra invertida no final lança SyntaxError', () => {
  assert.throws(() => compile('abc\\'), SyntaxError);
});

test('flag desconhecida lança SyntaxError', () => {
  assert.throws(() => compile('abc', 'x'), SyntaxError);
});

test('retrorreferência a grupo inexistente lança SyntaxError', () => {
  assert.throws(() => compile('\\5'), SyntaxError);
});

test('exec com parâmetro start', () => {
  const r = compile('b').exec('abbc', 2);
  assert.equal(r.index, 2);
});

test('exec com start além da correspondência', () => {
  assert.equal(compile('a').exec('abc', 2), null);
});

test('captura em grupo quantificado é zerada a cada iteração', () => {
  const r = compile('(a)+').exec('aaa');
  assert.deepEqual(r.captures, ['aaa', 'a']);
});

test('iteração vazia após mínimo é rejeitada', () => {
  const r = compile('a+').exec('aaa');
  assert.deepEqual(r.captures, ['aaa']);
});

test('classe com hífen no início', () => {
  const r = compile('[-abc]').exec('-');
  assert.equal(r.index, 0);
});

test('classe com hífen no fim', () => {
  const r = compile('[abc-]').exec('-');
  assert.equal(r.index, 0);
});

test('\\D nega \\d', () => {
  const r = compile('\\D').exec('a');
  assert.equal(r.index, 0);
});

test('\\W nega \\w', () => {
  const r = compile('\\W').exec('!');
  assert.equal(r.index, 0);
});

test('\\S nega \\s', () => {
  const r = compile('\\S').exec('a');
  assert.equal(r.index, 0);
});

test('\\b em limite de palavra no início', () => {
  const r = compile('\\bcat').exec('cat');
  assert.equal(r.index, 0);
});

test('\\B não em limite de palavra', () => {
  const r = compile('\\Bcat').exec('scat');
  assert.equal(r.index, 1);
});

test('captura em lookahead positivo persiste', () => {
  const r = compile('(a)(?=b)b').exec('ab');
  assert.deepEqual(r.captures, ['ab', 'a']);
});

test('captura em lookahead negativo não persiste', () => {
  const r = compile('(?!(a))b').exec('b');
  assert.deepEqual(r.captures, ['b', undefined]);
});

test('múltiplas alternâncias', () => {
  const r = compile('(a|b|c)').exec('b');
  assert.deepEqual(r.captures, ['b', 'b']);
});

test('escape \\0 para nulo', () => {
  const r = compile('a\\0b').exec('a\0b');
  assert.equal(r.index, 0);
});

test('escape \\v para vertical tab', () => {
  const r = compile('a\\vb').exec('a\vb');
  assert.equal(r.index, 0);
});

test('escape \\f para form feed', () => {
  const r = compile('a\\fb').exec('a\fb');
  assert.equal(r.index, 0);
});

test('escape \\r para carriage return', () => {
  const r = compile('a\\rb').exec('a\rb');
  assert.equal(r.index, 0);
});