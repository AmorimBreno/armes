import test from "node:test";
import assert from "node:assert/strict";
import { summarize, summarizeMany } from "../src/repo.mjs";
import { printSummary } from "../src/cli.mjs";

test("summarize", (t, done) => {
  summarize(1, (err, s) => {
    assert.ifError(err);
    assert.deepEqual(s, { name: "Ana", orderCount: 2, total: 42.5, balance: 10 });
    done();
  });
});

test("summarize unknown user", (t, done) => {
  summarize(99, (err) => {
    assert.match(err.message, /user not found: 99/);
    done();
  });
});

test("summarizeMany keeps order", (t, done) => {
  summarizeMany([2, 1], (err, r) => {
    assert.ifError(err);
    assert.deepEqual(r.map((x) => x.name), ["Beto", "Ana"]);
    done();
  });
});

test("printSummary", (t, done) => {
  const lines = [];
  printSummary(1, (l) => lines.push(l), (err, ok) => {
    assert.equal(ok, true);
    assert.equal(lines[0], "Ana: 2 orders, total 42.5, balance 10");
    done();
  });
});
