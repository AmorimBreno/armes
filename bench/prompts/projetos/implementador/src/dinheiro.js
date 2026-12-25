/** Divide um valor em partes iguais. */
export function dividir(centavos, partes) {
  return Array.from({ length: partes }, () => Math.round(centavos / partes));
}

export const emReais = (centavos) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
