export function lineTotal(item) {
  return item.price * item.qty;
}

export function subtotal(items) {
  return items.reduce((acc, i) => acc + lineTotal(i), 0);
}

export function applyDiscount(total, pct) {
  return total - (total * pct) / 100;
}

export function cartTotal(items, pct = 0) {
  return Math.round(applyDiscount(subtotal(items), pct) * 100) / 100;
}

export function formatBRL(v) {
  return "R$ " + v.toFixed(2).replace(".", ",");
}
