import { config } from "./config.mjs";
import { listItems } from "./items.mjs";
import { stockLevel } from "./stock.mjs";
import { round2, csvCell } from "./util.mjs";

export function valuation() {
  const byCategory = {};
  let total = 0;
  for (const it of listItems()) {
    const v = round2(stockLevel(it.sku).onHand * it.price);
    byCategory[it.category] = round2((byCategory[it.category] ?? 0) + v);
    total += v;
  }
  const sorted = Object.fromEntries(Object.entries(byCategory).sort(([a], [b]) => (a < b ? -1 : 1)));
  return { total: round2(total), byCategory: sorted };
}

export function lowStock(threshold = config.lowStockDefault) {
  return listItems()
    .map((it) => ({ sku: it.sku, available: stockLevel(it.sku).available }))
    .filter((r) => r.available < threshold)
    .sort((a, b) => a.available - b.available || (a.sku < b.sku ? -1 : 1));
}

export function exportCsv() {
  const rows = [["sku", "name", "price", "onHand", "reserved"]];
  for (const it of listItems()) {
    const s = stockLevel(it.sku);
    rows.push([it.sku, it.name, it.price.toFixed(2), s.onHand, s.reserved]);
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}
