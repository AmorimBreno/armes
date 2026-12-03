import { test } from "node:test";
import assert from "node:assert/strict";
import { mean, median } from "../src/stats.js";

test("mean básica", () => { assert.equal(mean([1, 2, 3, 6]), 3); assert.equal(mean([5]), 5); assert.equal(mean([-1, 1]), 0); });
test("median ímpar", () => { assert.equal(median([3, 1, 2]), 2); assert.equal(median([7]), 7); });
test("median par é a média dos dois do meio", () => { assert.equal(median([1, 2, 3, 4]), 2.5); assert.equal(median([4, 1]), 2.5); assert.equal(median([10, 2, 38, 23, 38, 23]), 23); });
test("ordenação numérica", () => { assert.equal(median([10, 9, 2]), 9); assert.equal(median([100, 25, 3, 1000, 7]), 25); });
test("não muta", () => { const a = [3, 1, 2]; median(a); assert.deepEqual(a, [3, 1, 2]); const b = [9, 8, 7, 6]; median(b); assert.deepEqual(b, [9, 8, 7, 6]); });
test("vazia", () => { assert.throws(() => mean([]), RangeError); assert.throws(() => median([]), RangeError); });
test("não numéricos", () => { for (const bad of [[1, "2"], [1, NaN], [Infinity], [null]]) { assert.throws(() => mean(bad), TypeError); assert.throws(() => median(bad), TypeError); } });
