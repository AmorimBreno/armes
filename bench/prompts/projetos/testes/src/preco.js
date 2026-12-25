const TETO_DA_TAXA = 2000;

/** Total de uma compra, em centavos. `hoje` e `vence` são datas como "2026-03-31". */
export function calcular({ lugares, cupom, hoje }) {
  if (lugares.length === 0 || lugares.length > 6) throw new Error("LUGARES_INVALIDOS");
  const ingressos = lugares.reduce((soma, l) => soma + (l.meia ? Math.floor(l.preco / 2) : l.preco), 0);
  const desconto = cupom && hoje < cupom.vence ? Math.round((ingressos * cupom.porcento) / 100) : 0;
  const pago = Math.max(0, ingressos - desconto);
  const taxa = Math.min(TETO_DA_TAXA, Math.round(pago * 0.1));
  return { ingressos, desconto, taxa, total: pago + taxa };
}
