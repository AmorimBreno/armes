import test from "node:test";
import assert from "node:assert/strict";
import { paginate } from "../src/paginate.mjs";

const items = Array.from({ length: 25 }, (_, i) => i + 1);

test("primeira página", () => {
  const r = paginate(items, 1, 10);
  assert.deepEqual(r.items, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(r.page, 1);
});

test("total de páginas com resto", () => {
  assert.equal(paginate(items, 1, 10).totalPages, 3);
});
