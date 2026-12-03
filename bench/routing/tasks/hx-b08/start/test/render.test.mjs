import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.mjs";

const app = createApp();
const items = [{ name: "Pen", priceCents: 250, currency: "USD", qty: 3 }, { name: "Book", priceCents: 123456, currency: "USD", qty: 1 }];

test("cart", () => {
  assert.equal(app.render("cart", { items }), ["Shopping cart", "You have 2 items in your cart", "3 x Pen: $7.50", "1 x Book: $1,234.56", "Total: $1,242.06"].join("\n"));
  assert.equal(app.render("cart", { items: [] }), "Shopping cart\nYour cart is empty");
});

test("small screens", () => {
  assert.equal(app.render("badge", { count: 1 }), "1 new message");
  assert.equal(app.render("badge", { count: 0 }), "No new messages");
  assert.equal(app.render("eta", { days: 3 }), "Delivery in 3 days");
  assert.equal(app.render("error", { code: "min_qty", count: 1 }), "Minimum order: 1 unit");
});

test("dates and money", () => {
  assert.equal(app.render("order", { id: "7", placedAt: "2024-03-05T10:00:00Z", totalCents: -500, currency: "EUR", status: "shipped" }), "Order #7 placed on 03/05/2024 - -€5.00 (Shipped)");
  assert.equal(app.render("profile", { name: "Ana", memberSince: "2021-11-09" }), "Hello, Ana!\nMember since November 9, 2021");
});
