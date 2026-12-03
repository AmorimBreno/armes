import { Money } from "./money.mjs";

// desconto: `pct`% de `subtotal`, arredondado ao centavo (menor unidade), metade para cima
export function percentOf(subtotal, pct) {
  return Money.of(Math.floor((2 * subtotal.amount * pct + 100) / 200), subtotal.currency);
}

// lines: [{product, qty}] (todas na mesma moeda)
export function priceOrder(lines, discountPct) {
  const rows = lines.map(({ product, qty }) => ({
    productId: product.id,
    name: product.name,
    qty,
    unitPrice: product.price,
    total: product.price.times(qty),
  }));
  const zero = Money.of(0, lines[0].product.price.currency);
  const subtotal = rows.reduce((a, r) => a.add(r.total), zero);
  const discount = percentOf(subtotal, discountPct);
  return { lines: rows, subtotal, discount, total: subtotal.subtract(discount) };
}
