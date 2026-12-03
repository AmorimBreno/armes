import test from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "../src/index.mjs";

test("deduplica chamadas concorrentes", (t, done) => {
  let loads = 0;
  const l = createLoader((k, cb) => { loads++; setTimeout(() => cb(null, k + "!"), 5); });
  let got = 0;
  for (let i = 0; i < 3; i++) l.get("a", (err, v) => { assert.equal(v, "a!"); if (++got === 3) { assert.equal(loads, 1); done(); } });
});
