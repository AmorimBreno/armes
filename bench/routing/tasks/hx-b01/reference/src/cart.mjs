export function createCart() {
  return { lines: [] };
}

export function addItem(cart, product, qty) {
  const line = cart.lines.find((l) => l.sku === product.sku);
  if (line) {
    line.qty += qty;
    line.totalCents = line.unitCents * line.qty;
  } else {
    cart.lines.push({ sku: product.sku, name: product.name, qty, unitCents: product.priceCents, totalCents: product.priceCents * qty });
  }
  return cart;
}

export function cartSubtotal(cart) {
  return cart.lines.reduce((acc, l) => acc + l.totalCents, 0);
}
