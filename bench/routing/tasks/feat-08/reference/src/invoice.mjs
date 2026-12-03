import { CURRENCIES } from "./currency.mjs";

export function createInvoice({ id, items, rates = {} }) {
  return { id, items: items.map((i) => ({ ...i, currency: i.currency ?? "BRL" })), rates: { ...rates } };
}

export function lineTotal(item) {
  return item.qty * item.unitMinor;
}

export function lineTotalBrl(item, rates = {}) {
  const cur = item.currency ?? "BRL";
  const minor = lineTotal(item);
  if (cur === "BRL") return minor;
  return Math.round((minor * rates[cur] * 100) / 10 ** CURRENCIES[cur].exp);
}

export function computeTotal(invoice) {
  return invoice.items.reduce((sum, i) => sum + lineTotalBrl(i, invoice.rates), 0);
}
