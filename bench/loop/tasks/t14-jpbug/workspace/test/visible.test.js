import { test } from "node:test";
import assert from "node:assert/strict";
import { query } from "../src/jp.js";

const doc = { a: { b: [1, 2, 3] }, c: "x", d: [{ v: 1 }, { v: 2 }] };
test("propriedade", () => assert.deepEqual(query(doc, "$.c"), ["x"]));
test("índice negativo", () => assert.deepEqual(query(doc, "$.a.b[-1]"), [3]));
test("curinga", () => assert.deepEqual(query(doc, "$.a.b[*]"), [1, 2, 3]));
test("filtro ==", () => assert.deepEqual(query(doc, "$.d[?(@.v==2)]"), [{ v: 2 }]));
test("inválido", () => assert.throws(() => query(doc, "a.b"), SyntaxError));
