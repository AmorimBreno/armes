import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "../src/expr.js";

test("soma", () => assert.equal(evaluate("1+2"), 3));
test("precedência", () => assert.equal(evaluate("2+3*4"), 14));
test("parênteses", () => assert.equal(evaluate("(2+3)*4"), 20));
test("potência", () => assert.equal(evaluate("2^10"), 1024));
test("variável", () => assert.equal(evaluate("x*2", { x: 21 }), 42));
test("divisão por zero", () => assert.throws(() => evaluate("1/0"), RangeError));
test("malformada", () => assert.throws(() => evaluate("1+"), SyntaxError));
