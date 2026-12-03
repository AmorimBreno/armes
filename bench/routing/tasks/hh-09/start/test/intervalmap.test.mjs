import test from "node:test";
import assert from "node:assert/strict";
import { IntervalMap } from "../src/intervalmap.mjs";

test("assign and get", () => {
  const m = new IntervalMap();
  m.assign(0, 10, "a");
  m.assign(5, 15, "b");
  assert.deepEqual(m.entries(), [[0, 5, "a"], [5, 15, "b"]]);
  assert.equal(m.get(4), "a");
  assert.equal(m.get(15), undefined);
});

test("merges touching equal values", () => {
  const m = new IntervalMap();
  m.assign(0, 5, 1);
  m.assign(5, 10, 1);
  assert.equal(m.size, 1);
  assert.deepEqual(m.entries(), [[0, 10, 1]]);
});

test("gaps", () => {
  const m = new IntervalMap();
  m.assign(2, 4, "x");
  assert.deepEqual(m.gaps(0, 6), [[0, 2], [4, 6]]);
});
