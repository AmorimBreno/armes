import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv } from "../src/csv.js";

test("simples", () => assert.deepEqual(parseCsv("a,b\n1,2"), [["a", "b"], ["1", "2"]]));
test("crlf e quebra final", () => assert.deepEqual(parseCsv("a,b\r\n1,2\r\n"), [["a", "b"], ["1", "2"]]));
test("campo vazio", () => assert.deepEqual(parseCsv("a,,c"), [["a", "", "c"]]));
