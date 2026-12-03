const money = (c) => (c < 0 ? "-" : "") + "R$ " + Math.floor(Math.abs(c) / 100) + "," + String(Math.abs(c) % 100).padStart(2, "0");

export function renderInvoice(r) {
  const out = [];
  out.push("Nota " + r.invoice);
  for (const l of r.lines) {
    out.push(l.sku + " x" + l.qty + "  " + money(l.net));
  }
  out.push("Subtotal: " + money(r.subtotal));
  for (const d of r.discounts) out.push("Desconto " + d.id + ": -" + money(d.cents));
  if (r.shipping > 0) out.push("Frete: " + money(r.shipping));
  else out.push("Frete: gratis");
  if (r.tax > 0) out.push("Imposto: " + money(r.tax));
  out.push("Total: " + money(r.total));
  return out.join("\n");
}
