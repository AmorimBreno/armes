import test from "node:test";
import assert from "node:assert/strict";
import { renderGreeting } from "../src/render.mjs";

test("cumprimenta usuário vindo da query string", () => {
  assert.equal(renderGreeting({ userId: "2" }), "Olá, Bruno!");
});
