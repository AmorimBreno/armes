import { quote } from "./pricing.mjs";
import { money } from "./format.mjs";

export function summarize(customer, items, opts) {
  const q = quote(customer, items, opts);
  q.lines.sort((a, b) => b.amount - a.amount || a.sku.localeCompare(b.sku));
  for (const l of q.lines) l.label = `${l.sku} x${l.qty}`;
  q.totalFmt = (q.totalFmt ? q.totalFmt + " " : "") + money(q.total, q.currency);
  return q;
}
