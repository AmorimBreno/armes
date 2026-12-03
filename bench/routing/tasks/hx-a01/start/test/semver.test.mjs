import test from "node:test";
import assert from "node:assert/strict";
import { satisfies, maxSatisfying } from "../src/semver.mjs";

test("caret básico", () => {
  assert.equal(satisfies("1.4.0", "^1.2.3"), true);
  assert.equal(satisfies("2.0.0", "^1.2.3"), false);
});

test("maxSatisfying", () => {
  assert.equal(maxSatisfying(["1.0.0", "1.2.0", "2.0.0"], "^1.0.0"), "1.2.0");
  assert.equal(maxSatisfying(["3.0.0"], "^1.0.0"), null);
});

test("hífen e ||", () => {
  assert.equal(satisfies("1.5.0", "1.2.3 - 2.0.0"), true);
  assert.equal(satisfies("3.1.0", "1.x || 3.x"), true);
});
