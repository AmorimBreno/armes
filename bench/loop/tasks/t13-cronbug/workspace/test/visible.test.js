import { test } from "node:test";
import assert from "node:assert/strict";
import { nextRun } from "../src/cron.js";
const d = (s) => new Date(s);

test("a cada minuto (estritamente depois)", () => assert.equal(nextRun("* * * * *", d("2024-03-10T10:00:30Z")).toISOString(), "2024-03-10T10:01:00.000Z"));
test("hora fixa", () => assert.equal(nextRun("30 14 * * *", d("2024-03-10T10:00:00Z")).toISOString(), "2024-03-10T14:30:00.000Z"));
test("lista", () => assert.equal(nextRun("5,20,40 8 * * *", d("2024-03-10T08:21:00Z")).toISOString(), "2024-03-10T08:40:00.000Z"));
test("campos a menos", () => assert.throws(() => nextRun("* * * *", d("2024-01-01T00:00:00Z")), SyntaxError));
