import { createCart, addItem, cartSubtotal } from "./cart.mjs";
import { discountFor, taxFor, totalFor, splitInstallments } from "./pricing.mjs";
import { sub } from "./money.mjs";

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
  const subtotal = cartSubtotal(cart);
  const discount = discountFor(subtotal, discountPct);
  const tax = taxFor(sub(subtotal, discount), taxRate);
  const total = totalFor(subtotal, discount, tax);
  return {
    id,
    customer,
    lines: cart.lines,
    subtotal,
    discount,
    tax,
    total,
    installments: splitInstallments(total, installments),
  };
}
