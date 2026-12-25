import assert from "node:assert/strict";
import { test } from "node:test";
import { naFila, total } from "../src/ordens.js";

const ordem = (id, situacao, entrada, mais = {}) => ({ id, telefone: "0000-0001", pecas: 5000, maoDeObra: 5000, entrada, situacao, ...mais });

test("o total soma peças e mão de obra", () => {
  const nova = ordem(2, "aberta", "2026-12-02");
  assert.equal(total(nova, [ordem(1, "entregue", "2026-12-01"), nova]), 10000);
});

test("a lista segue a ordem de chegada", () => {
  const lista = [ordem(3, "aberta", "2026-12-03"), ordem(1, "pronta", "2026-12-01"), ordem(2, "consertando", "2026-12-02")];
  assert.deepEqual(naFila(lista).map((o) => o.id), [1, 2, 3]);
});
