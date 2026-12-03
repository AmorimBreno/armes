import { price } from "./pricing.mjs";
import { taxOn } from "./tax.mjs";

/** Fecha a compra: { subtotal, tax, total } em centavos. */
export function checkout(cart, catalog, { taxRate = 0 } = {}) {
  const { subtotalCents } = price(cart, catalog);
  const tax = taxOn(subtotalCents, taxRate);
  return { subtotal: subtotalCents, tax, total: subtotalCents + tax };
}
