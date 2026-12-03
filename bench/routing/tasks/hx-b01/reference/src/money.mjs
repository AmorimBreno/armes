export const toCents = (decimal) => Math.round(decimal * 100);
export const fromCents = (cents) => cents / 100;

// percentual com até 2 casas -> pontos-base inteiros
const toBp = (pct) => Math.round(pct * 100);

// x * pct% em centavos, half-up (para valores não negativos; simétrico para negativos)
export function percentOf(cents, pct) {
  const num = cents * toBp(pct);
  const abs = Math.abs(num);
  const r = Math.floor((abs + 5000) / 10000);
  return num < 0 ? -r : r;
}

export function splitEven(total, n) {
  const base = Math.floor(total / n);
  let rest = total - base * n;
  return Array.from({ length: n }, () => (rest-- > 0 ? base + 1 : base));
}

export function divRoundHalfUp(a, b) {
  return Math.floor((2 * a + b) / (2 * b));
}

export function formatBR(cents) {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const int = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const frac = String(abs % 100).padStart(2, "0");
  return (neg ? "-" : "") + int + "," + frac;
}
