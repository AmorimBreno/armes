export function formatarReais(centavos) {
  return "R$ " + (centavos / 100).toFixed(2).replace(".", ",");
}
