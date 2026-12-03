import test from "node:test";
import assert from "node:assert/strict";
import { applyPatch } from "../src/jsonpatch.mjs";

test("add e replace", () => {
  const out = applyPatch({ a: 1 }, [{ op: "add", path: "/b", value: 2 }, { op: "replace", path: "/a", value: 3 }]);
  assert.deepEqual(out, { a: 3, b: 2 });
});

test("não muta e erro lança", () => {
  const doc = { a: [1, 2] };
  assert.throws(() => applyPatch(doc, [{ op: "remove", path: "/a/0" }, { op: "remove", path: "/zzz" }]), Error);
  assert.deepEqual(doc, { a: [1, 2] });
});

test("append", () => {
  assert.deepEqual(applyPatch({ a: [1] }, [{ op: "add", path: "/a/-", value: 2 }]), { a: [1, 2] });
});
