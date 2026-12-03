import test from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "../src/index.mjs";

test("deduplica chamadas concorrentes", async () => {
  let loads = 0;
  const l = createLoader(async (k) => { loads++; await new Promise((r) => setTimeout(r, 5)); return k + "!"; });
  const vs = await Promise.all([l.get("a"), l.get("a"), l.get("a")]);
  assert.deepEqual(vs, ["a!", "a!", "a!"]);
  assert.equal(loads, 1);
});
