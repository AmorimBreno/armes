import test from "node:test";
import assert from "node:assert/strict";
import { slugify } from "../src/slugify.mjs";

test("basico", () => assert.equal(slugify("Hello World"), "hello-world"));
test("minusculas", () => assert.equal(slugify("ABC"), "abc"));
test("acentos", () => assert.equal(slugify("Ação é coração"), "acao-e-coracao"));
test("simbolos consecutivos viram um separador", () => assert.equal(slugify("a   !!  b"), "a-b"));
test("bordas aparadas", () => assert.equal(slugify("  --oi--  "), "oi"));
test("separador custom", () => assert.equal(slugify("a b c", { separator: "_" }), "a_b_c"));
test("maxLength corta", () => assert.equal(slugify("abcdefghij", { maxLength: 4 }), "abcd"));
test("maxLength nao deixa separador no fim", () => assert.equal(slugify("ab cd", { maxLength: 3 }), "ab"));
test("tipo invalido", () => assert.throws(() => slugify(42), TypeError));
test("vazio", () => assert.equal(slugify(""), ""));
