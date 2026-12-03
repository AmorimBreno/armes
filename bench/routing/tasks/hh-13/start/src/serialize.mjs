export function productRepr(p) {
  return { id: p.id, name: p.name, price: p.price, currency: p.currency, stock: p.stock };
}

export function orderRepr(o) {
  return {
    id: o.id,
    currency: o.currency,
    lines: o.lines.map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, unitPrice: l.unitPrice, total: l.total })),
    subtotal: o.subtotal,
    discount: o.discount,
    total: o.total,
  };
}

export function subscriptionRepr(s) {
  return { id: s.id, url: s.url, events: s.events };
}
