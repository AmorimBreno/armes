import { volumeCents } from "./rules/volume.mjs";

// Cotação rápida do carrinho (não consome número de nota).
export function quoteItems(items) {
  let gross = 0;
  let discount = 0;
  const out = [];
  for (const it of items || []) {
    const g = it.qty * it.unitCents;
    const v = volumeCents(it.qty, g, { strict: true });
    gross += g;
    discount += v;
    out.push({ sku: it.sku, gross: g, discount: v });
  }
  return { items: out, gross, discount, net: gross - discount };
}
