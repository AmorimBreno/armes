import test from "node:test";
import assert from "node:assert/strict";
import { parseCron, nextRun, matches } from "../cron.mjs";

test("parse simples", () => assert.deepEqual(parseCron("*/20 1 * jan mon").minutes, [0, 20, 40]));
test("próxima execução", () => assert.equal(nextRun("30 9 * * *", new Date("2025-03-10T09:30:00Z")).toISOString(), "2025-03-11T09:30:00.000Z"));
test("casa", () => assert.equal(matches("0 0 1 1 *", new Date("2025-01-01T00:00:00Z")), true));
