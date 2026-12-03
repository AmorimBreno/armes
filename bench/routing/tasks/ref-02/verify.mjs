import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const fail = (m) => { console.log(m); process.exit(1); };
const imp = (p) => import(pathToFileURL(resolve(p)).href);
const timeout = (p, ms = 3000) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error("timeout (callback pendurado?)")), ms))]);
try {
  for (const f of ["db", "repo", "cli"]) {
    const src = readFileSync(`src/${f}.mjs`, "utf8");
    if (/\b(cb|callback|done|next)\b/.test(src.replace(/\/\/.*$/gm, ""))) fail(`src/${f}.mjs ainda tem callback`);
  }
  const db = await imp("src/db.mjs"), repo = await imp("src/repo.mjs"), cli = await imp("src/cli.mjs");
  const isP = (x) => x && typeof x.then === "function";
  db.setLatency(150);
  const reset = () => { for (const k of Object.keys(db.calls)) db.calls[k] = 0; };

  let p = db.getUser(1); assert.ok(isP(p), "getUser deve devolver Promise");
  assert.deepEqual(await p, { id: 1, name: "Ana" });
  p = db.getOrders(1); assert.ok(isP(p)); assert.equal((await p).length, 2);
  p = db.getBalance(3); assert.ok(isP(p)); assert.equal(await p, 250);
  await assert.rejects(db.getUser(42), (e) => e instanceof Error && e.message === "user not found: 42");

  // paralelismo: user (150) + [orders, balance] em paralelo (150) ~ 300ms; sequencial seria ~450
  reset();
  let t0 = Date.now();
  const s = await timeout(repo.summarize(1));
  const dt = Date.now() - t0;
  assert.deepEqual(s, { name: "Ana", orderCount: 2, total: 42.5, balance: 10 });
  assert.ok(dt < 400, `summarize ficou sequencial (${dt}ms)`);
  // usuário inexistente: dependentes não começam
  reset();
  await assert.rejects(timeout(repo.summarize(99)), /user not found: 99/);
  assert.equal(db.calls.getOrders, 0, "getOrders não deveria ter sido chamado");
  assert.equal(db.calls.getBalance, 0, "getBalance não deveria ter sido chamado");
  // erro em orders propaga com a mesma mensagem
  await assert.rejects(timeout(repo.summarize(3)), (e) => e instanceof Error && e.message === "orders service unavailable");
  // summarizeMany: paralelo, ordem de entrada, vazio, erro
  reset();
  t0 = Date.now();
  const many = await timeout(repo.summarizeMany([2, 1, 2]));
  assert.deepEqual(many.map((x) => x.name), ["Beto", "Ana", "Beto"]);
  assert.ok(Date.now() - t0 < 400, "summarizeMany ficou sequencial");
  assert.deepEqual(await timeout(repo.summarizeMany([])), []);
  await assert.rejects(timeout(repo.summarizeMany([1, 99, 2])), /user not found: 99/);
  // cli
  const lines = [];
  assert.equal(await timeout(cli.printSummary(2, (l) => lines.push(l))), true);
  assert.equal(await timeout(cli.printSummary(99, (l) => lines.push(l))), false);
  assert.equal(await timeout(cli.printSummary(3, (l) => lines.push(l))), false);
  assert.deepEqual(lines, ["Beto: 0 orders, total 0, balance 0", "error: user not found: 99", "error: orders service unavailable"]);
  const t = spawnSync("node", ["--test", ...readdirSync("test").filter((f) => f.endsWith(".mjs")).map((f) => "test/" + f)], { encoding: "utf8", timeout: 20000 });
  if (t.status !== 0) fail("tests in test/ failing");
} catch (e) { fail("check failed: " + e.message.split("\n").slice(0, 4).join(" ")); }
