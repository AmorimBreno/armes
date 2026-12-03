import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStorage } from "../src/storage.mjs";
import { openJournal } from "../src/journal.mjs";
import { initialState, reduce } from "../src/state.mjs";
import { backoffMs, normalizePolicy } from "../src/retry.mjs";

test("journal descarta cauda truncada", async () => {
  const st = createMemoryStorage();
  await st.append("r.jsonl", '{"t":"run","wf":"a","input":1}\n{"t":"step_st');
  const j = await openJournal(st, "r");
  assert.equal(j.records.length, 1);
  assert.equal(await st.read("r.jsonl"), '{"t":"run","wf":"a","input":1}\n');
});

test("reduce", () => {
  let s = initialState();
  s = reduce(s, { t: "run", wf: "a", input: 1 });
  s = reduce(s, { t: "step_start", step: "x", attempt: 1 });
  s = reduce(s, { t: "step_ok", step: "x", output: 5 });
  assert.deepEqual(s.completed, ["x"]);
  assert.equal(s.outputs.x, 5);
});

test("backoff", () => {
  const p = normalizePolicy({ max: 5, baseMs: 100, capMs: 350 });
  assert.deepEqual([1, 2, 3, 4].map((a) => backoffMs(p, a)), [100, 200, 350, 350]);
});
