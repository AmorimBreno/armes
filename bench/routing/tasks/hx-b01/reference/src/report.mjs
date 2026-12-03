import { formatBR, divRoundHalfUp } from "./money.mjs";

export function totals(orders) {
  const revenueCents = orders.reduce((acc, o) => acc + o.totalCents, 0);
  const count = orders.length;
  return { count, revenueCents, averageTicketCents: count ? divRoundHalfUp(revenueCents, count) : 0 };
}

export function renderCsv(orders) {
  const rows = ["id;cliente;subtotal;desconto;imposto;total"];
  for (const o of orders) {
    rows.push([o.id, o.customer, formatBR(o.subtotalCents), formatBR(o.discountCents), formatBR(o.taxCents), formatBR(o.totalCents)].join(";"));
  }
  rows.push(`TOTAL;;;;;${formatBR(totals(orders).revenueCents)}`);
  return rows.join("\n") + "\n";
}
