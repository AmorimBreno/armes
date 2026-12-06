// Dinheiro em centavos inteiros (reais brasileiros).

export class MoneyError extends TypeError {
  constructor(message) { super(message); this.name = 'MoneyError'; }
}

/** Converte número (reais) ou texto ("1.234,56", "R$ 10", "-3,5") em centavos inteiros. */
export function toCents(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new MoneyError(`valor inválido: ${value}`);
    return Math.round(value * 100);
  }
  if (typeof value === 'string') {
    const s = value.trim().replace(/^R\$\s*/, '');
    const m = /^(-)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(s);
    if (!m) throw new MoneyError(`valor inválido: ${value}`);
    const cents = Number(m[2].replace(/\./g, '')) * 100 + Number((m[3] || '0').padEnd(2, '0'));
    return m[1] && cents ? -cents : cents;
  }
  throw new MoneyError(`valor inválido: ${value}`);
}

export function assertCents(c, what = 'valor') {
  if (!Number.isSafeInteger(c)) throw new MoneyError(`${what} deve ser um inteiro de centavos`);
  return c;
}

/** 123456 → "R$ 1.234,56" */
export function formatBRL(cents) {
  assertCents(cents);
  const abs = Math.abs(cents);
  const units = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, '.');
  const out = `R$ ${units},${String(abs % 100).padStart(2, '0')}`;
  return cents < 0 ? `-${out}` : out;
}

export function sumCents(values) {
  return values.reduce((acc, v) => acc + assertCents(v), 0);
}

/** Percentual de um valor em centavos, arredondado (metade se afasta do zero). */
export function percentOf(cents, percent) {
  assertCents(cents);
  if (typeof percent !== 'number' || !Number.isFinite(percent)) throw new MoneyError('percentual inválido');
  const raw = (Math.abs(cents) * percent) / 100;
  const rounded = Math.round(raw + 1e-9);
  return cents < 0 ? -rounded : rounded;
}

/**
 * Reparte `cents` proporcionalmente a `weights` (inteiros >= 0) pelo método do maior resto.
 * Empates de resto vão para o menor índice. A soma das partes é sempre `cents`.
 */
export function allocate(cents, weights) {
  assertCents(cents);
  if (!weights.length) return [];
  for (const w of weights) if (!Number.isSafeInteger(w) || w < 0) throw new MoneyError('pesos devem ser inteiros >= 0');
  const total = weights.reduce((a, b) => a + b, 0);
  if (total === 0) {
    if (cents !== 0) throw new MoneyError('pesos somam zero');
    return weights.map(() => 0);
  }
  const sign = cents < 0 ? -1n : 1n;
  const amount = BigInt(Math.abs(cents));
  const T = BigInt(total);
  const parts = weights.map(w => (amount * BigInt(w)) / T);
  let left = amount - parts.reduce((a, b) => a + b, 0n);
  const order = weights
    .map((w, i) => ({ i, r: (amount * BigInt(w)) % T, w }))
    .sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1));
  for (const { i, w } of order) {
    if (left === 0n) break;
    if (w === 0) continue;
    parts[i] += 1n;
    left -= 1n;
  }
  return parts.map(p => Number(p * sign) || 0);
}
