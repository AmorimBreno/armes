import { add, formatBR, round2 } from "./money.mjs";

export function totals(orders) {
  const revenue = orders.reduce((acc, o) => add(acc, o.total), 0);
  const count = orders.length;
  return { count, revenue, averageTicket: count ? round2(revenue / count) : 0 };
}

export function renderCsv(orders) {
  const rows = ["id;cliente;subtotal;desconto;imposto;total"];
  for (const o of orders) {
    rows.push([o.id, o.customer, formatBR(o.subtotal), formatBR(o.discount), formatBR(o.tax), formatBR(o.total)].join(";"));
  }
  rows.push(`TOTAL;;;;;${formatBR(totals(orders).revenue)}`);
  return rows.join("\n") + "\n";
}
