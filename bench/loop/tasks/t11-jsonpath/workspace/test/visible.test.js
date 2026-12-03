import { test } from "node:test";
import assert from "node:assert/strict";
import { query } from "../src/jp.js";

const doc = { a: { b: [1, 2, 3] }, c: "x" };
test("propriedade", () => assert.deepEqual(query(doc, "$.c"), ["x"]));
test("índice", () => assert.deepEqual(query(doc, "$.a.b[1]"), [2]));
test("curinga", () => assert.deepEqual(query(doc, "$.a.b[*]"), [1, 2, 3]));
test("inválido", () => assert.throws(() => query(doc, "a.b"), SyntaxError));
