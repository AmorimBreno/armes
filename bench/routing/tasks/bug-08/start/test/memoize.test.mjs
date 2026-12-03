import test from "node:test";
import assert from "node:assert/strict";
import { memoize } from "../src/memoize.mjs";

test("cacheia chamadas iguais", () => {
  let calls = 0;
  const sq = memoize((x) => { calls++; return x * x; });
  assert.equal(sq(4), 16);
  assert.equal(sq(4), 16);
  assert.equal(calls, 1);
});

test("argumentos diferentes", () => {
  const add = memoize((a, b) => a + b);
  assert.equal(add(1, 2), 3);
  assert.equal(add(1, 3), 4);
});
