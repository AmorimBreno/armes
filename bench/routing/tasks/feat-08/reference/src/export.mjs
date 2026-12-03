import { lineTotal, lineTotalBrl, createInvoice } from "./invoice.mjs";
import { formatPlain } from "./currency.mjs";

const cell = (v) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCSV(invoice) {
  const rows = ["desc,qty,currency,unit,line_total_brl"];
  for (const i of invoice.items) {
    const cur = i.currency ?? "BRL";
    rows.push([cell(i.desc), i.qty, cur, formatPlain(i.unitMinor, cur), formatPlain(lineTotalBrl(i, invoice.rates))].join(","));
  }
  return rows.join("\n");
}

export function toJSON(invoice) {
  return JSON.stringify({ id: invoice.id, items: invoice.items, rates: invoice.rates ?? {} });
}

export function fromJSON(text) {
  return createInvoice(JSON.parse(text));
}
