import { test } from "node:test";
import assert from "node:assert/strict";
import { add, sub, mul, div } from "../src/decimal.js";

test("add escalas", () => { assert.equal(add("1.50", "2.5"), "4.00"); assert.equal(add("0.1", "0.2"), "0.3"); assert.equal(add("999999999999999999.99", "0.01"), "1000000000000000000.00"); });
test("add sinais", () => { assert.equal(add("-1.5", "1.5"), "0.0"); assert.equal(add("-2", "-3"), "-5"); assert.equal(add("+3.140", "0"), "3.140"); });
test("zeros à esquerda", () => { assert.equal(add("007", "1"), "8"); assert.equal(add("0.5", "0.5"), "1.0"); assert.equal(add("-0.5", "0.2"), "-0.3"); });
test("sub", () => { assert.equal(sub("1.0", "1.0"), "0.0"); assert.equal(sub("0", "0.001"), "-0.001"); assert.equal(sub("5", "-5"), "10"); });
test("mul", () => { assert.equal(mul("-0", "5"), "0"); assert.equal(mul("0.1", "0.1"), "0.01"); assert.equal(mul("-2.5", "4"), "-10.0"); assert.equal(mul("123456789", "987654321"), "121932631112635269"); assert.equal(mul("0.00", "7"), "0.00"); });
test("div half-even", () => { assert.equal(div("2", "3", 2), "0.67"); assert.equal(div("1", "8", 2), "0.12"); assert.equal(div("3", "8", 2), "0.38"); assert.equal(div("7", "2", 0), "4"); assert.equal(div("5", "2", 0), "2"); assert.equal(div("-5", "2", 0), "-2"); assert.equal(div("-7", "2", 0), "-4"); });
test("div mais", () => { assert.equal(div("1", "3", 0), "0"); assert.equal(div("-1", "3", 0), "0"); assert.equal(div("10", "4", 1), "2.5"); assert.equal(div("1.5", "0.5", 3), "3.000"); assert.equal(div("1", "-3", 3), "-0.333"); assert.equal(div("-1", "-3", 3), "0.333"); assert.equal(div("0.125", "1", 2), "0.12"); assert.equal(div("0.135", "1", 2), "0.14"); assert.equal(div("22", "7", 10), "3.1428571429"); });
test("div zero", () => { assert.throws(() => div("1", "0", 2), RangeError); assert.throws(() => div("1", "0.000", 2), RangeError); assert.throws(() => div("1", "-0", 2), RangeError); });
test("escala inválida", () => { for (const e of [-1, 1.5, "2", NaN]) assert.throws(() => div("1", "3", e), RangeError); });
test("sintaxe", () => { for (const s of [".5", "5.", "1e3", "", " 1", "1 ", "--1", "1.2.3", "abc", "+", "-.5"]) { assert.throws(() => add(s, "1"), SyntaxError, s); assert.throws(() => mul("1", s), SyntaxError, s); } });
