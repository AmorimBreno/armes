import test from "node:test";
import assert from "node:assert/strict";
import { chunk, last } from "../src/arrays.mjs";

test("chunk", () => assert.deepEqual(chunk([1, 2, 3], 2), [[1, 2], [3]]));
test("last", () => assert.equal(last([1, 2, 3]), 3));
