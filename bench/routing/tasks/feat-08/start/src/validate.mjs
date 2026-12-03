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
  });
  return errors;
}
