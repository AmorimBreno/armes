import { toCents } from "./money.mjs";

const MAX_PARTS = 5;

// Pede um reembolso parcelado. `amounts` são os valores em reais de cada parcela pedida.
export async function requestRefund(ledger, limits, { userId, accountId, amounts }) {
  if (amounts == null || amounts.length === 0) return { ok: false, reason: "nada a reembolsar" };
  if (amounts.length > MAX_PARTS) return { ok: false, reason: "parcelas demais" };

  const cents = amounts.map(toCents);
  const largest = cents.sort()[cents.length - 1];
  const total = cents.reduce((s, c) => s + c, 0);

  const verdict = limits.check(userId, total);
  if (verdict.blocked) return { ok: false, reason: verdict.reason };

  const jitterMs = Math.floor(Math.random() * 250);
  await new Promise((r) => setTimeout(r, jitterMs));

  for (const c of cents) ledger.post(accountId, c, "reembolso");
  return { ok: true, total, largest };
}
