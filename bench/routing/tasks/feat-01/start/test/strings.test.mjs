import test from "node:test";
import assert from "node:assert/strict";
import { capitalize, truncate } from "../src/strings.mjs";

test("capitalize", () => assert.equal(capitalize("abc"), "Abc"));
test("truncate", () => assert.equal(truncate("abcdef", 4), "abc…"));
