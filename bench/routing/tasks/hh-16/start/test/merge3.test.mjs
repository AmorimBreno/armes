import test from "node:test";
import assert from "node:assert/strict";
import { merge3 } from "../src/merge3.mjs";

test("sem mudanças", () => {
  const r = merge3(["a", "b"], ["a", "b"], ["a", "b"]);
  assert.deepEqual(r, { chunks: [{ type: "ok", lines: ["a", "b"] }], conflicts: 0 });
});

test("mudanças em lugares distintos", () => {
  const r = merge3(["a", "b", "c", "d"], ["A", "b", "c", "d"], ["a", "b", "c", "D"]);
  assert.deepEqual(r, { chunks: [{ type: "ok", lines: ["A", "b", "c", "D"] }], conflicts: 0 });
});

test("conflito simples", () => {
  const r = merge3(["a", "b", "c"], ["a", "X", "c"], ["a", "Y", "c"]);
  assert.equal(r.conflicts, 1);
  assert.deepEqual(r.chunks[1], { type: "conflict", base: ["b"], ours: ["X"], theirs: ["Y"] });
});
