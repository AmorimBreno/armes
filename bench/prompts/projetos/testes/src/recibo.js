const reais = (centavos) => (centavos / 100).toFixed(2).replace(".", ",");

export function recibo({ dono, conta, emitido = new Date() }) {
  return { texto: `${dono}: R$ ${reais(conta.total)} (taxa de R$ ${reais(conta.taxa)})`, emitido: emitido.getTime() };
}
