import test from "node:test";
import assert from "node:assert/strict";
import { AsyncCache } from "../src/cache.mjs";

test("deduplica chamadas em voo", async () => {
  const c = new AsyncCache({ max: 10 });
  let n = 0;
  const loader = async () => { n++; await new Promise((r) => setTimeout(r, 5)); return "v"; };
  const [a, b] = await Promise.all([c.get("k", loader), c.get("k", loader)]);
  assert.equal(a, "v");
  assert.equal(b, "v");
  assert.equal(n, 1);
});

test("hit e TTL", async () => {
  let t = 0;
  const c = new AsyncCache({ max: 10, ttlMs: 100, now: () => t });
  let n = 0;
  const loader = async () => ++n;
  assert.equal(await c.get("k", loader), 1);
  assert.equal(await c.get("k", loader), 1);
  t = 100;
  assert.equal(await c.get("k", loader), 2);
});

test("LRU evicta o menos recente", async () => {
  const c = new AsyncCache({ max: 2 });
  await c.get("a", async () => 1);
  await c.get("b", async () => 2);
  await c.get("a", async () => 9);
  await c.get("c", async () => 3);
  assert.equal(c.peek("b"), undefined);
  assert.equal(c.peek("a"), 1);
});

test("rejeição não é cacheada", async () => {
  const c = new AsyncCache();
  await assert.rejects(c.get("k", async () => { throw new Error("x"); }));
  assert.equal(await c.get("k", async () => 5), 5);
});
