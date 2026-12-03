import test from "node:test";
import assert from "node:assert/strict";
import { parseDuration } from "../src/duration.mjs";

test("unidade simples", () => {
  assert.equal(parseDuration("45s"), 45000);
});

test("combinada", () => {
  assert.equal(parseDuration("1h30m"), 5400000);
});

test("inválida", () => {
  assert.throws(() => parseDuration("abc"), Error);
});
