import test from 'node:test';
import assert from 'node:assert/strict';
import { infer } from '../src/infer.js';

test('identidade simples', () => {
  assert.equal(infer('\\x -> x'), 'a -> a');
});

test('composição de funções', () => {
  assert.equal(infer('\\f g x -> f (g x)'), '(a -> b) -> (c -> a) -> c -> b');
});

test('let-polimorfismo com tupla', () => {
  assert.equal(infer('let id = \\x -> x in (id 1, id true)'), '(Int, Bool)');
});

test('occurs check rejeita tipo infinito', () => {
  assert.throws(() => infer('\\x -> x x'), TypeError);
});

test('inteiro literal', () => {
  assert.equal(infer('1'), 'Int');
});

test('booleano true', () => {
  assert.equal(infer('true'), 'Bool');
});

test('booleano false', () => {
  assert.equal(infer('false'), 'Bool');
});

test('lista vazia', () => {
  assert.equal(infer('[]'), '[a]');
});

test('operador + com inteiros', () => {
  assert.equal(infer('1 + 2'), 'Int');
});

test('operador - com inteiros', () => {
  assert.equal(infer('5 - 3'), 'Int');
});

test('operador * com inteiros', () => {
  assert.equal(infer('2 * 3'), 'Int');
});

test('operador < com inteiros', () => {
  assert.equal(infer('1 < 2'), 'Bool');
});

test('operador == polimórfico com inteiros', () => {
  assert.equal(infer('1 == 2'), 'Bool');
});

test('operador == polimórfico com booleanos', () => {
  assert.equal(infer('true == false'), 'Bool');
});

test('operador :: cons lista', () => {
  assert.equal(infer('1 :: []'), '[Int]');
});

test('if-then-else com inteiros', () => {
  assert.equal(infer('if true then 1 else 2'), 'Int');
});

test('if-then-else com booleanos', () => {
  assert.equal(infer('if true then true else false'), 'Bool');
});

test('tupla com dois inteiros', () => {
  assert.equal(infer('(1, 2)'), '(Int, Int)');
});

test('tupla com inteiro e booleano', () => {
  assert.equal(infer('(1, true)'), '(Int, Bool)');
});

test('função fst pré-definida', () => {
  assert.equal(infer('fst'), '(a, b) -> a');
});

test('função snd pré-definida', () => {
  assert.equal(infer('snd'), '(a, b) -> b');
});

test('função head pré-definida', () => {
  assert.equal(infer('head'), '[a] -> a');
});

test('função tail pré-definida', () => {
  assert.equal(infer('tail'), '[a] -> [a]');
});

test('função isNil pré-definida', () => {
  assert.equal(infer('isNil'), '[a] -> Bool');
});

test('função not pré-definida', () => {
  assert.equal(infer('not'), 'Bool -> Bool');
});

test('lambda com múltiplos parâmetros', () => {
  assert.equal(infer('\\x y -> x'), 'a -> b -> a');
});

test('lambda com três parâmetros', () => {
  assert.equal(infer('\\x y z -> z'), 'a -> b -> c -> c');
});

test('aplicação de função', () => {
  assert.equal(infer('(\\x -> x) 1'), 'Int');
});

test('let simples com inteiro', () => {
  assert.equal(infer('let x = 1 in x'), 'Int');
});

test('let com função identidade', () => {
  assert.equal(infer('let id = \\x -> x in id'), 'a -> a');
});

test('let rec com função recursiva', () => {
  assert.equal(infer('let rec f = \\x -> x in f'), 'a -> a');
});

test('variável não definida lança TypeError', () => {
  assert.throws(() => infer('undefined_var'), TypeError);
});

test('tipos incompatíveis em + lança TypeError', () => {
  assert.throws(() => infer('true + 1'), TypeError);
});

test('tipos incompatíveis em == lança TypeError', () => {
  assert.throws(() => infer('1 == true'), TypeError);
});

test('if com condição não-booleana lança TypeError', () => {
  assert.throws(() => infer('if 1 then 2 else 3'), TypeError);
});

test('if com ramos de tipos diferentes lança TypeError', () => {
  assert.throws(() => infer('if true then 1 else true'), TypeError);
});

test('tupla com três elementos lança SyntaxError', () => {
  assert.throws(() => infer('(1, 2, 3)'), SyntaxError);
});

test('lista com múltiplos elementos', () => {
  assert.equal(infer('[1, 2, 3]'), '[Int]');
});

test('lista com tipos incompatíveis lança TypeError', () => {
  assert.throws(() => infer('[1, true]'), TypeError);
});

test('comentário é ignorado', () => {
  assert.equal(infer('1 -- comentário\n+ 2'), 'Int');
});

test('espaços e quebras de linha são ignorados', () => {
  assert.equal(infer('\\  x  ->  x'), 'a -> a');
});

