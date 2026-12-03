import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createInventory } from "../src/inventory.mjs";

const rooms = [{ id: "101", rate: 100, weekendRate: 150 }, { id: "102", rate: 80, weekendRate: 80 }];
const maintenance = JSON.parse(readFileSync(new URL("../data/maintenance.json", import.meta.url), "utf8"));

test("book and price (2024-04-04 is a Thursday)", () => {
  const inv = createInventory({ rooms, maintenance });
  const r = inv.book({ room: "101", from: "2024-04-04", to: "2024-04-07", guest: "a" });
  assert.deepEqual({ ok: r.ok, nights: r.nights, total: r.total }, { ok: true, nights: 3, total: 100 + 150 + 150 });
  assert.deepEqual(inv.invoice(r.id), { nights: 3, total: 400 });
});

test("overlap and invalid", () => {
  const inv = createInventory({ rooms, maintenance });
  inv.book({ room: "102", from: "2024-05-01", to: "2024-05-05", guest: "a" });
  assert.equal(inv.book({ room: "102", from: "2024-05-03", to: "2024-05-08", guest: "b" }).reason, "overlap");
  assert.equal(inv.book({ room: "102", from: "2024-05-05", to: "2024-05-05", guest: "b" }).reason, "invalid");
  assert.equal(inv.book({ room: "999", from: "2024-05-05", to: "2024-05-06", guest: "b" }).reason, "invalid");
});

test("maintenance blocks", () => {
  const inv = createInventory({ rooms, maintenance });
  assert.equal(inv.book({ room: "101", from: "2024-04-11", to: "2024-04-13", guest: "a" }).reason, "maintenance");
  assert.equal(inv.book({ room: "101", from: "2024-04-14", to: "2024-04-15", guest: "a" }).ok, true);
});

test("occupancy in the middle of a month and cancel", () => {
  const inv = createInventory({ rooms, maintenance: [] });
  const a = inv.book({ room: "102", from: "2024-06-02", to: "2024-06-04", guest: "a" });
  inv.book({ room: "102", from: "2024-06-10", to: "2024-06-20", guest: "a" });
  const o = inv.occupancy("102", "2024-06");
  assert.equal(o.available, 30);
  inv.cancel(a.id);
  assert.equal(inv.book({ room: "102", from: "2024-06-02", to: "2024-06-04", guest: "c" }).ok, true);
});
