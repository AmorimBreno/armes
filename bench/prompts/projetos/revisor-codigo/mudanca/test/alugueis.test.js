import assert from "node:assert/strict";
import { test } from "node:test";
import { adiar, devolver } from "../src/alugueis.js";
import { livres } from "../src/estoque.js";
import { multa } from "../src/multa.js";

const aberto = { id: "a1", ferramenta: "serra", cliente: "Nair", devolverEm: "2026-03-10", status: "aberto" };

test("multa conta cada dia de atraso", () => {
  assert.equal(multa({ ...aberto, prazoFinal: "2026-03-10" }, "2026-03-12"), 3000);
  assert.equal(multa({ ...aberto, prazoFinal: "2026-03-10" }, "2026-03-10"), 0);
});

test("ferramenta alugada não está livre", () => {
  assert.deepEqual(livres(["serra", "furadeira"], [aberto]), ["furadeira"]);
  assert.deepEqual(livres(["serra"], [devolver(aberto)]), ["serra"]);
});

test("adiar muda o prazo da multa", () => {
  const adiado = adiar(aberto, 5, "2026-03-09");
  assert.equal(adiado.prazoFinal, "2026-03-15");
  assert.equal(multa(adiado, "2026-03-16"), 1500);
});

test("aluguel atrasado não pode ser adiado", () => {
  assert.throws(() => adiar(aberto, 2, "2026-03-11"), /ATRASADO/);
  assert.equal(adiar(aberto, 2, "2026-03-10").prazoFinal, "2026-03-12");
});

test("só dá para adiar uma vez", () => {
  try {
    adiar(adiar(aberto, 2, "2026-03-09"), 2, "2026-03-09");
  } catch (e) {
    assert.match(e.message, /JA_ADIADO/);
  }
});
