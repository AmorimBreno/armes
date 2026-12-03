import { test } from "node:test";
import assert from "node:assert/strict";
import { add, sub, mul, div } from "../src/decimal.js";

test("add", () => assert.equal(add("1.5", "2.25"), "3.75"));
test("sub negativo", () => assert.equal(sub("1", "2.5"), "-1.5"));
test("mul", () => assert.equal(mul("1.5", "2.0"), "3.00"));
test("div", () => assert.equal(div("1", "3", 4), "0.3333"));
