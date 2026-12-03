import { createCart, addItem, cartSubtotal } from "./cart.mjs";
import { discountFor, taxFor, totalFor, splitInstallments } from "./pricing.mjs";

export function createOrder({ id, customer, catalog, items, discountPct = 0, taxRate = 0, installments = 1 }) {
  if (!Array.isArray(items) || items.length === 0) throw new Error("pedido sem itens");
  if (!Number.isInteger(installments) || installments < 1 || installments > 12) throw new Error("parcelas inválidas");
  const cart = createCart();
  for (const it of items) {
    const product = catalog.get(it.sku);
    if (!product) throw new Error(`sku desconhecido: ${it.sku}`);
    if (!Number.isInteger(it.qty) || it.qty <= 0) throw new Error(`quantidade inválida: ${it.qty}`);
    addItem(cart, product, it.qty);
  }
  const subtotalCents = cartSubtotal(cart);
  const discountCents = discountFor(subtotalCents, discountPct);
  const taxCents = taxFor(subtotalCents - discountCents, taxRate);
  const totalCents = totalFor(subtotalCents, discountCents, taxCents);
  return {
    id,
    customer,
    lines: cart.lines,
    subtotalCents,
    discountCents,
    taxCents,
    totalCents,
    installmentsCents: splitInstallments(totalCents, installments),
  };
}
