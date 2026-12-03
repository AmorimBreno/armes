import { roundDiv } from "./money.mjs";

// lines: [{desc, cents}] (cents pode ser negativo: crédito). discountBps / taxBps em pontos-base.
export function buildInvoice({ lines, discountBps = 0, taxBps = 0 }) {
  const out = lines.map((l) => ({ desc: l.desc, cents: l.cents, discountCents: 0 }));
  if (discountBps > 0) {
    for (const l of out) if (l.cents > 0) l.discountCents = roundDiv(l.cents * discountBps, 10000);
  }
  const subtotal = out.reduce((a, l) => a + l.cents, 0);
  const discount = out.reduce((a, l) => a + l.discountCents, 0);
  const net = subtotal - discount;
  const tax = roundDiv(net * taxBps, 10000);
  return { lines: out, subtotal, discount, net, tax, total: net + tax };
}