test('aplicação múltipla de função', () => {
  assert.equal(infer('(\\x y -> x) 1 2'), 'Int');
});

test('fst aplicado a tupla', () => {
  assert.equal(infer('fst (1, true)'), 'Int');
});

test('snd aplicado a tupla', () => {
  assert.equal(infer('snd (1, true)'), 'Bool');
});

test('head aplicado a lista', () => {
  assert.equal(infer('head [1, 2]'), 'Int');
});

test('tail aplicado a lista', () => {
  assert.equal(infer('tail [1, 2]'), '[Int]');
});

test('isNil aplicado a lista', () => {
  assert.equal(infer('isNil []'), 'Bool');
});

test('not aplicado a booleano', () => {
  assert.equal(infer('not true'), 'Bool');
});

test('cons com lista vazia', () => {
  assert.equal(infer('1 :: []'), '[Int]');
});

test('cons com lista tipada', () => {
  assert.equal(infer('1 :: [2, 3]'), '[Int]');
});

test('cons com tipos incompatíveis lança TypeError', () => {
  assert.throws(() => infer('true :: [1]'), TypeError);
});

test('subtração com inteiros', () => {
  assert.equal(infer('10 - 5'), 'Int');
});

test('zero menos um', () => {
  assert.equal(infer('0 - 1'), 'Int');
});

test('comparação menor que', () => {
  assert.equal(infer('5 < 10'), 'Bool');
});

test('igualdade com listas', () => {
  assert.equal(infer('[1] == [1]'), 'Bool');
});

test('let com sombreamento de função pré-definida', () => {
  assert.equal(infer('let not = \\x -> x in not'), 'a -> a');
});

test('lambda com parâmetro sombreando pré-definido', () => {
  assert.equal(infer('\\head -> head'), 'a -> a');
});

test('expressão entre parênteses', () => {
  assert.equal(infer('(\\x -> x)'), 'a -> a');
});

test('expressão aritmética entre parênteses', () => {
  assert.equal(infer('(1 + 2)'), 'Int');
});

test('let aninhado', () => {
  assert.equal(infer('let x = 1 in let y = 2 in x'), 'Int');
});

test('lambda aninhada', () => {
  assert.equal(infer('\\x -> \\y -> x'), 'a -> b -> a');
});

test('if aninhado', () => {
  assert.equal(infer('if true then (if false then 1 else 2) else 3'), 'Int');
});

test('variáveis de tipo livres renomeadas em ordem de aparição', () => {
  assert.equal(infer('\\f x -> f x'), '(a -> b) -> a -> b');
});

test('múltiplas variáveis de tipo livres', () => {
  assert.equal(infer('\\x y z -> (x, y, z)'), 'a -> b -> c -> (a, b, c)');
});

test('seta associa à direita', () => {
  assert.equal(infer('\\x y z -> x'), 'a -> b -> c -> a');
});

test('seta com parênteses quando à esquerda de outra seta', () => {
  assert.equal(infer('\\f g -> f g'), '(a -> b) -> a -> b');
});

test('lista de funções', () => {
  assert.equal(infer('[\\x -> x]'), '[(a -> a)]');
});

test('tupla de funções', () => {
  assert.equal(infer('(\\x -> x, \\y -> y)'), '[(a -> a), (b -> b)]');
});

test('função retornando tupla', () => {
  assert.equal(infer('\\x y -> (x, y)'), 'a -> b -> (a, b)');
});

test('função retornando lista', () => {
  assert.equal(infer('\\x -> [x]'), 'a -> [a]');
});

test('let rec com função que usa a si mesma', () => {
  assert.equal(infer('let rec f = \\x -> x in f 1'), 'Int');
});

test('erro de sintaxe com identificador inválido', () => {
  assert.throws(() => infer('123abc'), SyntaxError);
});

test('erro de sintaxe com lambda sem corpo', () => {
  assert.throws(() => infer('\\x ->'), SyntaxError);
});

test('erro de sintaxe com if sem else', () => {
  assert.throws(() => infer('if true then 1'), SyntaxError);
});

test('erro de sintaxe com let sem in', () => {
  assert.throws(() => infer('let x = 1'), SyntaxError);
});

test('erro de sintaxe com parêntese não fechada', () => {
  assert.throws(() => infer('(1 + 2'), SyntaxError);
});

test('erro de sintaxe com colchete não fechado', () => {
  assert.throws(() => infer('[1, 2'), SyntaxError);
});

test('operador == com tipos incompatíveis lança TypeError', () => {
  assert.throws(() => infer('1 == true'), TypeError);
});

test('operador < com booleano lança TypeError', () => {
  assert.throws(() => infer('true < false'), TypeError);
});

test('operador + com booleano lança TypeError', () => {
  assert.throws(() => infer('true + 1'), TypeError);
});

