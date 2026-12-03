import test from "node:test";
import assert from "node:assert/strict";
import { TtlLru } from "../src/ttl-lru.mjs";

test("smoke", () => {
  const c = new TtlLru({ max: 2 });
  c.set("a", 1);
  assert.equal(c.get("a"), 1);
});
