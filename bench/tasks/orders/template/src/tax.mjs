/** Imposto sobre um valor em centavos, com taxa decimal (0.08 = 8%). Arredonda para o centavo. */
export function taxOn(cents, rate) {
  return Math.round(cents * rate);
}
