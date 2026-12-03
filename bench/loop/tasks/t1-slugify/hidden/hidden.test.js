import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify } from "../src/slugify.js";

test("vazio", () => assert.equal(slugify(""), ""));
test("só símbolos", () => assert.equal(slugify("!!!---???"), ""));
test("números", () => assert.equal(slugify("Item 42 de 100"), "item-42-de-100"));
test("traços já existentes", () => assert.equal(slugify("a---b"), "a-b"));
test("bordas", () => assert.equal(slugify("--a--"), "a"));
test("ç ã õ ü", () => assert.equal(slugify("Coração ÜNICO"), "coracao-unico"));
test("max corta", () => assert.equal(slugify("hello world", { max: 5 }), "hello"));
test("max não termina em traço", () => assert.equal(slugify("hello world", { max: 6 }), "hello"));
test("max maior que texto", () => assert.equal(slugify("abc", { max: 50 }), "abc"));
test("max 1", () => assert.equal(slugify("ab cd", { max: 1 }), "a"));
test("não string", () => { assert.throws(() => slugify(42), TypeError); assert.throws(() => slugify(null), TypeError); assert.throws(() => slugify(undefined), TypeError); });
test("tabs e quebras", () => assert.equal(slugify("a\tb\nc"), "a-b-c"));
test("maiúsculas", () => assert.equal(slugify("ABC DEF"), "abc-def"));
test("max com borda de traço no meio", () => assert.equal(slugify("ab-cd", { max: 3 }), "ab"));
