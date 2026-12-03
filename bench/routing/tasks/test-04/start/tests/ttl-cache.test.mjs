import test from "node:test";
import assert from "node:assert/strict";
import { TTLCache } from "../src/ttl-cache.mjs";

test("set/get básico", () => {
  const c = new TTLCache({ max: 2, ttlMs: 1000 });
  c.set("a", 1);
  assert.equal(c.get("a"), 1);
});
