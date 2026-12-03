import test from "node:test";
import assert from "node:assert/strict";
import { resolve, normalize } from "../src/url.mjs";

test("resolve básico", () => {
  assert.equal(resolve("http://a/b/c/d;p?q", "g"), "http://a/b/c/g");
  assert.equal(resolve("http://a/b/c/d;p?q", "../g"), "http://a/b/g");
});

test("normalize básico", () => {
  assert.equal(normalize("HTTP://Example.COM:80/a/./b/../c"), "http://example.com/a/c");
});
