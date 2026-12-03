import { orders } from "./data/orders.mjs";
import { customers } from "./data/customers.mjs";
import { catalog } from "./data/catalog.mjs";
import { applyDiscounts } from "./pricing/engine.mjs";
import { taxFor } from "./tax/index.mjs";

export function buildInvoice(orderId) {
  const order = orders[orderId];
  const customer = customers[order.customerId];
  const lines = order.lines.map((l) => ({ ...l, ...catalog[l.sku], lineCents: catalog[l.sku].priceCents * l.qty }));
  const subtotalCents = lines.reduce((s, l) => s + l.lineCents, 0);
  const { applied, totalAfterCents } = applyDiscounts({ order, customer, lines, subtotalCents });
  const taxCents = taxFor(customer).compute(totalAfterCents);
  return { subtotalCents, discounts: applied, taxCents, totalCents: totalAfterCents + taxCents };
}
