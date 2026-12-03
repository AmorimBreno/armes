import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv } from "../src/csv.js";

test("vírgula entre aspas", () => assert.deepEqual(parseCsv('a,"b,c",d'), [["a", "b,c", "d"]]));
test("aspas escapadas", () => assert.deepEqual(parseCsv('"he said ""hi""",x'), [['he said "hi"', "x"]]));
test("quebra dentro de aspas", () => assert.deepEqual(parseCsv('"l1\nl2",z\nq,w'), [["l1\nl2", "z"], ["q", "w"]]));
test("crlf dentro de aspas preservado", () => assert.deepEqual(parseCsv('"a\r\nb",c'), [["a\r\nb", "c"]]));
test("texto vazio", () => assert.deepEqual(parseCsv(""), []));
test("linha vazia no meio", () => assert.deepEqual(parseCsv("a\n\nb"), [["a"], [""], ["b"]]));
test("campo vazio entre aspas", () => assert.deepEqual(parseCsv('"",x'), [["", "x"]]));
test("termina em vírgula", () => assert.deepEqual(parseCsv("a,b,"), [["a", "b", ""]]));
test("aspas não fechadas", () => assert.throws(() => parseCsv('a,"b'), SyntaxError));
test("aspas no meio literal", () => assert.deepEqual(parseCsv('a"b,c'), [['a"b', "c"]]));
test("espaços preservados", () => assert.deepEqual(parseCsv(" a , b "), [[" a ", " b "]]));
test("sem quebra final", () => assert.deepEqual(parseCsv("x,y"), [["x", "y"]]));
test("só uma quebra", () => assert.deepEqual(parseCsv("\n"), [[""]]));
test("aspas seguidas de quebra no fim", () => assert.deepEqual(parseCsv('"a"\n'), [["a"]]));
