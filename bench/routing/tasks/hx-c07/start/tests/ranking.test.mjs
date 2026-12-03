import test from "node:test";
import assert from "node:assert/strict";
import { rank } from "../src/ranking.mjs";

test("fumaça", () => {
  assert.equal(rank([{ name: "a", score: 1, at: 1 }]).length, 1);
});
