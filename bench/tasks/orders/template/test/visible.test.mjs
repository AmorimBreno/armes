import test from "node:test";
import assert from "node:assert/strict";
import { Catalog, Cart, checkout } from "../index.mjs";

test("checkout simples", () => {
  const cat = new Catalog().add("a", { name: "A", priceCents: 1000 });
  const cart = new Cart().add("a", 2);
  const r = checkout(cart, cat, { taxRate: 0.1 });
  assert.deepEqual({ subtotal: r.subtotal, tax: r.tax, total: r.total }, { subtotal: 2000, tax: 200, total: 2200 });
});
