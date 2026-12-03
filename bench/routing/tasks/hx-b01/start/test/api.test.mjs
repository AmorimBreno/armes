import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "../src/api.mjs";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const app = () => createApp({ products: read("../data/products.json"), orders: read("../data/orders.json") });

test("pedido de exemplo", () => {
  const a = app();
  const r = a.handle({ method: "POST", path: "/orders", body: read("./fixtures/order-sample.json") });
  assert.equal(r.status, 201);
  assert.equal(r.body.subtotal, 16.95);
  assert.equal(r.body.discount, 1.7);
  assert.equal(r.body.total, 16.01);
  assert.equal(r.body.installments.length, 2);
  assert.equal(r.body.id, "ord-0003");
});

test("fixture carregada e CSV", () => {
  const a = app();
  const o = a.handle({ method: "GET", path: "/orders/ord-0002" });
  assert.equal(o.body.total, 144.44);
  const csv = a.handle({ method: "GET", path: "/report.csv" }).body;
  assert.ok(csv.endsWith("TOTAL;;;;;182,24\n"));
});

test("erros", () => {
  const a = app();
  assert.equal(a.handle({ method: "POST", path: "/orders", body: { customer: "x", items: [{ sku: "ZZ", qty: 1 }] } }).status, 400);
  assert.equal(a.handle({ method: "GET", path: "/orders/nada" }).status, 404);
});
