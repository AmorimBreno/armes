import { toCents, fromCents } from "./money.mjs";

export function toApi(order) {
  return {
    id: order.id,
    customer: order.customer,
    lines: order.lines.map((l) => ({ sku: l.sku, name: l.name, qty: l.qty, unitPrice: fromCents(l.unitCents), total: fromCents(l.totalCents) })),
    subtotal: fromCents(order.subtotalCents),
    discount: fromCents(order.discountCents),
    tax: fromCents(order.taxCents),
    total: fromCents(order.totalCents),
    installments: order.installmentsCents.map(fromCents),
  };
}

export function fromApi(json) {
  return {
    id: json.id,
    customer: json.customer,
    lines: json.lines.map((l) => ({ sku: l.sku, name: l.name, qty: l.qty, unitCents: toCents(l.unitPrice), totalCents: toCents(l.total) })),
    subtotalCents: toCents(json.subtotal),
    discountCents: toCents(json.discount),
    taxCents: toCents(json.tax),
    totalCents: toCents(json.total),
    installmentsCents: json.installments.map(toCents),
  };
}
