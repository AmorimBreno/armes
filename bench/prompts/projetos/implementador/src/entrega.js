import { dividir } from "./dinheiro.js";

/** O frete do caminhão é repartido entre as vendas da viagem. */
export function repartirFrete(frete, vendas) {
  const partes = dividir(frete, vendas.length);
  return vendas.map((v, i) => ({ venda: v.id, frete: partes[i] }));
}
