import { toCents } from "./money.mjs";

// Tarifa por faixa de valor (em centavos). Faixas semiabertas [from, to).
const TIERS = [
  { from: 0, to: 10_000, flat: 0, bps: 0 },
  { from: 10_000, to: 100_000, flat: 150, bps: 50 },
  { from: 100_000, to: Infinity, flat: 400, bps: 30 },
];

export function feeFor(cents) {
  if (!Number.isInteger(cents) || cents < 0) throw new RangeError("valor inválido");
  const tier = TIERS.find((t) => cents >= t.from && cents < t.to);
  return tier.flat + Math.floor((cents * tier.bps) / 10_000);
}

export function chargeFee(ledger, accountId, cents, memo = "tarifa") {
  const fee = feeFor(cents);
  if (fee > 0) ledger.post(accountId, -fee, memo);
  return fee;
}

export const feeForReais = (reais) => feeFor(toCents(reais));
