import { test } from "node:test";
import assert from "node:assert/strict";
import { wrap } from "../src/wrap.js";

test("quebra simples", () => assert.equal(wrap("aaa bbb ccc", 7), "aaa bbb\nccc"));
test("vazio", () => assert.equal(wrap("", 10), ""));
test("largura inválida", () => assert.throws(() => wrap("x", 0), RangeError));
