import test from "node:test";
import assert from "node:assert/strict";
import { render } from "../src/template.mjs";

test("um placeholder", () => {
  assert.equal(render("Hello {{name}}!", { name: "Ana" }), "Hello Ana!");
});

test("dois placeholders na mesma linha", () => {
  assert.equal(render("Hi {{a}} and {{b}}", { a: "x", b: "y" }), "Hi x and y");
});

test("caminho aninhado com espaços", () => {
  assert.equal(render("{{ user.name }}", { user: { name: "Bia" } }), "Bia");
});
