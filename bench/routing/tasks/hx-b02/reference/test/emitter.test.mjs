import test from "node:test";
import assert from "node:assert/strict";
import { Emitter } from "../src/emitter.mjs";

test("on/once/off/emit", () => {
  const e = new Emitter();
  const got = [];
  const f = (x) => got.push("on" + x);
  e.on("a", f);
  e.once("a", (x) => got.push("once" + x));
  assert.equal(e.emit("a", 1), true);
  e.emit("a", 2);
  e.off("a", f);
  assert.equal(e.emit("a", 3), false);
  assert.deepEqual(got, ["on1", "once1", "on2"]);
  assert.equal(e.listenerCount("a"), 0);
});

test("error without listener throws", () => {
  const e = new Emitter();
  assert.throws(() => e.emit("error", new Error("x")), /x/);
});

test("iterate buffers, ends and detaches", async () => {
  const e = new Emitter();
  const it = e.iterate("d");
  e.emit("d", 1); e.emit("d", 2); e.emit("end");
  const out = [];
  for await (const v of it) out.push(v);
  assert.deepEqual(out, [1, 2]);
  assert.equal(e.listenerCount("d"), 0);
});
