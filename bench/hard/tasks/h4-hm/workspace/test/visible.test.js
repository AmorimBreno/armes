import test from 'node:test';
import assert from 'node:assert/strict';
import { infer } from '../src/infer.js';

test('identidade', () => assert.equal(infer('\\x -> x'), 'a -> a'));
test('composição', () => assert.equal(infer('\\f g x -> f (g x)'), '(a -> b) -> (c -> a) -> c -> b'));
test('let-polimorfismo', () => assert.equal(infer('let id = \\x -> x in (id 1, id true)'), '(Int, Bool)'));
test('occurs check', () => assert.throws(() => infer('\\x -> x x'), TypeError));
