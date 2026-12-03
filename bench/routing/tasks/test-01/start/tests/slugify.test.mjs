import test from "node:test";
import assert from "node:assert/strict";
import { slugify } from "../src/slugify.mjs";

test("smoke", () => {
  assert.equal(typeof slugify("a"), "string");
});
