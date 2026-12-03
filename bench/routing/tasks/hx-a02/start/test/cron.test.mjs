import test from "node:test";
import assert from "node:assert/strict";
import { nextRun } from "../src/cron.mjs";

test("a cada 15 minutos", () => {
  assert.equal(nextRun("*/15 * * * *", new Date("2024-03-10T10:07:00Z")).toISOString(), "2024-03-10T10:15:00.000Z");
});

test("diário às 3h", () => {
  assert.equal(nextRun("0 3 * * *", new Date("2024-03-10T10:07:00Z")).toISOString(), "2024-03-11T03:00:00.000Z");
});

test("inválida", () => {
  assert.throws(() => nextRun("* * * *", new Date()), Error);
});
