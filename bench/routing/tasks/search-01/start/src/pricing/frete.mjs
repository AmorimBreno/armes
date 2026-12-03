import { calcularFretePorPeso } from "./peso.mjs";

const FRETE_GRATIS_ACIMA = 20000;

export function calcularFrete(pedido, opcoes = {}) {
  if (pedido.subtotal >= FRETE_GRATIS_ACIMA) return 0;
  const base = calcularFretePorPeso(pedido.pesoTotal);
  return opcoes.expresso ? base * 2 : base;
}
