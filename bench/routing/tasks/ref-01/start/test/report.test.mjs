import test from "node:test";
import assert from "node:assert/strict";
import { buildReport, mean, formatCurrency } from "../src/report.mjs";

test("mean", () => assert.equal(mean([1, 2, 3]), 2));
test("formatCurrency", () => assert.equal(formatCurrency(1234.5), "R$ 1.234,50"));
test("report tem total", () => assert.match(buildReport([{ product: "a", amount: 10 }]), /Total/));
