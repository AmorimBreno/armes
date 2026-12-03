import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const fail = (m) => { console.log(m); process.exit(1); };
const imp = (p) => import(pathToFileURL(resolve(p)).href);
try {
  const { createRepo } = await imp("src/repo.mjs");
  const { handleListUsers: h } = await imp("src/handler.mjs");
  const { fetchAllUsers } = await imp("src/client.mjs");
  // createdAt com empates de propósito
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: "u" + (i + 1), createdAt: 1000 + Math.floor(i / 3) }));
  const ids = (r) => r.body.users.map((u) => u.id);

  let repo = createRepo(mk(10));
  let r = h(repo, { limit: 4 });
  assert.equal(r.status, 200); assert.deepEqual(ids(r), [1, 2, 3, 4]); assert.equal(typeof r.body.nextCursor, "string");
  r = h(repo, { limit: 4, cursor: r.body.nextCursor }); assert.deepEqual(ids(r), [5, 6, 7, 8]);
  r = h(repo, { limit: 4, cursor: r.body.nextCursor }); assert.deepEqual(ids(r), [9, 10]); assert.equal(r.body.nextCursor, null);
  assert.equal(h(repo, {}).body.users.length, 10);
  // padrão 20, máximo 100
  repo = createRepo(mk(150));
  assert.equal(h(repo, {}).body.users.length, 20);
  assert.equal(h(repo, { limit: 100 }).body.users.length, 100);
  assert.equal(h(repo, { limit: 100 }).body.nextCursor !== null, true);
  // múltiplo exato do limite
  repo = createRepo(mk(8));
  r = h(repo, { limit: 4 }); r = h(repo, { limit: 4, cursor: r.body.nextCursor });
  assert.deepEqual(ids(r), [5, 6, 7, 8]); assert.equal(r.body.nextCursor, null, "sem página vazia");
  assert.equal(h(createRepo([]), { limit: 5 }).body.nextCursor, null);
  assert.deepEqual(h(createRepo([]), { limit: 5 }).body.users, []);
  // erros
  for (const q of [{ limit: 0 }, { limit: 101 }, { limit: 1.5 }, { limit: "abc" }, { limit: -3 }, { limit: NaN }, { cursor: "%%%" }, { cursor: "bm90LWpzb24" }, { cursor: "" }]) {
    const e = h(repo, q); assert.equal(e.status, 400, JSON.stringify(q)); assert.equal(typeof e.body.error, "string"); assert.ok(e.body.error.length > 0);
  }
  // limit como string numérica (vem de query string)
  assert.equal(h(repo, { limit: "3" }).body.users.length, 3);
  // estabilidade com remoções e inserções entre páginas
  repo = createRepo(mk(12));
  r = h(repo, { limit: 5 }); const seen = ids(r);
  repo.remove(5);            // o último da página já vista (a posição do cursor some)
  repo.remove(2);
  repo.insert({ id: 100, name: "novo-antigo", createdAt: 500 }); // entra antes do cursor: não deve aparecer
  repo.insert({ id: 101, name: "novo", createdAt: 5000 });       // entra no fim: deve aparecer
  repo.insert({ id: 102, name: "empate", createdAt: 1001 });     // mesmo createdAt do cursor, id maior
  let cur = r.body.nextCursor;
  while (cur) { r = h(repo, { limit: 5, cursor: cur }); seen.push(...ids(r)); cur = r.body.nextCursor; }
  assert.equal(new Set(seen).size, seen.length, "sem repetidos: " + seen);
  assert.deepEqual(seen, [1, 2, 3, 4, 5, 6, 102, 7, 8, 9, 10, 11, 12, 101]);
  // client
  repo = createRepo(mk(23));
  const all = fetchAllUsers((q) => h(repo, q), { pageSize: 5 });
  assert.deepEqual(all.map((u) => u.id), Array.from({ length: 23 }, (_, i) => i + 1));
  assert.equal(fetchAllUsers((q) => h(repo, q)).length, 23);
  assert.equal(fetchAllUsers((q) => h(repo, q), { pageSize: 100 }).length, 23);
  assert.throws(() => fetchAllUsers((q) => h(repo, q), { pageSize: 0 }));
  const t = spawnSync("node", ["--test", ...readdirSync("test").filter((f) => f.endsWith(".mjs")).map((f) => "test/" + f)], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes em test/ falhando");
} catch (e) { fail("falhou: " + e.message.split("\n").slice(0, 5).join(" ")); }
