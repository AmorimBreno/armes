import test from "node:test";
import assert from "node:assert/strict";
import { TtlLru } from "../src/ttl-lru.mjs";

function mk(opts = {}) {
  const clock = { t: 1000 };
  const c = new TtlLru({ max: 3, now: () => clock.t, ...opts });
  return { c, clock };
}

test("get/set básico e miss devolve undefined", () => {
  const { c } = mk();
  c.set("a", 1).set("b", 2);
  assert.equal(c.get("a"), 1);
  assert.equal(c.get("zz"), undefined);
});

test("constructor valida max e ttlMs", () => {
  assert.throws(() => new TtlLru({ max: 0 }), RangeError);
  assert.throws(() => new TtlLru({ max: 1.5 }), RangeError);
  assert.throws(() => new TtlLru({}), RangeError);
  assert.throws(() => new TtlLru({ max: 2, ttlMs: -1 }), RangeError);
  assert.throws(() => new TtlLru({ max: 2, ttlMs: NaN }), RangeError);
  assert.doesNotThrow(() => new TtlLru({ max: 1, ttlMs: 0 }));
});

test("despeja o menos recentemente usado quando enche", () => {
  const { c } = mk();
  c.set("a", 1).set("b", 2).set("c", 3).set("d", 4);
  assert.deepEqual(c.keys(), ["b", "c", "d"]);
  assert.equal(c.size, 3);
});

test("capacidade 1", () => {
  const { c } = mk({ max: 1 });
  c.set("a", 1).set("b", 2);
  assert.deepEqual(c.keys(), ["b"]);
});

test("get promove: o lido não é o próximo a sair", () => {
  const { c } = mk();
  c.set("a", 1).set("b", 2).set("c", 3);
  c.get("a");
  c.set("d", 4);
  assert.deepEqual(c.keys(), ["c", "a", "d"]);
});

test("set de chave existente não despeja ninguém e promove", () => {
  const { c } = mk();
  c.set("a", 1).set("b", 2).set("c", 3);
  c.set("a", 10);
  assert.deepEqual(c.keys(), ["b", "c", "a"]);
  assert.equal(c.get("a"), 10);
  assert.equal(c.size, 3);
});

test("set de chave existente no meio com cache cheio mantém todas", () => {
  const { c } = mk();
  c.set("a", 1).set("b", 2).set("c", 3);
  c.set("b", 20);
  assert.deepEqual(c.keys(), ["a", "c", "b"]);
  assert.equal(c.get("a"), 1);
});

test("expira exatamente em ttlMs (fronteira inclusiva)", () => {
  const { c, clock } = mk({ ttlMs: 100 });
  c.set("a", 1);
  clock.t += 99;
  assert.equal(c.get("a"), 1);
  clock.t += 1;
  assert.equal(c.get("a"), undefined);
});

test("ttlMs 0 significa sem expiração", () => {
  const { c, clock } = mk({ ttlMs: 0 });
  c.set("a", 1);
  clock.t += 10 ** 12;
  assert.equal(c.get("a"), 1);
  assert.equal(c.has("a"), true);
});

test("get não renova o prazo", () => {
  const { c, clock } = mk({ ttlMs: 100 });
  c.set("a", 1);
  clock.t += 60;
  assert.equal(c.get("a"), 1);
  clock.t += 60;
  assert.equal(c.get("a"), undefined);
});

test("set de chave existente renova o prazo", () => {
  const { c, clock } = mk({ ttlMs: 100 });
  c.set("a", 1);
  clock.t += 80;
  c.set("a", 2);
  clock.t += 80;
  assert.equal(c.get("a"), 2);
});

test("cheio: descarta expirados antes de despejar o LRU", () => {
  const { c, clock } = mk({ ttlMs: 100 });
  c.set("a", 1);
  clock.t += 50;
  c.set("b", 2).set("c", 3);
  clock.t += 10;
  c.get("a");
  clock.t += 40;
  c.set("d", 4);
  assert.deepEqual(c.keys(), ["b", "c", "d"]);
});

test("cheio sem expirados: despeja o LRU", () => {
  const { c } = mk({ ttlMs: 100 });
  c.set("a", 1).set("b", 2).set("c", 3).set("d", 4);
  assert.deepEqual(c.keys(), ["b", "c", "d"]);
});

test("has respeita expiração e não altera a ordem", () => {
  const { c, clock } = mk({ ttlMs: 100 });
  c.set("a", 1).set("b", 2).set("c", 3);
  assert.equal(c.has("a"), true);
  c.set("d", 4);
  assert.deepEqual(c.keys(), ["b", "c", "d"]);
  clock.t += 100;
  assert.equal(c.has("b"), false);
});

test("delete: true só se existia e estava válido", () => {
  const { c, clock } = mk({ ttlMs: 100 });
  c.set("a", 1).set("b", 2);
  assert.equal(c.delete("a"), true);
  assert.equal(c.delete("a"), false);
  clock.t += 100;
  assert.equal(c.delete("b"), false);
  assert.equal(c.size, 0);
});

test("size e keys não contam expirados", () => {
  const { c, clock } = mk({ ttlMs: 100 });
  c.set("a", 1);
  clock.t += 60;
  c.set("b", 2);
  clock.t += 40;
  assert.deepEqual(c.keys(), ["b"]);
  assert.equal(c.size, 1);
});

test("clear esvazia", () => {
  const { c } = mk();
  c.set("a", 1).set("b", 2);
  c.clear();
  assert.equal(c.size, 0);
  assert.equal(c.get("a"), undefined);
});

test("valores falsy são armazenados", () => {
  const { c } = mk();
  c.set("z", 0).set("n", null);
  assert.equal(c.get("z"), 0);
  assert.equal(c.get("n"), null);
  assert.equal(c.has("z"), true);
});

test("size sozinho não conta expirados", () => {
  const { c, clock } = mk({ ttlMs: 100 });
  c.set("a", 1).set("b", 2);
  clock.t += 100;
  assert.equal(c.size, 0);
});
