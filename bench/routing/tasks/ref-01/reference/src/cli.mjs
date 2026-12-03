import { buildReport } from "./report.mjs";
import { formatCurrency } from "./format.mjs";

export function main(sales) {
  const total = sales.reduce((a, s) => a + s.amount, 0);
  return `${buildReport(sales)}\n\nResumo: ${sales.length} vendas, ${formatCurrency(total)}`;
}
