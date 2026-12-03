import test from "node:test";
import assert from "node:assert/strict";
import { createPool } from "../src/index.mjs";

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
};
const tick = () => new Promise((r) => setImmediate(r));

test("runs tasks respecting concurrency", async () => {
  const pool = createPool({ concurrency: 2 });
  let running = 0, max = 0;
  const task = (v) => async () => {
    running++; max = Math.max(max, running);
    await tick();
    running--;
    return v;
  };
  const out = await Promise.all([1, 2, 3, 4, 5].map((v) => pool.run(task(v))));
  assert.deepEqual(out, [1, 2, 3, 4, 5]);
  assert.equal(max, 2);
});

test("retries with backoff then fails with last error", async () => {
  const waits = [];
  const pool = createPool({ retries: 2, backoff: (n) => 10 * (n + 1), sleep: async (ms) => { waits.push(ms); } });
  let calls = 0;
  await assert.rejects(pool.run(async () => { calls++; throw new Error("e" + calls); }), /e3/);
  assert.equal(calls, 3);
  assert.deepEqual(waits, [10, 20]);
});

test("same key shares one execution", async () => {
  const pool = createPool({ concurrency: 3 });
  const d = deferred();
  let calls = 0;
  const fn = () => { calls++; return d.promise; };
  const a = pool.run(fn, { key: "k" });
  const b = pool.run(fn, { key: "k" });
  d.resolve(7);
  assert.deepEqual(await Promise.all([a, b]), [7, 7]);
  assert.equal(calls, 1);
  assert.equal(pool.stats().flights, 0);
});

test("abort while queued rejects", async () => {
  const pool = createPool({ concurrency: 1 });
  const d = deferred();
  const p1 = pool.run(() => d.promise);
  const ac = new AbortController();
  const p2 = pool.run(() => "never", { signal: ac.signal });
  ac.abort();
  await assert.rejects(p2, { name: "AbortError" });
  d.resolve(1);
  assert.equal(await p1, 1);
});
