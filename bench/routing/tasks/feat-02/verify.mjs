import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const fail = (m) => { console.log(m); process.exit(1); };
try {
  const m = await import(pathToFileURL(resolve("src/arrays.mjs")).href);
  if (typeof m.uniqueBy !== "function") fail("uniqueBy not exported");
  assert.deepEqual(m.uniqueBy([1, 2, 1, 3, 2]), [1, 2, 3]);
  const input = [{ id: 1, n: "a" }, { id: 2, n: "b" }, { id: 1, n: "c" }];
  const snap = JSON.stringify(input);
  const r = m.uniqueBy(input, (x) => x.id);
  assert.deepEqual(r, [input[0], input[1]]);
  assert.equal(r[0], input[0]);
  assert.equal(JSON.stringify(input), snap);
  assert.notEqual(r, input);
  assert.deepEqual(m.uniqueBy([]), []);
  assert.deepEqual(m.uniqueBy([NaN, NaN, 0, -0]), [NaN, 0]);
  assert.deepEqual(m.uniqueBy(["a", "A", "b"], (s) => s.toLowerCase()), ["a", "b"]);
  assert.deepEqual(m.chunk([1, 2, 3], 2), [[1, 2], [3]]);
} catch (e) { fail("check failed: " + e.message); }
