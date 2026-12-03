import { priceOrder } from "./pricing.mjs";

// Relatório do dia: precifica cada pedido (consome números de nota) e agrega.
export function dailyReport(orders) {
  const invoices = [];
  const rejected = [];
  let revenue = 0;
  let discounts = 0;
  for (let i = 0; i < orders.length; i++) {
    try {
      const r = priceOrder(orders[i]);
      invoices.push(r.invoice);
      revenue += r.total;
      for (const d of r.discounts) discounts += d.cents;
    } catch (e) {
      rejected.push({ index: i, reason: e.message });
    }
  }
  return { invoices, rejected, revenue, discounts };
}
