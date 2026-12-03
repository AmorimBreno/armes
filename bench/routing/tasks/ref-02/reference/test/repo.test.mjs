import test from "node:test";
import assert from "node:assert/strict";
import { summarize, summarizeMany } from "../src/repo.mjs";
import { printSummary } from "../src/cli.mjs";

test("summarize", async () => {
  assert.deepEqual(await summarize(1), { name: "Ana", orderCount: 2, total: 42.5, balance: 10 });
});

test("summarize unknown user", async () => {
  await assert.rejects(summarize(99), /user not found: 99/);
});

test("summarizeMany keeps order", async () => {
  const r = await summarizeMany([2, 1]);
  assert.deepEqual(r.map((x) => x.name), ["Beto", "Ana"]);
});

test("printSummary", async () => {
  const lines = [];
  assert.equal(await printSummary(1, (l) => lines.push(l)), true);
  assert.equal(lines[0], "Ana: 2 orders, total 42.5, balance 10");
});
