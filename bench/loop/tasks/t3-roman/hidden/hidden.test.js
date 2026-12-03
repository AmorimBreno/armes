import { test } from "node:test";
import assert from "node:assert/strict";
import { toRoman, fromRoman } from "../src/roman.js";

test("ida e volta 1..3999", () => { for (let n = 1; n <= 3999; n++) assert.equal(fromRoman(toRoman(n)), n, String(n)); });
test("amostras", () => {
  assert.equal(toRoman(3999), "MMMCMXCIX"); assert.equal(toRoman(444), "CDXLIV"); assert.equal(toRoman(2024), "MMXXIV");
  assert.equal(toRoman(49), "XLIX"); assert.equal(toRoman(90), "XC"); assert.equal(toRoman(400), "CD"); assert.equal(toRoman(3888), "MMMDCCCLXXXVIII");
});
test("fora do intervalo", () => { for (const n of [0, -1, 4000, 1.5, NaN, "5"]) assert.throws(() => toRoman(n), RangeError, String(n)); });
test("inválidos", () => { for (const s of ["", "IIII", "VX", "IC", "IL", "XM", "VV", "ABC", "iv", "MMMM", "IXI", "CMC"]) assert.throws(() => fromRoman(s), SyntaxError, s); });
test("fromRoman não-string", () => assert.throws(() => fromRoman(5), SyntaxError));
