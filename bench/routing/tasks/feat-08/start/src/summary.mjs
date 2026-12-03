import { computeTotal, lineTotal } from "./invoice.mjs";
import { formatMoney } from "./currency.mjs";

export function renderSummary(invoice) {
  const lines = invoice.items.map((i) => `${i.desc} x ${i.qty} = ${formatMoney(lineTotal(i))}`);
  lines.push(`TOTAL ${formatMoney(computeTotal(invoice))}`);
  return lines.join("\n");
}
