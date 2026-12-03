import { toCents, fromCents } from "./money.mjs";

export function loadCatalog(list) {
  const map = new Map();
  for (const p of list) map.set(p.sku, { sku: p.sku, name: p.name, priceCents: toCents(p.price) });
  return map;
}

export function listProducts(catalog) {
  return [...catalog.values()].map((p) => ({ sku: p.sku, name: p.name, price: fromCents(p.priceCents) }));
}
