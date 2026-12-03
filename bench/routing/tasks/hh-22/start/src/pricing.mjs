import { memoize } from "./memo.mjs";

const pctFor = (tags, qty) => {
  let pct = 0;
  if (tags.has("vip")) pct += 10;
  if (tags.has("wholesale") && qty >= 10) pct += 5;
  if (tags.has("staff")) pct += 20;
  return Math.min(pct, 25);
};

export function computeQuote(customer, items, opts = {}) {
  const currency = opts.currency ?? "BRL";
  const coupon = opts.coupon ?? null;
  let subtotal = 0;
  let discount = 0;
  const lines = items.map((it) => {
    const base = it.qty * it.unit;
    let pct = pctFor(customer.tags, it.qty);
    if (coupon === "WELCOME") pct = Math.min(pct + 5, 25);
    const off = Math.round((base * pct) / 100);
    subtotal += base;
    discount += off;
    return { sku: it.sku, qty: it.qty, amount: base - off, pct };
  });
  return { customerId: customer.id, currency, lines, subtotal, discount, total: subtotal - discount };
}

export const quote = memoize(computeQuote, { ttl: 60_000 });
