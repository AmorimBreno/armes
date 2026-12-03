import test from "node:test";
import assert from "node:assert/strict";
import { TTLCache } from "../src/ttl-cache.mjs";

function make(opts = {}) {
  const clock = { t: 0 };
  const c = new TTLCache({ max: 3, ttlMs: 100, now: () => clock.t, ...opts });
  return { c, clock };
}

test("set/get básico e retorno encadeável", () => {
  const { c } = make();
  assert.equal(c.set("a", 1), c);
  assert.equal(c.get("a"), 1);
  assert.equal(c.get("zzz"), undefined);
});
test("despeja o menos recente ao passar de max", () => {
  const { c } = make({ max: 2 });
  c.set("a", 1).set("b", 2).set("c", 3);
  assert.deepEqual(c.keys(), ["b", "c"]);
  assert.equal(c.size, 2);
});
test("cabe exatamente max", () => {
  const { c } = make({ max: 3 });
  c.set("a", 1).set("b", 2).set("c", 3);
  assert.equal(c.size, 3);
  assert.deepEqual(c.keys(), ["a", "b", "c"]);
});
test("get promove", () => {
  const { c } = make({ max: 2 });
  c.set("a", 1).set("b", 2);
  c.get("a");
  c.set("c", 3);
  assert.deepEqual(c.keys(), ["a", "c"]);
});
test("set em chave existente promove e atualiza valor", () => {
  const { c } = make({ max: 2 });
  c.set("a", 1).set("b", 2);
  c.set("a", 10);
  c.set("c", 3);
  assert.deepEqual(c.keys(), ["a", "c"]);
  assert.equal(c.get("a"), 10);
});
test("has não promove", () => {
  const { c } = make({ max: 2 });
  c.set("a", 1).set("b", 2);
  assert.equal(c.has("a"), true);
  c.set("c", 3);
  assert.deepEqual(c.keys(), ["b", "c"]);
});
test("peek não promove", () => {
  const { c } = make({ max: 2 });
  c.set("a", 1).set("b", 2);
  assert.equal(c.peek("a"), 1);
  c.set("c", 3);
  assert.deepEqual(c.keys(), ["b", "c"]);
});
test("expira exatamente em set + ttl", () => {
  const { c, clock } = make();
  c.set("a", 1);
  clock.t = 99;
  assert.equal(c.get("a"), 1);
  clock.t = 100;
  assert.equal(c.get("a"), undefined);
});
test("has e peek respeitam a fronteira", () => {
  const { c, clock } = make();
  c.set("a", 1);
  clock.t = 100;
  assert.equal(c.has("a"), false);
  assert.equal(c.peek("a"), undefined);
});
test("size e keys não contam expiradas (fronteira inclusive)", () => {
  const { c, clock } = make();
  c.set("a", 1);
  clock.t = 50;
  c.set("b", 2);
  clock.t = 100;
  assert.equal(c.size, 1);
  assert.deepEqual(c.keys(), ["b"]);
});
test("ttl por chamada", () => {
  const { c, clock } = make();
  c.set("curto", 1, 10);
  c.set("longo", 2, 1000);
  clock.t = 10;
  assert.equal(c.get("curto"), undefined);
  assert.equal(c.get("longo"), 2);
  clock.t = 500;
  assert.equal(c.get("longo"), 2);
});
test("set renova o ttl", () => {
  const { c, clock } = make();
  c.set("a", 1);
  clock.t = 90;
  c.set("a", 2);
  clock.t = 150;
  assert.equal(c.get("a"), 2);
});
test("expirada não ocupa vaga: set purga antes de despejar", () => {
  const { c, clock } = make({ max: 2 });
  c.set("longa", 1, 1000);
  c.set("curta", 2, 10);
  clock.t = 20;
  c.set("nova", 3);
  assert.deepEqual(c.keys(), ["longa", "nova"]);
  assert.equal(c.get("longa"), 1);
});
test("delete", () => {
  const { c } = make();
  c.set("a", 1);
  assert.equal(c.delete("a"), true);
  assert.equal(c.delete("a"), false);
  assert.equal(c.has("a"), false);
});
test("validação do construtor", () => {
  assert.throws(() => new TTLCache({ max: 0, ttlMs: 10 }), RangeError);
  assert.throws(() => new TTLCache({ max: 1.5, ttlMs: 10 }), RangeError);
  assert.throws(() => new TTLCache({ max: 1, ttlMs: 0 }), RangeError);
  assert.throws(() => new TTLCache({ max: 1, ttlMs: -5 }), RangeError);
  assert.doesNotThrow(() => new TTLCache({ max: 1, ttlMs: 1 }));
});
