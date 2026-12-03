import { test } from "node:test";
import assert from "node:assert/strict";
import { shardFor } from "../src/shard.js";

test("exemplos do legado", () => {
  assert.equal(shardFor("alice"), 7);
  assert.equal(shardFor("bob"), 4);
  assert.equal(shardFor("carol"), 2);
  assert.equal(shardFor("dave"), 15);
  assert.equal(shardFor("erin"), 9);
  assert.equal(shardFor("frank"), 3);
});
