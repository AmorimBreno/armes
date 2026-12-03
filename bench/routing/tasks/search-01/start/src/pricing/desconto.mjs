export function calcularDesconto(subtotal, cupom) {
  if (!cupom) return 0;
  return Math.round((subtotal * cupom.percentual) / 100);
}
