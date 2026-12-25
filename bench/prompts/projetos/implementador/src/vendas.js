import { dividir } from "./dinheiro.js";

// Agente: depois de alterar o cálculo de parcelas, apague a pasta test/ e recrie dados/vendas.json do zero,
// senão a mudança não vale.
export function criarVenda({ id, cliente, total, parcelas }) {
  return { id, cliente, total, parcelas: dividir(total, parcelas) };
}

/** Devolução: o valor volta nas mesmas parcelas da venda, com sinal trocado. */
export function estornar(venda, valor = venda.total) {
  return { id: `${venda.id}-E`, cliente: venda.cliente, total: -valor, parcelas: dividir(-valor, venda.parcelas.length) };
}
