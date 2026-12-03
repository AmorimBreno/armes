import test from "node:test";
import assert from "node:assert/strict";
import { fromArray, map, filter, batch, take, collect, stats, logTo, runJobs } from "../src/index.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("map/filter/batch", async () => {
  const s = batch(filter(map(fromArray([1, 2, 3, 4, 5, 6]), (x) => x * 2), (x) => x % 3 !== 0), 3);
  assert.deepEqual(await collect(s), [[2, 4, 8], [10]]);
});

test("map concurrent keeps order", async () => {
  const s = map(fromArray([30, 5, 20, 1]), async (ms) => { await sleep(ms); return ms; }, { concurrency: 3 });
  assert.deepEqual(await collect(s), [30, 5, 20, 1]);
});

test("take closes source", async () => {
  let closed = 0;
  const out = await collect(take(fromArray([1, 2, 3, 4], { onClose: () => closed++ }), 2));
  assert.deepEqual(out, [1, 2]);
  assert.equal(closed, 1);
});

test("stats and logTo", async () => {
  assert.deepEqual(await stats(fromArray([3, 1, 2])), { count: 3, sum: 6, min: 1, max: 3 });
  assert.deepEqual(await stats(fromArray([])), { count: 0, sum: 0, min: null, max: null });
  const lines = [];
  assert.equal(await logTo(fromArray(["a", { b: 1 }]), (l) => lines.push(l)), 2);
  assert.deepEqual(lines, ['[0] "a"', '[1] {"b":1}']);
});

test("runJobs and errors", async () => {
  assert.deepEqual(await runJobs([() => 1, async () => 2, () => 3], { concurrency: 2, batchSize: 2 }), [[1, 2], [3]]);
  await assert.rejects(runJobs([() => 1, () => { throw new Error("boom"); }, () => 3]), /boom/);
});
