import { test } from "node:test";
import assert from "node:assert/strict";
import { mean, median } from "../src/stats.js";

test("mean", () => assert.equal(mean([1, 2, 3, 6]), 3));
test("median ímpar", () => assert.equal(median([3, 1, 2]), 2));
test("median par", () => assert.equal(median([1, 2, 3, 4]), 2));
test("vazia", () => { assert.throws(() => mean([]), RangeError); assert.throws(() => median([]), RangeError); });
