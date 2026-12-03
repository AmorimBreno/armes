import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const fail = (m) => { console.log(m); process.exit(1); };
try {
  const { TTLCache } = await import(pathToFileURL(resolve("src/cache.mjs")).href);
  let t = 0;
  const mk = (o = {}) => new TTLCache({ maxSize: 2, ttlMs: 100, now: () => t, ...o });
  let c = mk();
  c.set("a", 1); assert.equal(c.get("a"), 1); assert.equal(c.size, 1);
  t = 99; assert.equal(c.get("a"), 1);
  t = 100; assert.equal(c.get("a"), undefined, "expira em exatamente ttlMs");
  assert.equal(c.size, 0);
  // LRU: get conta como uso
  t = 0; c = mk(); c.set("a", 1); c.set("b", 2); c.get("a"); c.set("c", 3);
  assert.equal(c.has("b"), false); assert.equal(c.get("a"), 1); assert.equal(c.get("c"), 3);
  // has não conta como uso
  c = mk(); c.set("a", 1); c.set("b", 2); c.has("a"); c.set("c", 3);
  assert.equal(c.has("a"), false); assert.equal(c.has("b"), true);
  // atualizar não expulsa e renova TTL
  c = mk(); c.set("a", 1); c.set("b", 2); t = 50; c.set("a", 10);
  assert.equal(c.size, 2); assert.equal(c.get("b"), 2);
  t = 120; assert.equal(c.get("a"), 10, "set renova TTL"); assert.equal(c.get("b"), undefined);
  // expirados são descartados antes de expulsar válido
  t = 0; c = mk(); c.set("a", 1); t = 60; c.set("b", 2); t = 110; // a expirou, b válido
  c.set("c", 3);
  assert.equal(c.get("b"), 2, "b válido não deve ser expulso"); assert.equal(c.get("c"), 3);
  // size ignora expirados; delete
  t = 0; c = mk({ maxSize: 5 }); c.set("x", 1); c.set("y", 2); t = 100; assert.equal(c.size, 0);
  t = 0; c.set("x", 1); assert.equal(c.delete("x"), true); assert.equal(c.delete("x"), false);
  // valores falsy
  c.set("z", 0); assert.equal(c.get("z"), 0); assert.equal(c.has("z"), true);
  c = new TTLCache({ maxSize: 1, ttlMs: 1000 }); c.set("k", "v"); assert.equal(c.get("k"), "v");
} catch (e) { fail("falhou: " + e.message); }
