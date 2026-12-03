import { computeTotal, lineTotal, lineTotalBrl } from "./invoice.mjs";
import { formatMoney } from "./currency.mjs";

export function renderSummary(invoice) {
  const lines = invoice.items.map((i) => {
    const cur = i.currency ?? "BRL";
    const base = `${i.desc} x ${i.qty} = ${formatMoney(lineTotal(i), cur)}`;
    return cur === "BRL" ? base : `${base} (${formatMoney(lineTotalBrl(i, invoice.rates))})`;
  });
  lines.push(`TOTAL ${formatMoney(computeTotal(invoice))}`);
  return lines.join("\n");
}
