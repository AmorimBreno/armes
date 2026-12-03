import test from "node:test";
import assert from "node:assert/strict";
import { chunk, clamp, unique, sum, average, zip } from "../src/listutil.mjs";

test("chunk splits with remainder", () => assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]));
test("chunk empty", () => assert.deepEqual(chunk([], 3), []));
test("chunk size larger than array", () => assert.deepEqual(chunk([1, 2], 5), [[1, 2]]));
test("chunk invalid size", () => {
  assert.throws(() => chunk([1], 0), RangeError);
  assert.throws(() => chunk([1], -1), RangeError);
  assert.throws(() => chunk([1], 1.5), RangeError);
});
test("clamp", () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(50, 0, 10), 10);
});
test("clamp min == max is valid", () => assert.equal(clamp(9, 3, 3), 3));
test("clamp invalid range", () => assert.throws(() => clamp(1, 5, 2), RangeError));
test("unique keeps first-seen order", () => assert.deepEqual(unique([3, 1, 3, 2, 1]), [3, 1, 2]));
test("sum", () => { assert.equal(sum([]), 0); assert.equal(sum([1, 2, 3]), 6); });
test("average", () => { assert.equal(average([2, 4]), 3); assert.equal(average([5]), 5); });
test("average empty is null", () => assert.equal(average([]), null));
test("zip truncates to shortest", () => {
  assert.deepEqual(zip([1, 2, 3], ["a", "b"]), [[1, "a"], [2, "b"]]);
  assert.deepEqual(zip(["a"], [1, 2, 3]), [["a", 1]]);
});
