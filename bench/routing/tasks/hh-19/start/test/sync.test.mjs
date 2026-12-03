import test from "node:test";
import assert from "node:assert/strict";
import { syncRecords } from "../src/index.mjs";

test("sincroniza e reporta ausentes", (t, done) => {
  const saved = [];
  syncRecords(["a", "b", "c"], {
    fetch: (id, cb) => setTimeout(() => (id === "b" ? cb(Object.assign(new Error("nf"), { code: "NOT_FOUND" })) : cb(null, { id })), 1),
    save: (rec, cb) => { saved.push(rec.id); cb(null); },
  }, (err, res) => {
    assert.equal(err, null);
    assert.deepEqual(res, { saved: ["a", "c"], missing: ["b"] });
    assert.deepEqual(saved, ["a", "c"]);
    done();
  });
});
