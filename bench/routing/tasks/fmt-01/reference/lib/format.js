import { media } from "./math.js";

export function moeda(n) {
  return "R$ " + n.toFixed(2).replace(".", ",");
}

export function resumo(nome, valores) {
  return `${nome}: ${moeda(media(valores))}`;
}
