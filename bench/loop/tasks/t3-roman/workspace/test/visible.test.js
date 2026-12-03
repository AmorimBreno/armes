import { test } from "node:test";
import assert from "node:assert/strict";
import { toRoman, fromRoman } from "../src/roman.js";

test("toRoman casos", () => {
  assert.equal(toRoman(1), "I");
  assert.equal(toRoman(4), "IV");
  assert.equal(toRoman(9), "IX");
  assert.equal(toRoman(58), "LVIII");
  assert.equal(toRoman(1994), "MCMXCIV");
});
test("fromRoman casos", () => {
  assert.equal(fromRoman("I"), 1);
  assert.equal(fromRoman("IV"), 4);
  assert.equal(fromRoman("LVIII"), 58);
  assert.equal(fromRoman("MCMXCIV"), 1994);
});
