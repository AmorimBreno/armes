import { price } from "./pricing.mjs";
import { taxOn, netOf } from "./tax.mjs";
import { applyCoupons } from "./coupons.mjs";
import { InsufficientStockError } from "./errors.mjs";

export function checkout(cart, catalog, { taxRate = 0, coupons = [], taxIncluded = false, commit = false } = {}) {
  const { lines, subtotalCents } = price(cart, catalog);
  for (const l of lines) {
    const avail = catalog.stockOf(l.sku);
    if (l.qty > avail) throw new InsufficientStockError(l.sku, l.qty, avail);
  }
  const { discounts, remaining } = applyCoupons(lines, subtotalCents, coupons);
  const discountTotal = subtotalCents - remaining;
  let tax, total;
  if (taxIncluded) { tax = remaining - netOf(remaining, taxRate); total = remaining; }
  else { tax = taxOn(remaining, taxRate); total = remaining + tax; }
  if (commit) for (const l of lines) catalog.take(l.sku, l.qty);
  return { subtotal: subtotalCents, discounts, discountTotal, taxable: remaining, tax, total };
}
