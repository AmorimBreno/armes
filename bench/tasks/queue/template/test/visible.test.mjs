import test from "node:test";
import assert from "node:assert/strict";
import { JobQueue } from "../queue.mjs";

test("executa e devolve o resultado", async () => {
  const q = new JobQueue({ concurrency: 2 });
  assert.equal(await q.add(async () => 42), 42);
});
test("respeita a concorrência", async () => {
  const q = new JobQueue({ concurrency: 2 });
  let run = 0, max = 0;
  const job = async () => { run++; max = Math.max(max, run); await new Promise((r) => setTimeout(r, 10)); run--; };
  await Promise.all([1, 2, 3, 4].map(() => q.add(job)));
  assert.equal(max, 2);
});
test("prioridade maior primeiro", async () => {
  const q = new JobQueue({ concurrency: 1 });
  const order = [];
  const block = q.add(() => new Promise((r) => setTimeout(r, 15)));
  const a = q.add(async () => order.push("baixa"), { priority: 1 });
  const b = q.add(async () => order.push("alta"), { priority: 5 });
  await Promise.all([block, a, b]);
  assert.deepEqual(order, ["alta", "baixa"]);
});
