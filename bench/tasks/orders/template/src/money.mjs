/** Converte um valor em reais (número) para centavos inteiros. */
export function toCents(reais) {
  return Math.round(reais * 100);
}

/** Formata centavos como "R$ 12,34". */
export function fmt(cents) {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  const c = String(abs % 100).padStart(2, "0");
  return `${sign}R$ ${reais},${c}`;
}
