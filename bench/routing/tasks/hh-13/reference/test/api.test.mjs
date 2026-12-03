import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/http.mjs";
import { createClient } from "../src/client.mjs";
import { renderProduct, renderOrder } from "../src/cli.mjs";
import { Money } from "../src/money.mjs";

test("get product + etag", () => {
  const app = createApp();
  const r = app.handle({ method: "GET", path: "/products/p-002", headers: {} });
  assert.equal(r.status, 200);
  assert.equal(r.body.price, 19.99);
  const again = app.handle({ method: "GET", path: "/products/p-002", headers: { "if-none-match": r.headers.etag } });
  assert.equal(again.status, 304);
});

test("order flow v1 e v2", () => {
  for (const version of [1, 2]) {
    const app = createApp();
    const c = createClient(app.handle, { version });
    const o = c.placeOrder({ items: [{ productId: "p-001", qty: 2 }], discountPct: 10 });
    assert.ok(o.subtotal.equals(Money.of(700, "BRL")));
    assert.ok(o.discount.equals(Money.of(70, "BRL")));
    assert.ok(o.total.equals(Money.of(630, "BRL")));
    assert.equal(c.getProduct("p-001").stock, 118);
  }
});

test("cli", () => {
  const app = createApp();
  const c = createClient(app.handle);
  assert.equal(renderProduct(c.getProduct("p-001")), "p-001  Caneta  BRL 3,50  (estoque: 120)");
  assert.equal(renderProduct(c.getProduct("p-001"), "en-US"), "p-001  Caneta  BRL 3.50  (stock: 120)");
  const o = c.placeOrder({ items: [{ productId: "p-001", qty: 2 }] });
  assert.equal(renderOrder(o), "2 x Caneta  BRL 3,50 = BRL 7,00\nSubtotal: BRL 7,00\nTotal: BRL 7,00");
});
