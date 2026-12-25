import assert from "node:assert/strict";
import { test } from "node:test";
import { devolver } from "../src/alugueis.js";
import { livres } from "../src/estoque.js";
import { multa } from "../src/multa.js";

const aberto = { id: "a1", ferramenta: "serra", cliente: "Nair", devolverEm: "2026-03-10", status: "aberto" };

test("multa conta cada dia de atraso", () => {
  assert.equal(multa(aberto, "2026-03-12"), 3000);
  assert.equal(multa(aberto, "2026-03-10"), 0);
});

test("ferramenta alugada não está livre", () => {
  assert.deepEqual(livres(["serra", "furadeira"], [aberto]), ["furadeira"]);
  assert.deepEqual(livres(["serra"], [devolver(aberto)]), ["serra"]);
});
