import test from "node:test";
import assert from "node:assert/strict";
import { Db } from "../src/db.mjs";
import { TagCache } from "../src/cache.mjs";
import { ProductService } from "../src/service.mjs";

const seed = () => [
  { id: 1, name: "Dom Casmurro", category: "books", price: 30 },
  { id: 2, name: "Zelda", category: "games", price: 250 },
];

test("cache evita segunda leitura", () => {
  const db = new Db(seed());
  const s = new ProductService(db, new TagCache());
  s.listByCategory("books");
  s.listByCategory("books");
  assert.equal(db.reads, 1);
});

test("getById reflete update", () => {
  const s = new ProductService(new Db(seed()), new TagCache());
  s.getById(1);
  s.update(1, { price: 35 });
  assert.equal(s.getById(1).price, 35);
});

test("lista reflete mudança de categoria", () => {
  const s = new ProductService(new Db(seed()), new TagCache());
  s.listByCategory("books");
  s.listByCategory("games");
  s.update(1, { category: "games" });
  assert.deepEqual(s.listByCategory("books").map((p) => p.id), []);
  assert.deepEqual(s.listByCategory("games").map((p) => p.id).sort(), [1, 2]);
});
