import { formatMoney } from "../format.mjs";

export function cartLines(items) {
  const lines = items.map((it) => `${it.qty} x ${it.name}: ${formatMoney(it.priceCents * it.qty, it.currency)}`);
  const total = items.reduce((s, it) => s + it.priceCents * it.qty, 0);
  lines.push(`Total: ${formatMoney(total, items[0].currency)}`);
  return lines;
}

export function renderCart({ items }) {
  if (items.length === 0) return ["Shopping cart", "Your cart is empty"].join("\n");
  const n = items.length;
  return ["Shopping cart", `You have ${n} ${n === 1 ? "item" : "items"} in your cart`, ...cartLines(items)].join("\n");
}
