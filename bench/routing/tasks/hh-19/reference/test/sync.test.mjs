import test from "node:test";
import assert from "node:assert/strict";
import { syncRecords } from "../src/index.mjs";

test("sincroniza e reporta ausentes", async () => {
  const saved = [];
  const res = await syncRecords(["a", "b", "c"], {
    fetch: async (id) => { await new Promise((r) => setTimeout(r, 1)); if (id === "b") throw Object.assign(new Error("nf"), { code: "NOT_FOUND" }); return { id }; },
    save: async (rec) => { saved.push(rec.id); },
  });
  assert.deepEqual(res, { saved: ["a", "c"], missing: ["b"] });
  assert.deepEqual(saved, ["a", "c"]);
});
