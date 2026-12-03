import { sum, mean, median, percentile } from "./stats.mjs";
import { formatCurrency, formatPercent, padLeft, padRight } from "./format.mjs";

export function buildReport(sales) {
  const values = sales.map((s) => s.amount);
  const lines = [];
  lines.push(`${padRight("Produto", 12)}${padLeft("Valor", 14)}`);
  for (const s of sales) lines.push(`${padRight(s.product, 12)}${padLeft(formatCurrency(s.amount), 14)}`);
  lines.push("-".repeat(26));
  lines.push(`${padRight("Total", 12)}${padLeft(formatCurrency(sum(values)), 14)}`);
  lines.push(`${padRight("Média", 12)}${padLeft(formatCurrency(mean(values)), 14)}`);
  lines.push(`${padRight("Mediana", 12)}${padLeft(formatCurrency(median(values)), 14)}`);
  lines.push(`${padRight("P90", 12)}${padLeft(formatCurrency(percentile(values, 90)), 14)}`);
  const big = sales.filter((s) => s.amount >= 1000).length;
  lines.push(`Vendas grandes: ${formatPercent(sales.length ? big / sales.length : 0)}`);
  return lines.join("\n");
}