test('operador * com booleano lança TypeError', () => {
  assert.throws(() => infer('true * 2'), TypeError);
});

test('operador - com booleano lança TypeError', () => {
  assert.throws(() => infer('true - 1'), TypeError);
});

test('fst com tipo não-tupla lança TypeError', () => {
  assert.throws(() => infer('fst 1'), TypeError);
});

test('snd com tipo não-tupla lança TypeError', () => {
  assert.throws(() => infer('snd 1'), TypeError);
});

test('head com tipo não-lista lança TypeError', () => {
  assert.throws(() => infer('head 1'), TypeError);
});

test('tail com tipo não-lista lança TypeError', () => {
  assert.throws(() => infer('tail 1'), TypeError);
});

test('isNil com tipo não-lista lança TypeError', () => {
  assert.throws(() => infer('isNil 1'), TypeError);
});

test('not com tipo não-booleano lança TypeError', () => {
  assert.throws(() => infer('not 1'), TypeError);
});

test('cons com tipo não-lista lança TypeError', () => {
  assert.throws(() => infer('1 :: 2'), TypeError);
});

test('aplicação de não-função lança TypeError', () => {
  assert.throws(() => infer('1 2'), TypeError);
});

test('let com expressão não-tipável lança TypeError', () => {
  assert.throws(() => infer('let x = (\\y -> y y) in x'), TypeError);
});

test('polimorfismo em let com múltiplas instâncias', () => {
  assert.equal(infer('let f = \\x -> x in (f 1, f true, f [])'), '(Int, Bool, [a])');
});

test('let rec com tipo monomórfico na recursão', () => {
  assert.equal(infer('let rec f = \\x -> x in f'), 'a -> a');
});

test('composição com let', () => {
  assert.equal(infer('let compose = \\f g x -> f (g x) in compose'), '(a -> b) -> (c -> a) -> c -> b');
});

test('tupla aninhada', () => {
  assert.equal(infer('((1, 2), (3, 4))'), '((Int, Int), (Int, Int))');
});

test('lista de tuplas', () => {
  assert.equal(infer('[(1, 2), (3, 4)]'), '[(Int, Int)]');
});

test('tupla de listas', () => {
  assert.equal(infer('([1, 2], [3, 4])'), '([Int], [Int])');
});

test('função com múltiplas aplicações', () => {
  assert.equal(infer('(\\x y z -> x) 1 2 3'), 'Int');
});

test('if com expressões complexas', () => {
  assert.equal(infer('if 1 < 2 then 3 + 4 else 5 - 6'), 'Int');
});

test('let com if', () => {
  assert.equal(infer('let x = if true then 1 else 2 in x'), 'Int');
});

test('lambda com if', () => {
  assert.equal(infer('\\x -> if x then 1 else 2'), 'Bool -> Int');
});

test('cons com lambda', () => {
  assert.equal(infer('(\\x -> x) :: []'), '[(a -> a)]');
});

test('lista com lambda', () => {
  assert.equal(infer('[\\x -> x]'), '[(a -> a)]');
});

test('tupla com lambda', () => {
  assert.equal(infer('(\\x -> x, 1)'), '[(a -> a), Int]');
});

test('let com lambda', () => {
  assert.equal(infer('let f = \\x -> x in f'), 'a -> a');
});

test('let rec com lambda', () => {
  assert.equal(infer('let rec f = \\x -> x in f'), 'a -> a');
});

test('if com lambda', () => {
  assert.equal(infer('if true then \\x -> x else \\y -> y'), 'a -> a');
});

test('comentário no meio da expressão', () => {
  assert.equal(infer('1 -- comentário\n+ -- outro comentário\n2'), 'Int');
});

test('múltiplos comentários', () => {
  assert.equal(infer('-- comentário\n\\x -> x -- comentário'), 'a -> a');
});

test('quebra de linha em lambda', () => {
  assert.equal(infer('\\x ->\nx'), 'a -> a');
});

test('quebra de linha em let', () => {
  assert.equal(infer('let x = 1\nin x'), 'Int');
});

test('quebra de linha em if', () => {
  assert.equal(infer('if true\nthen 1\nelse 2'), 'Int');
});

test('quebra de linha em tupla', () => {
  assert.equal(infer('(1,\n2)'), '(Int, Int)');
});

test('quebra de linha em lista', () => {
  assert.equal(infer('[1,\n2]'), '[Int]');
});

test('quebra de linha em operação', () => {
  assert.equal(infer('1\n+\n2'), 'Int');
});

test('espaço em branco múltiplo', () => {
  assert.equal(infer('\\  x  ->  x'), 'a -> a');
});

test('tabulação', () => {
  assert.equal(infer('\\x\t->\tx'), 'a -> a');
});

test('carriage return', () => {
  assert.equal(infer('1\r+\r2'), 'Int');
});