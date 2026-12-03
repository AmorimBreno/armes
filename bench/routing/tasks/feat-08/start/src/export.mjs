import { lineTotal } from "./invoice.mjs";
import { createInvoice } from "./invoice.mjs";

const cell = (v) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const dec = (minor) => `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;

export function toCSV(invoice) {
  const rows = ["desc,qty,unit,line_total"];
  for (const i of invoice.items) {
    rows.push([cell(i.desc), i.qty, dec(i.unitMinor), dec(lineTotal(i))].join(","));
  }
  return rows.join("\n");
}

export function toJSON(invoice) {
  return JSON.stringify({ id: invoice.id, items: invoice.items });
}

export function fromJSON(text) {
  return createInvoice(JSON.parse(text));
}
