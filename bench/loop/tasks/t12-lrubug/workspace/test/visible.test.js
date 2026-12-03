import { test } from "node:test";
import assert from "node:assert/strict";
import { LruTtl } from "../src/cache.js";

test("set/get", () => { const c = new LruTtl({ capacity: 2, ttlMs: 100 }); c.set("a", 1); assert.equal(c.get("a"), 1); assert.equal(c.get("b"), undefined); });
test("evict LRU", () => { const c = new LruTtl({ capacity: 2, ttlMs: 100 }); c.set("a", 1).set("b", 2).set("c", 3); assert.equal(c.has("a"), false); assert.deepEqual(c.keys(), ["b", "c"]); });
test("get promove", () => { const c = new LruTtl({ capacity: 2, ttlMs: 100 }); c.set("a", 1).set("b", 2); c.get("a"); c.set("c", 3); assert.deepEqual(c.keys(), ["a", "c"]); });
test("expira exatamente em t+ttl", () => { let t = 0; const c = new LruTtl({ capacity: 2, ttlMs: 10, now: () => t }); c.set("a", 1); t = 9; assert.equal(c.get("a"), 1); t = 10; assert.equal(c.get("a"), undefined); });
