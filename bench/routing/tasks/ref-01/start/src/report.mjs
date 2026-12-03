export function sum(xs) {
  let t = 0;
  for (const x of xs) t += x;
  return t;
}

export function mean(xs) {
  return xs.length ? sum(xs) / xs.length : 0;
}

export function median(xs) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function percentile(xs, p) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[idx];
}

export function formatCurrency(n) {
  const neg = n < 0;
  const cents = Math.round(Math.abs(n) * 100);
  const int = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-" : ""}R$ ${int},${String(cents % 100).padStart(2, "0")}`;
}

export function formatPercent(x) {
  return `${(x * 100).toFixed(1).replace(".", ",")}%`;
}

export function padLeft(s, n) {
  s = String(s);
  return s.length >= n ? s : " ".repeat(n - s.length) + s;
}

export function padRight(s, n) {
  s = String(s);
  return s.length >= n ? s : s + " ".repeat(n - s.length);
}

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
