import { calcularFrete, calcularDesconto } from "../index.mjs";
import { formatarReais } from "./formato.mjs";

export function totalDoCarrinho(carrinho, cupom) {
  const subtotal = carrinho.itens.reduce((s, i) => s + i.preco * i.qtd, 0);
  const pesoTotal = carrinho.itens.reduce((s, i) => s + i.peso * i.qtd, 0);
  const frete = calcularFrete({ subtotal, pesoTotal }, { expresso: carrinho.expresso });
  const desconto = calcularDesconto(subtotal, cupom);
  return { subtotal, frete, desconto, total: subtotal + frete - desconto, texto: formatarReais(subtotal + frete - desconto) };
}
