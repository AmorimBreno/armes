import { CURRENCIES } from "./currency.mjs";

export function validateInvoice(invoice) {
  const errors = [];
  if (!invoice.id) errors.push("id is required");
  if (!Array.isArray(invoice.items) || invoice.items.length === 0) {
    errors.push("items must be a non-empty array");
    return errors;
  }
  invoice.items.forEach((item, n) => {
    if (typeof item.desc !== "string" || !item.desc) errors.push(`item ${n}: desc is required`);
    if (!Number.isInteger(item.qty) || item.qty < 1) errors.push(`item ${n}: qty must be a positive integer`);
    if (!Number.isInteger(item.unitMinor) || item.unitMinor < 0) errors.push(`item ${n}: unitMinor must be a non-negative integer`);
    const cur = item.currency ?? "BRL";
    if (!CURRENCIES[cur]) errors.push(`item ${n}: unknown currency ${cur}`);
    else if (cur !== "BRL") {
      const r = (invoice.rates ?? {})[cur];
      if (typeof r !== "number" || !Number.isFinite(r) || r <= 0) errors.push(`item ${n}: missing or invalid rate for ${cur}`);
    }
  });
  return errors;
}
