// Valores monetários sempre em centavos (inteiros).

export function parseMoney(input) {
  if (typeof input !== "string") throw new TypeError("input must be a string");
  const m = /^\s*(-)?\s*(?:R\$)?\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?\s*$/.exec(input);
  if (!m) throw new RangeError(`valor inválido: ${input}`);
  const reais = Number(m[2].replace(/\./g, ""));
  const frac = m[3] === undefined ? 0 : Number(m[3].padEnd(2, "0"));
  const cents = reais * 100 + frac;
  return m[1] ? -cents : cents;
}

export function formatMoney(cents) {
  if (!Number.isInteger(cents)) throw new TypeError("cents must be an integer");
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const reais = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const frac = String(abs % 100).padStart(2, "0");
  return `${neg ? "-" : ""}R$ ${reais},${frac}`;
}

export function splitEvenly(cents, n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError("n must be a positive integer");
  const base = Math.trunc(cents / n);
  let rest = cents - base * n;
  const parts = Array(n).fill(base);
  const step = rest < 0 ? -1 : 1;
  for (let i = 0; rest !== 0; i++, rest -= step) parts[i] += step;
  return parts;
}

export function applyPercent(cents, pct) {
  const raw = (cents * pct) / 100;
  return Math.sign(raw) * Math.round(Math.abs(raw));
}
