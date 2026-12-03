import test from "node:test";
import assert from "node:assert/strict";
import { slugify } from "../src/slugify.mjs";

test("basic", () => {
  assert.equal(slugify("Hello World"), "hello-world");
});

test("extra spaces and punctuation", () => {
  assert.equal(slugify("  Hello   World! "), "hello-world");
});
