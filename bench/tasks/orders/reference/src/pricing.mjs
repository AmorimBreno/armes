/** Preço das linhas do carrinho: [{ sku, qty, unitCents, totalCents }] e subtotal. */
export function price(cart, catalog) {
  const lines = cart.lines().map(({ sku, qty }) => {
    const unitCents = catalog.get(sku).priceCents;
    return { sku, qty, unitCents, totalCents: unitCents * qty };
  });
  const subtotalCents = lines.reduce((s, l) => s + l.totalCents, 0);
  return { lines, subtotalCents };
}
