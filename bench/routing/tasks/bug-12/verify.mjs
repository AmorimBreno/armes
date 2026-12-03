import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const fails = [];
const t = async (n, f) => { try { await f(); } catch (e) { fails.push(n + ": " + String(e.message).split("\n")[0]); } };
const P = (f) => import(pathToFileURL(process.cwd() + "/src/" + f));
const { Db } = await P("db.mjs"); const { TagCache } = await P("cache.mjs"); const { ProductService } = await P("service.mjs");
const seed = () => [
  { id: 1, name: "A", category: "books", price: 10 }, { id: 2, name: "B", category: "books", price: 20 },
  { id: 3, name: "C", category: "games", price: 30 },
];
const mk = (opts) => { const db = new Db(seed()); const cache = new TagCache(opts); return { db, cache, s: new ProductService(db, cache) }; };
const ids = (l) => l.map((p) => p.id).sort();
await t("mudança de categoria (origem e destino)", () => {
  const { s } = mk(); s.listByCategory("books"); s.listByCategory("games");
  s.update(1, { category: "games" });
  assert.deepEqual(ids(s.listByCategory("books")), [2]); assert.deepEqual(ids(s.listByCategory("games")), [1, 3]);
});
await t("preço na lista", () => {
  const { s } = mk(); s.listByCategory("books"); s.update(2, { price: 99 });
  assert.equal(s.listByCategory("books").find((p) => p.id === 2).price, 99);
});
await t("create", () => {
  const { s } = mk(); s.listByCategory("games"); const r = s.create({ name: "D", category: "games", price: 1 });
  assert.deepEqual(ids(s.listByCategory("games")), [3, r.id].sort());
});
await t("remove", () => {
  const { s } = mk(); s.listByCategory("books"); s.remove(1);
  assert.deepEqual(ids(s.listByCategory("books")), [2]);
});
await t("remove invalida getById", () => {
  const { s } = mk(); s.getById(1); s.remove(1); assert.equal(s.getById(1), undefined);
});
await t("create em categoria nova", () => {
  const { s } = mk(); assert.deepEqual(s.listByCategory("toys"), []); s.create({ name: "T", category: "toys", price: 5 });
  assert.equal(s.listByCategory("toys").length, 1);
});
await t("cache segue funcionando", () => {
  const { s, db } = mk(); s.listByCategory("books"); s.listByCategory("books"); s.getById(1); s.getById(1);
  assert.equal(db.reads, 2);
});
await t("update de produto inexistente não quebra", () => {
  const { s } = mk(); assert.equal(s.update(99, { price: 1 }), undefined);
});
await t("TTL ainda expira", () => {
  let now = 0; const { s, db } = mk({ ttl: 100, now: () => now });
  s.listByCategory("books"); now = 100; s.listByCategory("books"); assert.equal(db.reads, 2);
});
await t("duas atualizações seguidas", () => {
  const { s } = mk(); s.listByCategory("books"); s.listByCategory("games");
  s.update(1, { category: "games" }); s.listByCategory("books"); s.listByCategory("games");
  s.update(1, { category: "books" });
  assert.deepEqual(ids(s.listByCategory("books")), [1, 2]); assert.deepEqual(ids(s.listByCategory("games")), [3]);
});
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
