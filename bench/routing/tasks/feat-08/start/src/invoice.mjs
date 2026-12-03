export function createInvoice({ id, items }) {
  return { id, items: items.map((i) => ({ ...i })) };
}

export function lineTotal(item) {
  return item.qty * item.unitMinor;
}

export function computeTotal(invoice) {
  return invoice.items.reduce((sum, i) => sum + lineTotal(i), 0);
}
