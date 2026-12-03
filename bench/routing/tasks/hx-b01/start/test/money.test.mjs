import test from "node:test";
import assert from "node:assert/strict";
import { round2, add, formatBR } from "../src/money.mjs";

test("round2 e add", () => {
  assert.equal(round2(1.239), 1.24);
  assert.equal(add(0.1, 0.2), 0.3);
});

test("formatBR", () => {
  assert.equal(formatBR(1234.5), "1.234,50");
  assert.equal(formatBR(-0.05), "-0,05");
  assert.equal(formatBR(0), "0,00");
});
