import test from "node:test";
import assert from "node:assert/strict";
import * as inv from "../src/inventory.mjs";

test.beforeEach(() => inv.resetAll());

test("itens e estoque", () => {
  inv.addItem("A1", { name: "Parafuso", price: 1.5, category: "ferragens" });
  inv.receive("A1", 10, { lot: "L1", expires: "2030-01-01" });
  inv.receive("A1", 5, { lot: "L0", expires: "2029-01-01" });
  assert.deepEqual(inv.stockLevel("A1"), { onHand: 15, reserved: 0, available: 15 });
  inv.reserve("o1", "A1", 7);
  const picks = inv.ship("o1");
  assert.deepEqual(picks, [{ sku: "A1", lot: "L0", qty: 5 }, { sku: "A1", lot: "L1", qty: 2 }]);
});

test("quote com tier e taxa", () => {
  inv.addItem("B1", { price: 10, breaks: [{ min: 10, pct: 0.1 }] });
  const q = inv.quote([{ sku: "B1", qty: 10 }], { tier: "gold" });
  assert.equal(q.lines[0].unit, 8.1);
  assert.equal(q.total, 87.68);
});

test("configure muda o objeto config exportado", () => {
  inv.configure({ taxRate: 0.1 });
  assert.equal(inv.config.taxRate, 0.1);
  inv.resetAll();
  assert.equal(inv.config.taxRate, 0.0825);
});

test("snapshot/restore", () => {
  inv.addItem("C1", { price: 3 });
  inv.receive("C1", 4);
  const snap = inv.snapshot();
  inv.resetAll();
  inv.restore(snap);
  assert.equal(inv.stockLevel("C1").onHand, 4);
});
