import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const fail = (m) => { console.log(m); process.exit(1); };
const imp = (p) => import(pathToFileURL(resolve(p)).href);
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === "node_modules" ? [] : walk(p)) : [p]; });
try {
  // estrutura: nenhuma ocorrência de fetchUser como palavra inteira, em nenhum arquivo
  for (const f of walk(".")) {
    if (/fetchUser\b/.test(readFileSync(f, "utf8")) || /"fetch"[^}]*"User"\s*}/.test(readFileSync(f, "utf8"))) fail(`resíduo do nome antigo em ${f}`);
  }
  const u = await imp("src/users.mjs"), o = await imp("src/orders.mjs"), idx = await imp("src/index.mjs");
  if (typeof u.loadUser !== "function" || typeof idx.loadUser !== "function") fail("loadUser não exportada");
  if ("fetchUser" in u || "fetchUser" in idx) fail("fetchUser ainda exportada");
  if (typeof u.fetchUserList !== "function" || typeof idx.fetchUserList !== "function") fail("fetchUserList deve continuar existindo");
  if (typeof o.fetchOrder !== "function") fail("fetchOrder deve continuar existindo");
  assert.deepEqual(u.loadUser(1), { id: 1, name: "Ana" });
  assert.throws(() => u.loadUser(9), /^Error: user 9 not found$/);
  assert.equal(u.fetchUserList().length, 2);
  assert.deepEqual(o.ordersWithOwner(11), { id: 11, userId: 2, total: 5, owner: "Beto" });
  const { route } = await imp("src/router.mjs");
  assert.deepEqual(route("GET", "/users/2"), { status: 200, body: { id: 2, name: "Beto" } });
  assert.deepEqual(route("GET", "/users/7"), { status: 404, body: { error: "user 7 not found" } });
  assert.equal(route("GET", "/users").body.length, 2);
  assert.deepEqual(route("GET", "/orders/10").body, { id: 10, userId: 1, total: 99.9 });
  assert.equal(route("POST", "/users/1").status, 404);
  const rd = readFileSync("README.md", "utf8");
  if (!/loadUser/.test(rd) || !/fetchUserList/.test(rd)) fail("README desatualizado");
  const files = readdirSync("test").filter((f) => f.endsWith(".mjs")).map((f) => "test/" + f);
  if (!files.length) fail("sem testes");
  const t = spawnSync("node", ["--test", ...files], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes em test/ falhando");
} catch (e) { fail("falhou: " + e.message.split("\n").slice(0, 3).join(" ")); }
