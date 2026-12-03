export function toApi(order) {
  return {
    id: order.id,
    customer: order.customer,
    lines: order.lines.map((l) => ({ sku: l.sku, name: l.name, qty: l.qty, unitPrice: l.unit, total: l.total })),
    subtotal: order.subtotal,
    discount: order.discount,
    tax: order.tax,
    total: order.total,
    installments: [...order.installments],
  };
}

export function fromApi(json) {
  return {
    id: json.id,
    customer: json.customer,
    lines: json.lines.map((l) => ({ sku: l.sku, name: l.name, qty: l.qty, unit: l.unitPrice, total: l.total })),
    subtotal: json.subtotal,
    discount: json.discount,
    tax: json.tax,
    total: json.total,
    installments: [...json.installments],
  };
}
