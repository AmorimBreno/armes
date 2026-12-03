import test from "node:test";
import assert from "node:assert/strict";
import { toCents, fromCents, percentOf, splitEven, formatBR } from "../src/money.mjs";

test("conversões", () => {
  assert.equal(toCents(19.99), 1999);
  assert.equal(toCents(0.29), 29);
  assert.equal(fromCents(1999), 19.99);
});

test("percentOf half-up e splitEven", () => {
  assert.equal(percentOf(10100, 12.5), 1263);
  assert.deepEqual(splitEven(1001, 3), [334, 334, 333]);
});

test("formatBR", () => {
  assert.equal(formatBR(123450), "1.234,50");
  assert.equal(formatBR(-5), "-0,05");
  assert.equal(formatBR(0), "0,00");
});
