const money = (m, v) => (v === 1 ? m.toNumber() : m.toJSON());

export function productRepr(p, version = 1) {
  if (version === 1) return { id: p.id, name: p.name, price: p.price.toNumber(), currency: p.price.currency, stock: p.stock };
  return { id: p.id, name: p.name, price: p.price.toJSON(), stock: p.stock };
}

export function orderRepr(o, version = 1) {
  const lines = o.lines.map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, unitPrice: money(l.unitPrice, version), total: money(l.total, version) }));
  const rest = { subtotal: money(o.subtotal, version), discount: money(o.discount, version), total: money(o.total, version) };
  if (version === 1) return { id: o.id, currency: o.currency, lines, ...rest };
  return { id: o.id, lines, ...rest };
}

export function subscriptionRepr(s, version = 1) {
  return version === 1 ? { id: s.id, url: s.url, events: s.events } : { id: s.id, url: s.url, events: s.events, version: s.version };
}
