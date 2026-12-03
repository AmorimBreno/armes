import test from "node:test";
import assert from "node:assert/strict";
import { cycleFor } from "../src/cycles.mjs";
import { prorateRemaining, quoteChange } from "../src/proration.mjs";
import { buildInvoice } from "../src/invoice.mjs";
import { roundDiv, allocate } from "../src/money.mjs";
import { startOfLocalDay, localDate } from "../src/tz.mjs";

test("ciclo simples", () => {
  assert.deepEqual(cycleFor(15, "2024-05-20"), { start: "2024-05-15", end: "2024-06-15" });
  assert.deepEqual(cycleFor(15, "2024-05-10"), { start: "2024-04-15", end: "2024-05-15" });
});

test("início do dia em Nova York", () => {
  const ms = startOfLocalDay("2024-06-01", "America/New_York");
  assert.equal(new Date(ms).toISOString(), "2024-06-01T04:00:00.000Z");
  assert.equal(localDate(ms, "America/New_York"), "2024-06-01");
});

test("pró-rata em UTC", () => {
  const at = Date.UTC(2024, 4, 25, 12);
  assert.equal(prorateRemaining(3100, 15, "UTC", at), 2100);
});

test("troca de plano", () => {
  const at = Date.UTC(2024, 4, 25, 12);
  const q = quoteChange({ oldPriceCents: 3100, newPriceCents: 6200, anchorDay: 15, tz: "UTC" }, at);
  assert.deepEqual(q, { credit: -2100, charge: 4200, net: 2100 });
});

test("fatura sem desconto", () => {
  const inv = buildInvoice({ lines: [{ desc: "a", cents: 1000 }, { desc: "b", cents: 500 }], taxBps: 1000 });
  assert.equal(inv.total, 1650);
});

test("money", () => {
  assert.equal(roundDiv(7, 2), 4);
  assert.deepEqual(allocate(10, [1, 1, 1]), [4, 3, 3]);
});
