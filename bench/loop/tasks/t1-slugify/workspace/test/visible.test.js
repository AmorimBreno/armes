import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify } from "../src/slugify.js";

test("básico", () => assert.equal(slugify("Hello World"), "hello-world"));
test("acentos", () => assert.equal(slugify("Ação Rápida"), "acao-rapida"));
test("espaços extras", () => assert.equal(slugify("  a   b  "), "a-b"));
test("símbolos", () => assert.equal(slugify("a!!b??c"), "a-b-c"));
