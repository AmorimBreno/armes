import test from "node:test";
import assert from "node:assert/strict";
import { rules } from "../src/rules/index.mjs";
import { createPricer } from "../src/pricing.mjs";

test("regras têm id único e apply", () => {
  assert.equal(new Set(rules.map((r) => r.id)).size, rules.length);
  for (const r of rules) assert.equal(typeof r.apply, "function");
});

test("contadores independentes por pricer", () => {
  const a = createPricer(), b = createPricer();
  const o = { items: [{ sku: "A", qty: 1, unitCents: 100 }] };
  assert.equal(a.priceOrder(o).invoice, "INV-000001");
  assert.equal(a.priceOrder(o).invoice, "INV-000002");
  assert.equal(b.priceOrder(o).invoice, "INV-000001");
});
