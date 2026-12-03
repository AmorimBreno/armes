import test from "node:test";
import assert from "node:assert/strict";
import { TTLCache } from "../src/cache.mjs";

test("construtor guarda opções", () => {
  const c = new TTLCache({ maxSize: 2, ttlMs: 1000 });
  assert.equal(c.maxSize, 2);
});
