import test from "node:test";
import assert from "node:assert/strict";
import { slugify, wordFrequency, wrapText, convertCase, parseDuration, formatDuration } from "../textkit.mjs";

test("slugify", () => assert.equal(slugify("Olá, Mundo!"), "ola-mundo"));
test("freq", () => assert.deepEqual(wordFrequency("a b a", { top: 1 }), [["a", 2]]));
test("wrap", () => assert.equal(wrapText("aa bb cc", 5), "aa bb\ncc"));
test("case", () => assert.equal(convertCase("HTTPServer", "kebab"), "http-server"));
test("duration", () => {
  assert.equal(parseDuration("1h30m"), 5400);
  assert.equal(formatDuration(5400), "1h 30m");
});
