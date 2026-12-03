import test from "node:test";
import assert from "node:assert/strict";
import { createCache } from "../src/cache.mjs";

test("hit evita novo carregamento", async () => {
  const cache = createCache();
  let calls = 0;
  const loader = async () => ++calls;
  assert.equal(await cache.get("a", loader), 1);
  assert.equal(await cache.get("a", loader), 1);
  assert.equal(calls, 1);
});

test("TTL expira", async () => {
  let t = 1000;
  const cache = createCache({ ttlMs: 100, now: () => t });
  let calls = 0;
  const loader = async () => ++calls;
  await cache.get("a", loader);
  t += 99;
  await cache.get("a", loader);
  assert.equal(calls, 1);
  t += 1;
  await cache.get("a", loader);
  assert.equal(calls, 2);
});

test("chamadas concorrentes compartilham o carregamento", async () => {
  const cache = createCache();
  let calls = 0;
  const loader = async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 5));
    return "x";
  };
  const [a, b] = await Promise.all([cache.get("k", loader), cache.get("k", loader)]);
  assert.equal(a, "x");
  assert.equal(b, "x");
  assert.equal(calls, 1);
});

test("falha do loader não é guardada", async () => {
  const cache = createCache();
  await assert.rejects(cache.get("k", async () => { throw new Error("boom"); }), /boom/);
  assert.equal(await cache.get("k", async () => "ok"), "ok");
});

test("LRU respeita maxEntries", async () => {
  const cache = createCache({ maxEntries: 2 });
  for (const k of ["a", "b", "c"]) await cache.get(k, async () => k);
  assert.equal(cache.size(), 2);
});

test("invalidate e invalidatePrefix", async () => {
  const cache = createCache();
  let n = 0;
  const loader = async () => ++n;
  await cache.get("p:1", loader);
  await cache.get("p:2", loader);
  await cache.get("q:1", loader);
  cache.invalidate("p:1");
  cache.invalidatePrefix("p:");
  assert.equal(cache.size(), 1);
  assert.equal(await cache.get("p:1", loader), 4);
});
