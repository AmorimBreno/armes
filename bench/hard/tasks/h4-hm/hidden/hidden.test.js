import test from 'node:test';
import assert from 'node:assert/strict';
import { infer } from '../src/infer.js';

const ok = [
  ['\\x -> x', 'a -> a'], ['\\x y -> x', 'a -> b -> a'], ['\\f g x -> f (g x)', '(a -> b) -> (c -> a) -> c -> b'],
  ['\\f x -> f (f x)', '(a -> a) -> a -> a'], ['\\f -> \\x -> f x x', '(a -> a -> b) -> a -> b'],
  ['\\x -> x + 1', 'Int -> Int'], ['\\x y -> x < y', 'Int -> Int -> Bool'], ['\\x y -> x == y', 'a -> a -> Bool'],
  ['1', 'Int'], ['true', 'Bool'], ['[]', '[a]'], ['[1, 2, 3]', '[Int]'], ['[[]]', '[[a]]'], ['[[1], []]', '[[Int]]'],
  ['(1, true)', '(Int, Bool)'], ['((1, 2), [true])', '((Int, Int), [Bool])'], ['\\x -> (x, x)', 'a -> (a, a)'],
  ['let id = \\x -> x in (id 1, id true)', '(Int, Bool)'], ['let id = \\x -> x in id', 'a -> a'],
  ['let k = \\x y -> x in k', 'a -> b -> a'], ['let f = \\x -> x in f f', 'a -> a'],
  ['\\x -> let y = x in y', 'a -> a'], ['\\x -> let y = \\z -> x in y', 'a -> b -> a'],
  ['\\x -> let y = \\z -> (x, z) in (y 1, y true)', 'a -> ((a, Int), (a, Bool))'],
  ['let rec fact = \\n -> if n < 1 then 1 else n * fact (n - 1) in fact', 'Int -> Int'],
  ['let rec map = \\f xs -> if isNil xs then [] else f (head xs) :: map f (tail xs) in map', '(a -> b) -> [a] -> [b]'],
  ['let rec len = \\xs -> if isNil xs then 0 else 1 + len (tail xs) in len', '[a] -> Int'],
  ['let rec fold = \\f z xs -> if isNil xs then z else f (head xs) (fold f z (tail xs)) in fold', '(a -> b -> b) -> b -> [a] -> b'],
  ['let rec id2 = \\x -> x in (id2 1, id2 true)', '(Int, Bool)'],
  ['fst', '(a, b) -> a'], ['snd', '(a, b) -> b'], ['\\p -> (snd p, fst p)', '(a, b) -> (b, a)'],
  ['head', '[a] -> a'], ['tail', '[a] -> [a]'], ['isNil', '[a] -> Bool'], ['not', 'Bool -> Bool'], ['\\x -> not x', 'Bool -> Bool'],
  ['\\x xs -> x :: xs', 'a -> [a] -> [a]'], ['\\x -> x :: x :: []', 'a -> [a]'], ['1 :: 2 :: []', '[Int]'],
  ['\\f -> f 1', '(Int -> a) -> a'], ['\\f -> f 1 + f 2', '(Int -> Int) -> Int'], ['\\f x -> f (f x) == x', '(a -> a) -> a -> Bool'],
  ['if true then 1 else 2', 'Int'], ['\\c -> if c then [] else [1]', 'Bool -> [Int]'], ['\\c a b -> if c then a else b', 'Bool -> a -> a -> a'],
  ['1 + 2 * 3 - 4', 'Int'], ['1 + 2 < 3 * 4', 'Bool'], ['[1] == 2 :: []', 'Bool'], ['\\x -> x :: [] == []', 'a -> Bool'],
  ['let x = 1 in let y = 2 in x + y', 'Int'], ['let f = \\x -> x in let g = f in g', 'a -> a'],
  ['\\x -> let f = \\y -> x in f', 'a -> b -> a'], ['\\g -> let f = g in (f 1, f 2)', '(Int -> a) -> (a, a)'],
  ['(\\x -> x) 1', 'Int'], ['(\\x y -> x) 1 true', 'Int'], ['(\\f -> f) (\\x -> x)', 'a -> a'],
  ['\\f g -> \\x -> g (f x)', '(a -> b) -> (b -> c) -> a -> c'], ['\\a b c -> a c (b c)', '(a -> b -> c) -> (a -> b) -> a -> c'],
  ['\\x -> \\y -> \\z -> (z, (y, x))', 'a -> b -> c -> (c, (b, a))'], ['\\f -> (f 1, f 2)', '(Int -> a) -> (a, a)'],
  ['let compose = \\f g x -> f (g x) in compose', '(a -> b) -> (c -> a) -> c -> b'],
  ['let twice = \\f x -> f (f x) in (twice (\\n -> n + 1) 0, twice not true)', '(Int, Bool)'],
  ['let pair = \\x y -> (x, y) in (pair 1 true, pair [] 2)', '((Int, Bool), ([a], Int))'],
  ['let rec repeat = \\x -> x :: repeat x in repeat', 'a -> [a]'], ['let rec f = \\x -> f x in f', 'a -> b'],
  ['let rec even = \\n -> if n == 0 then true else not (even (n - 1)) in even', 'Int -> Bool'],
  ['  \\x ->   -- comentário\n  x  ', 'a -> a'], ['let id\' = \\x -> x in id\' 3', 'Int'], ['let _a1 = 5 in _a1', 'Int'],
  ['let fst = \\x -> x in fst 1', 'Int'], ['\\snd -> snd + 1', 'Int -> Int'], ['\\x -> \\x -> x', 'a -> b -> b'],
  ['\\x -> let x = true in x', 'a -> Bool'],
  ['let f = \\x -> \\y -> x in f 1', 'a -> Int'], ['let f = \\x -> \\y -> x in f []', 'a -> [b]'],
  ['[\\x -> x, \\y -> y]', '[a -> a]'], ['[(\\x -> x) 1]', '[Int]'], ['((\\x -> x), 1)', '(a -> a, Int)'],
  ['\\f -> [f 1, f 2]', '(Int -> a) -> [a]'], ['\\x -> \\f -> f x', 'a -> (a -> b) -> b'], ['\\f x -> f x', '(a -> b) -> a -> b'],
  ['\\x -> (\\y -> y) x', 'a -> a'], ['\\f -> \\x -> \\y -> f (x, y)', '((a, b) -> c) -> a -> b -> c'],
  ['\\f -> \\p -> f (fst p) (snd p)', '(a -> b -> c) -> (a, b) -> c'], ['\\xs -> head (tail xs)', '[a] -> a'], ['\\xs -> head xs + 1', '[Int] -> Int'],
  ['\\xs -> [head xs, 1]', '[Int] -> [Int]'], ['\\xs ys -> if isNil xs then ys else xs', '[a] -> [a] -> [a]'],
  ['let rec zip = \\xs ys -> if isNil xs then [] else (head xs, head ys) :: zip (tail xs) (tail ys) in zip', '[a] -> [b] -> [(a, b)]'],
  ['let rec app = \\xs ys -> if isNil xs then ys else head xs :: app (tail xs) ys in app', '[a] -> [a] -> [a]'],
  ['let rec filter = \\p xs -> if isNil xs then [] else if p (head xs) then head xs :: filter p (tail xs) else filter p (tail xs) in filter', '(a -> Bool) -> [a] -> [a]'],
  ['1 + 2 + 3', 'Int'], ['10 - 2 - 3 < 4', 'Bool'], ['\\x -> x * x * x', 'Int -> Int'], ['2 * 3 :: []', '[Int]'],
];
test('tipos corretos', () => { for (const [src, want] of ok) assert.equal(infer(src), want, src); });

