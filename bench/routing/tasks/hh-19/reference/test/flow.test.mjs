import test from "node:test";
import assert from "node:assert/strict";
import { mapLimit, retry, series } from "../src/index.mjs";

test("mapLimit mantém a ordem e respeita o limite", async () => {
  let running = 0, max = 0;
  const res = await mapLimit([5, 1, 3, 2], 2, async (x) => {
    running++; max = Math.max(max, running);
    await new Promise((r) => setTimeout(r, x));
    running--;
    return x * 10;
  });
  assert.deepEqual(res, [50, 10, 30, 20]);
  assert.equal(max, 2);
});

test("mapLimit propaga o primeiro erro", async () => {
  await assert.rejects(mapLimit([1, 2, 3], 1, async (x) => { if (x === 2) throw new Error("x"); return x; }), /x/);
});

test("series", async () => {
  const order = [];
  const res = await series([async () => { order.push(1); return "a"; }, async () => { order.push(2); return "b"; }]);
  assert.deepEqual(res, ["a", "b"]);
  assert.deepEqual(order, [1, 2]);
});

test("retry tenta de novo erros retryable", async () => {
  let n = 0;
  const v = await retry({ delay: 1 }, async () => { n++; if (n < 3) throw Object.assign(new Error("e"), { retryable: true }); return "ok"; });
  assert.equal(v, "ok");
  assert.equal(n, 3);
});
