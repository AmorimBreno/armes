const round2 = (x) => Math.round(x * 100) / 100;

export function lineTotal(price, qty) {
  return round2(price * qty);
}

// lines: [{product, qty}]
export function priceOrder(lines, discountPct) {
  const rows = lines.map(({ product, qty }) => ({
    productId: product.id,
    name: product.name,
    qty,
    unitPrice: product.price,
    total: lineTotal(product.price, qty),
  }));
  const subtotal = round2(rows.reduce((a, r) => a + r.total, 0));
  const discount = round2((subtotal * discountPct) / 100);
  return { lines: rows, subtotal, discount, total: round2(subtotal - discount) };
}
