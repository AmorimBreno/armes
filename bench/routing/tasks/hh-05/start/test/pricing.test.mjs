import test from "node:test";
import assert from "node:assert/strict";
import { priceOrder, resetInvoiceCounter, quoteItems, renderInvoice, dailyReport } from "../src/index.mjs";

const base = () => ({
  customer: { id: "c1", tier: "silver", state: "SP", ordersCount: 3 },
  items: [{ sku: "A", qty: 2, unitCents: 1500, category: "general" }],
  shipping: { method: "standard", zone: 2 },
});

test("pedido simples", () => {
  resetInvoiceCounter();
  const r = priceOrder(base());
  assert.equal(r.invoice, "INV-000001");
  assert.equal(r.subtotal, 3000);
  assert.deepEqual(r.discounts, [{ id: "tier", cents: 120 }]);
  assert.equal(r.shipping, 1200);
  assert.equal(r.tax, Math.round((2880 + 1200) * 0.18));
  assert.equal(r.total, 2880 + 1200 + r.tax);
});

test("numeração sequencial", () => {
  resetInvoiceCounter();
  assert.equal(priceOrder(base()).invoice, "INV-000001");
  assert.equal(priceOrder(base()).invoice, "INV-000002");
});

test("cotação e renderização", () => {
  const q = quoteItems([{ sku: "A", qty: 20, unitCents: 100 }]);
  assert.equal(q.discount, 100);
  resetInvoiceCounter();
  assert.match(renderInvoice(priceOrder(base())), /^Nota INV-000001\n/);
});

test("relatório do dia", () => {
  resetInvoiceCounter();
  const rep = dailyReport([base(), { items: [] }, base()]);
  assert.deepEqual(rep.invoices, ["INV-000001", "INV-000003"]);
  assert.equal(rep.rejected[0].index, 1);
});
