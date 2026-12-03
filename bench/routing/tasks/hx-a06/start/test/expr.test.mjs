import test from "node:test";
import assert from "node:assert/strict";
import { evaluate, ExprError } from "../src/expr.mjs";

test("aritmética", () => {
  assert.equal(evaluate("1 + 2 * 3"), 7);
  assert.equal(evaluate("(1 + 2) * 3"), 9);
});

test("variáveis e ternário", () => {
  assert.equal(evaluate('user.age >= 18 ? "adulto" : "menor"', { user: { age: 20 } }), "adulto");
});

test("erro com posição", () => {
  try { evaluate("1 +\n  * 2"); assert.fail("deveria lançar"); }
  catch (e) { assert.ok(e instanceof ExprError); assert.equal(e.line, 2); assert.equal(e.col, 3); }
});
