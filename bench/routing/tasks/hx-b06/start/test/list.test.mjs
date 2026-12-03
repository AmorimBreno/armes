import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createStore } from "../src/store.mjs";
import { createApi } from "../src/api.mjs";

const data = JSON.parse(readFileSync(new URL("../data/items.json", import.meta.url), "utf8"));
const mk = () => createApi(createStore(data));

test("default listing and total", () => {
  const r = mk().list({});
  assert.equal(r.status, 200);
  assert.equal(r.body.items.length, 20);
  assert.equal(r.body.total, 90);
  const dates = r.body.items.map((i) => i.createdAt);
  assert.deepEqual(dates, [...dates].sort().reverse());
});

test("offset and limit", () => {
  const api = mk();
  const a = api.list({ limit: "5", offset: "5", sort: "price" });
  const b = api.list({ limit: "10", sort: "price" });
  assert.deepEqual(a.body.items.map((i) => i.id), b.body.items.slice(5).map((i) => i.id));
});

test("status and q filters", () => {
  const api = mk();
  const r = api.list({ status: "draft", q: "JARRA", limit: "100" });
  assert.ok(r.body.items.every((i) => i.status === "draft" && /jarra/i.test(i.name)));
  assert.equal(api.list({ status: "nope" }).status, 400);
  assert.equal(api.list({ foo: "1" }).body.field, "foo");
});

test("get", () => {
  const api = mk();
  assert.equal(api.get("i-001").status, 200);
  assert.equal(api.get("zz").status, 404);
});
