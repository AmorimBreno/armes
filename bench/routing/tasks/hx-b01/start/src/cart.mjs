import { add, mul } from "./money.mjs";

export function createCart() {
  return { lines: [] };
}

export function addItem(cart, product, qty) {
  const line = cart.lines.find((l) => l.sku === product.sku);
  if (line) {
    line.qty += qty;
    line.total = mul(line.unit, line.qty);
  } else {
    cart.lines.push({ sku: product.sku, name: product.name, qty, unit: product.price, total: mul(product.price, qty) });
  }
  return cart;
}

export function cartSubtotal(cart) {
  return cart.lines.reduce((acc, l) => add(acc, l.total), 0);
}
