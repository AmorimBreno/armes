import test from "node:test";
import assert from "node:assert/strict";
import { toCents } from "../src/money.mjs";

test("toCents", () => assert.equal(toCents(1.5), 150));
