import test from "node:test";
import assert from "node:assert/strict";
import { sum } from "../src/listutil.mjs";

test("sum smoke", () => assert.equal(typeof sum([1]), "number"));
