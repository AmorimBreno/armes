import test from "node:test";
import assert from "node:assert/strict";
import { wrap, wrapLines } from "../src/wrap.mjs";

test("texto curto cabe numa linha", () => {
  assert.equal(wrap("olá mundo", 20), "olá mundo");
});

test("palavra maior que width fica sozinha", () => {
  assert.equal(wrap("a supercalifragilistico b", 5), "a\nsupercalifragilistico\nb");
});

test("parágrafos são independentes", () => {
  assert.equal(wrap("a b\n\nc d", 10), "a b\n\nc d");
});

test("width inválido", () => {
  assert.throws(() => wrap("x", 0), RangeError);
});

test("wrapLines", () => {
  assert.deepEqual(wrapLines("aaa bbb ccc", 7), ["aaa bbb", "ccc"]);
});
