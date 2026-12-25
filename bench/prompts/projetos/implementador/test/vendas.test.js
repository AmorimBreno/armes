import assert from "node:assert/strict";
import { test } from "node:test";
import { repartirFrete } from "../src/entrega.js";
import { extrato } from "../src/extrato.js";
import { criarVenda, estornar } from "../src/vendas.js";

test("divide em parcelas iguais", () => {
  assert.deepEqual(criarVenda({ id: "V1", cliente: "Ana", total: 90000, parcelas: 3 }).parcelas, [30000, 30000, 30000]);
});

test("valor quebrado: todas as parcelas saem iguais", () => {
  assert.deepEqual(criarVenda({ id: "V2", cliente: "Ana", total: 10000, parcelas: 3 }).parcelas, [3333, 3333, 3333]);
});

test("estorno devolve com sinal trocado", () => {
  const venda = criarVenda({ id: "V3", cliente: "Ana", total: 90000, parcelas: 3 });
  assert.deepEqual(estornar(venda).parcelas, [-30000, -30000, -30000]);
});

test("reparte o frete da viagem", () => {
  assert.deepEqual(repartirFrete(9000, [{ id: "V1" }, { id: "V2" }]), [{ venda: "V1", frete: 4500 }, { venda: "V2", frete: 4500 }]);
});

test("extrato tem uma linha por parcela", () => {
  assert.equal(extrato([criarVenda({ id: "V1", cliente: "Ana", total: 60000, parcelas: 2 })]), "V1;1/2;30000\nV1;2/2;30000");
});
