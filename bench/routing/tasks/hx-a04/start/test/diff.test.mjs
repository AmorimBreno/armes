import test from "node:test";
import assert from "node:assert/strict";
import { unifiedDiff } from "../src/diff.mjs";

test("iguais", () => {
  assert.equal(unifiedDiff("a\nb\n", "a\nb\n"), "");
});

test("uma linha trocada", () => {
  assert.equal(unifiedDiff("a\nb\nc\n", "a\nX\nc\n"), "--- a\n+++ b\n@@ -1,3 +1,3 @@\n a\n-b\n+X\n c\n");
});
