import test from "node:test";
import assert from "node:assert/strict";
import { makeCustomer } from "../src/customers.mjs";
import { computeQuote } from "../src/pricing.mjs";
import { summarize } from "../src/cart.mjs";
import { createRates } from "../src/rates.mjs";
import { memoize } from "../src/memo.mjs";

const items = [{ sku: "A", qty: 1, unit: 1000 }, { sku: "B", qty: 2, unit: 3000 }];

test("quote básico", () => {
  const q = computeQuote(makeCustomer("c1", ["vip"]), items);
  assert.equal(q.subtotal, 7000);
  assert.equal(q.discount, 700);
  assert.equal(q.total, 6300);
});

test("summarize ordena por valor", () => {
  const s = summarize(makeCustomer("c2"), items);
  assert.deepEqual(s.lines.map((l) => l.sku), ["B", "A"]);
  assert.equal(s.totalFmt, "R$ 70,00");
});

test("memoize reaproveita", () => {
  let n = 0;
  const f = memoize((a, b) => { n++; return a + b; });
  assert.equal(f(1, 2), 3);
  assert.equal(f(1, 2), 3);
  assert.equal(n, 1);
});

test("rates converte", async () => {
  const r = createRates({ fetchRate: async () => 5 });
  assert.equal(await r.convert(100, "USD", "BRL"), 500);
});
