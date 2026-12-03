export function toCents(valor) {
  return Math.round(valor * 100);
}

export function formatBRL(valor) {
  const cents = Math.abs(toCents(valor));
  const inteiro = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const frac = String(cents % 100).padStart(2, "0");
  return `${valor < 0 && cents !== 0 ? "-" : ""}R$ ${inteiro},${frac}`;
}