const typeErr = [
  '\\f -> \\g -> f (g 1) (g true)',
  '\\x -> x x', '1 + true', 'if 1 then 2 else 3', 'if true then 1 else false', 'z', '\\x -> y', '[1, true]', '1 :: [true]', 'fst 1',
  'let f = \\x -> x in f 1 2', '(\\x -> x + 1) true', '\\f -> f f', 'let rec f = \\x -> f in f', 'let rec f = \\x -> f x f in f',
  '1 == true', '[] == 1', 'head 1', 'not 1', 'true < false', 'let id = \\x -> x in id + 1 id', '\\x -> (x 1, x true)',
  '\\f -> \\x -> f x x + f x', 'let x = 1 in x x', '(1, 2) + 1', 'tail [1] + 1', '\\x -> if x then x + 1 else 2',
  'let pair = \\x y -> (x, y) in fst 1', 'let f = \\x -> x x in f', 'let rec f = \\x -> x x in f',
  '\\x -> let y = x in (y 1, y true)', 'let g = \\x -> let f = \\y -> x y in f in g 1',
];
test('erros de tipo', () => { for (const src of typeErr) assert.throws(() => infer(src), TypeError, src); });
const synErr = ['', '\\ -> 1', '(1, 2, 3)', '1 +', 'let x = 1', 'let = 1 in 2', '(1', '[1, ]', 'if 1 then 2', '\\x x', '1 2 )', '@', 'let in = 1 in 2', '1 < 2 < 3', '1 == 2 == 3', 'let 1 = 2 in 3', '1 :: '];
test('erros de sintaxe', () => { for (const src of synErr) assert.throws(() => infer(src), SyntaxError, JSON.stringify(src)); });
test('estado não vaza entre chamadas', () => { for (let i = 0; i < 3; i++) { assert.equal(infer('\\x y -> y'), 'a -> b -> b'); assert.equal(infer('let rec f = \\x -> f x in f'), 'a -> b'); } });
test('expressões profundas', () => {
  let s = '0'; for (let i = 0; i < 300; i++) s = `(${s} + ${i})`;
  assert.equal(infer(s), 'Int');
  let l = '[]'; for (let i = 0; i < 100; i++) l = `[${l}]`; assert.equal(infer(l), '['.repeat(101) + 'a' + ']'.repeat(101));
});
