import test from "node:test";
import assert from "node:assert/strict";
import { parseMoney, formatMoney, splitEvenly, applyPercent } from "../src/money.mjs";

test("parse basico", () => {
  assert.equal(parseMoney("R$ 1.234,56"), 123456);
  assert.equal(parseMoney("10"), 1000);
  assert.equal(parseMoney("0,99"), 99);
});
test("parse com uma casa decimal", () => assert.equal(parseMoney("1234,5"), 123450));
test("parse milhoes", () => assert.equal(parseMoney("1.234.567,00"), 123456700));
test("parse negativo", () => assert.equal(parseMoney("-R$ 10,00"), -1000));
test("parse invalido", () => {
  assert.throws(() => parseMoney("abc"), RangeError);
  assert.throws(() => parseMoney("1,234"), RangeError);
  assert.throws(() => parseMoney(""), RangeError);
});
test("parse tipo", () => assert.throws(() => parseMoney(10), TypeError));
test("format", () => {
  assert.equal(formatMoney(123456), "R$ 1.234,56");
  assert.equal(formatMoney(5), "R$ 0,05");
  assert.equal(formatMoney(105), "R$ 1,05");
  assert.equal(formatMoney(100000000), "R$ 1.000.000,00");
});
test("format zero nao tem sinal", () => assert.equal(formatMoney(0), "R$ 0,00"));
test("format negativo", () => assert.equal(formatMoney(-1050), "-R$ 10,50"));
test("format nao inteiro", () => assert.throws(() => formatMoney(1.5), TypeError));
test("split soma bate", () => {
  for (const [c, n] of [[100, 3], [10, 4], [1, 5], [0, 3], [-100, 3], [-7, 2]]) {
    const p = splitEvenly(c, n);
    assert.equal(p.length, n);
    assert.equal(p.reduce((a, b) => a + b, 0), c);
  }
});
test("split distribui resto nas primeiras", () => {
  assert.deepEqual(splitEvenly(100, 3), [34, 33, 33]);
  assert.deepEqual(splitEvenly(10, 4), [3, 3, 2, 2]);
});
test("split negativo", () => assert.deepEqual(splitEvenly(-100, 3), [-34, -33, -33]));
test("split n invalido", () => {
  assert.throws(() => splitEvenly(10, 0), RangeError);
  assert.throws(() => splitEvenly(10, -2), RangeError);
});
test("percent", () => {
  assert.equal(applyPercent(1000, 10), 100);
  assert.equal(applyPercent(1000, 0), 0);
});
test("percent arredonda meio para longe do zero", () => {
  assert.equal(applyPercent(250, 1), 3);
  assert.equal(applyPercent(-250, 1), -3);
});
