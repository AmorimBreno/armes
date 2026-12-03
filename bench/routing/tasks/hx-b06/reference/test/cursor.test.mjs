import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createStore } from "../src/store.mjs";
import { createApi } from "../src/api.mjs";

const data = JSON.parse(readFileSync(new URL("../data/items.json", import.meta.url), "utf8"));

test("cursor walks every item once", () => {
  const api = createApi(createStore(data));
  const seen = [];
  let cursor;
  do {
    const r = api.list({ sort: "-price,name", limit: "7", ...(cursor ? { cursor } : {}) });
    assert.equal(r.status, 200);
    seen.push(...r.body.items.map((i) => i.id));
    cursor = r.body.nextCursor;
  } while (cursor);
  assert.equal(new Set(seen).size, data.length);
});

test("cursor mismatch", () => {
  const api = createApi(createStore(data));
  const { nextCursor } = api.list({ limit: "5" }).body;
  assert.equal(api.list({ limit: "5", status: "draft", cursor: nextCursor }).body.error, "cursor_mismatch");
  assert.equal(api.list({ cursor: "xx" }).body.field, "cursor");
});
