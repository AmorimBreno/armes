import test from "node:test";
import assert from "node:assert/strict";
import { withRetry } from "../src/retry.mjs";

test("retries once", async () => {
  let n = 0;
  const r = await withRetry(async () => { if (n++ < 1) throw new Error("x"); return "ok"; }, { retries: 1, backoffMs: 1 });
  assert.equal(r, "ok");
});
