import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const fails = [];
const check = async (n, f) => { try { await f(); } catch (e) { if (fails.length < 10) fails.push(n + ": " + String(e && e.message).split("\n")[0].slice(0, 220)); } };
const load = (p) => import(pathToFileURL(resolve(p)).href + "?t=" + Math.random());
const tick = () => new Promise((r) => setImmediate(r));
const settle = async (n = 5) => { for (let i = 0; i < n; i++) await tick(); };
const deferred = () => { let resolve_, reject_; const promise = new Promise((a, b) => { resolve_ = a; reject_ = b; }); return { promise, resolve: resolve_, reject: reject_ }; };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 15000 });
if (t.status !== 0) { console.log("testes visíveis falham"); process.exit(1); }

let C, S;
try { C = await load("src/cache.mjs"); S = await load("src/service.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }

// ---------- cache
await check("invalidate durante carregamento: novo get não junta o carregamento antigo", async () => {
  const cache = C.createCache();
  const d1 = deferred(), d2 = deferred();
  let calls = 0;
  const a = cache.get("k", () => { calls++; return d1.promise; });
  cache.invalidate("k");
  const b = cache.get("k", () => { calls++; return d2.promise; });
  assert.equal(calls, 2, "o get após invalidate deveria iniciar um carregamento novo");
  d2.resolve("novo"); d1.resolve("velho");
  assert.equal(await a, "velho");
  assert.equal(await b, "novo");
  assert.equal(await cache.get("k", async () => "terceiro"), "novo", "valor antigo sobrescreveu o novo");
});
await check("carregamento antigo termina antes do novo", async () => {
  const cache = C.createCache();
  const d1 = deferred(), d2 = deferred();
  const a = cache.get("k", () => d1.promise);
  cache.invalidate("k");
  const b = cache.get("k", () => d2.promise);
  d1.resolve("velho");
  assert.equal(await a, "velho");
  await settle();
  // terceiro get deve juntar o carregamento novo (ainda em andamento), não iniciar outro
  let third = 0;
  const c = cache.get("k", async () => { third++; return "x"; });
  assert.equal(third, 0, "finally do carregamento antigo removeu o carregamento novo do mapa");
  d2.resolve("novo");
  assert.equal(await b, "novo");
  assert.equal(await c, "novo");
  assert.equal(await cache.get("k", async () => "z"), "novo");
});
await check("invalidate sem novo get: resultado antigo não é guardado", async () => {
  const cache = C.createCache();
  const d = deferred();
  const a = cache.get("k", () => d.promise);
  cache.invalidate("k");
  d.resolve("velho");
  assert.equal(await a, "velho");
  assert.equal(await cache.get("k", async () => "fresco"), "fresco");
  assert.equal(cache.size(), 1);
});
await check("clear e invalidatePrefix valem para carregamentos em andamento", async () => {
  for (const how of ["clear", "prefix", "prefix-other"]) {
    const cache = C.createCache();
    const d = deferred();
    const a = cache.get("p:1", () => d.promise);
    if (how === "clear") cache.clear(); else if (how === "prefix") cache.invalidatePrefix("p:"); else cache.invalidatePrefix("q:");
    d.resolve("v");
    await a;
    const got = await cache.get("p:1", async () => "fresco");
    assert.equal(got, how === "prefix-other" ? "v" : "fresco", `caso ${how}`);
  }
});
await check("invalidar outra chave não afeta carregamento em andamento", async () => {
  const cache = C.createCache();
  const d = deferred();
  let calls = 0;
  const a = cache.get("a", () => { calls++; return d.promise; });
  cache.invalidate("b");
  const b = cache.get("a", () => { calls++; return "x"; });
  d.resolve(1);
  assert.equal(await a, 1); assert.equal(await b, 1); assert.equal(calls, 1);
});
await check("quem já esperava o carregamento recebe o resultado dele", async () => {
  const cache = C.createCache();
  const d = deferred();
  const a = cache.get("k", () => d.promise);
  const b = cache.get("k", () => { throw new Error("não deveria chamar"); });
  cache.invalidate("k");
  d.resolve("velho");
  assert.equal(await a, "velho"); assert.equal(await b, "velho");
});
await check("loader que lança de forma síncrona não prende a chave", async () => {
  const cache = C.createCache();
  await assert.rejects(Promise.resolve().then(() => cache.get("k", () => { throw new Error("sync boom"); })), /sync boom/);
  assert.equal(await cache.get("k", async () => "ok"), "ok");
  const cache2 = C.createCache();
  let r;
  try { r = cache2.get("k", () => { throw new Error("sync boom"); }); } catch (e) { r = Promise.reject(e); }
  await assert.rejects(r, /sync boom/);
  assert.equal(await cache2.get("k", () => "sync ok"), "sync ok");
  assert.equal(cache2.size(), 1);
});
await check("rejeição assíncrona: quem juntou recebe o erro; depois recarrega", async () => {
  const cache = C.createCache();
  const d = deferred();
  const a = cache.get("k", () => d.promise);
  const b = cache.get("k", async () => "x");
  d.reject(new Error("falhou"));
  await assert.rejects(a, /falhou/); await assert.rejects(b, /falhou/);
  assert.equal(await cache.get("k", async () => "ok"), "ok");
});
await check("rejeição de carregamento invalidado não derruba o novo", async () => {
  const cache = C.createCache();
  const d1 = deferred(), d2 = deferred();
  const a = cache.get("k", () => d1.promise);
  cache.invalidate("k");
  const b = cache.get("k", () => d2.promise);
  d1.reject(new Error("velho falhou"));
  await assert.rejects(a, /velho falhou/);
  await settle();
  let calls = 0;
  const c = cache.get("k", () => { calls++; return "x"; });
  assert.equal(calls, 0);
  d2.resolve("novo");
  assert.equal(await b, "novo"); assert.equal(await c, "novo");
});
await check("TTL conta do momento em que o valor é guardado; LRU; valor undefined", async () => {
  let now = 1000;
  const cache = C.createCache({ ttlMs: 100, maxEntries: 2, now: () => now });
  const d = deferred();
  const a = cache.get("k", () => d.promise);
  now += 500;
  d.resolve("v");
  await a;
  now += 99;
  assert.equal(await cache.get("k", async () => "outro"), "v");
  now += 1;
  assert.equal(await cache.get("k", async () => "outro"), "outro");
  let u = 0;
  await cache.get("u", () => { u++; return undefined; });
  await cache.get("u", () => { u++; return undefined; });
  assert.equal(u, 1);
  await cache.get("x", async () => 1);
  assert.equal(cache.size(), 2);
});

// ---------- db controlável
function makeDb(seed, mode, R) {
  const users = new Map(Object.entries(seed).map(([k, v]) => [k, { ...v }]));
  const pending = [];
  const stat = { gets: 0, puts: 0 };
  const st = { auto: mode === "auto" };
  const op = (fn) => { if (st.auto) return Promise.resolve().then(fn); return new Promise((res, rej) => pending.push(() => { try { res(fn()); } catch (e) { rej(e); } })); };
  return {
    users, pending, stat, goAuto() { st.auto = true; while (pending.length) pending.shift()(); },
    get(id) { stat.gets++; const snap = users.get(id); const copy = snap ? { ...snap } : undefined; return op(() => copy); }, // lê um instantâneo do momento da chamada
    put(id, u) { stat.puts++; return op(() => { users.set(id, { ...u }); }); },
    getSettings(id) { const s = { theme: "x", id, v: users.get(id)?.version }; return op(() => s); },
    failNextPut: false,
  };
}
const mk = (name = "Ana") => ({ id: "1", name, email: "a@x", version: 1 });

await check("leitura em andamento durante a gravação não deixa valor antigo no cache", async () => {
  const db = makeDb({ 1: mk() }, "manual");
  const svc = S.createUserService({ db });
  const upd = svc.updateUser("1", { name: "Nova" });
  await settle(); db.pending.shift()(); await settle();            // db.get do update
  assert.equal(db.pending.length, 1, "esperava a gravação pendente");
  const read = svc.getUser("1");                                    // lê instantâneo antigo
  await settle();
  db.pending.shift()(); await settle();                             // aplica a gravação (a leitura segue pendente)
  assert.equal(db.pending.length, 1);
  db.pending.shift()();                                              // leitura antiga termina
  const r = await read; await upd;
  assert.equal(r.name, "Ana");
  await settle(); db.goAuto();
  assert.equal((await svc.getUser("1")).name, "Nova", "cache ficou com valor antigo depois do update");
});
await check("leitura iniciada antes do update e terminada depois dele", async () => {
  const db = makeDb({ 1: mk() }, "manual");
  const svc = S.createUserService({ db });
  const read = svc.getUser("1"); await settle();
  const upd = svc.updateUser("1", { name: "Nova" });
  for (let i = 0; i < 6; i++) { await settle(); if (db.pending.length > 1) { /* libera tudo menos a leitura (índice 0) */ db.pending.splice(1, 1)[0](); } else if (i > 1 && db.pending.length === 1 && db.stat.puts) break; }
  await settle();
  // libera o que sobrou na ordem: primeiro update, depois leitura
  let guard = 0;
  while (db.pending.length && guard++ < 20) { db.pending.pop()(); await settle(); }
  await read; await upd; await settle(); db.goAuto();
  assert.equal((await svc.getUser("1")).name, "Nova");
});
await check("getProfile durante atualização", async () => {
  const db = makeDb({ 1: mk() }, "manual");
  const svc = S.createUserService({ db });
  const p = svc.getProfile("1");
  await settle(); db.pending.shift()(); await settle();            // getUser interno
  const upd = svc.updateUser("1", { email: "novo@x" });
  let guard = 0;
  // deixa o perfil pendente nas configurações; avança o update por completo
  while (guard++ < 30) {
    await settle();
    if (!db.pending.length) break;
    const idx = db.pending.length > 1 ? 1 : 0;
    db.pending.splice(idx, 1)[0]();
  }
  await Promise.allSettled([p, upd]);
  await settle(); db.goAuto();
  const prof = await svc.getProfile("1");
  assert.equal(prof.email, "novo@x", "perfil antigo ficou em cache");
});
await check("atualizações concorrentes do mesmo usuário não perdem alteração", async () => {
  const db = makeDb({ 1: mk() }, "auto");
  const svc = S.createUserService({ db });
  const [a, b, c] = await Promise.all([svc.updateUser("1", { name: "N" }), svc.updateUser("1", { email: "e@x" }), svc.updateUser("1", { phone: "9" })]);
  const u = db.users.get("1");
  assert.deepEqual([u.name, u.email, u.phone, u.version], ["N", "e@x", "9", 4]);
  assert.deepEqual([a.version, b.version, c.version], [2, 3, 4]);
  assert.equal((await svc.getUser("1")).version, 4);
});
await check("atualização que falha não bloqueia as seguintes; usuários distintos independentes", async () => {
  const db = makeDb({ 1: mk(), 2: { id: "2", name: "B", email: "b@x", version: 1 } }, "auto");
  const svc = S.createUserService({ db });
  const origPut = db.put.bind(db);
  let n = 0;
  db.put = (id, u) => (++n === 1 ? Promise.reject(new Error("db down")) : origPut(id, u));
  const r1 = svc.updateUser("1", { name: "falha" });
  const r2 = svc.updateUser("1", { name: "ok" });
  const r3 = svc.updateUser("9", { name: "x" });
  const r4 = svc.updateUser("2", { name: "B2" });
  await assert.rejects(r1, /db down/); await assert.rejects(r3, /not_found/);
  assert.equal((await r2).name, "ok"); assert.equal((await r4).version, 2);
  assert.equal(db.users.get("1").version, 2);
  assert.equal((await svc.getUser("1")).name, "ok");
});
await check("evento user.updated emitido após gravar", async () => {
  const db = makeDb({ 1: mk() }, "auto");
  const svc = S.createUserService({ db });
  const seen = [];
  svc.bus.on("user.updated", (p) => seen.push([p.id, p.user.version, db.users.get("1").version]));
  await svc.updateUser("1", { name: "z" }); await svc.updateUser("1", { name: "y" });
  assert.deepEqual(seen, [["1", 2, 2], ["1", 3, 3]]);
});

// ---------- fuzz de intercalações: coerência final com o banco
await check("fuzz: cache coerente com o banco após quiescência", async () => {
  const R = rng(777);
  for (let run = 0; run < 150; run++) {
    const db = makeDb({ 1: mk(), 2: { id: "2", name: "B", email: "b@x", version: 1 } }, "manual", R);
    let now = 0;
    const svc = S.createUserService({ db, ttlMs: 1e9, now: () => now });
    const ops = [];
    const nOps = 6 + Math.floor(R() * 8);
    const updates = { 1: 0, 2: 0 };
    let issued = 0;
    const reads = [];
    while (issued < nOps || db.pending.length || ops.some((o) => !o.done)) {
      if (issued < nOps && (R() < 0.4 || (!db.pending.length))) {
        const id = String(1 + Math.floor(R() * 2)), kind = R();
        if (kind < 0.35) { updates[id]++; const o = { done: false }; o.p = svc.updateUser(id, { name: "n" + issued }).finally(() => { o.done = true; }); ops.push(o); }
        else if (kind < 0.7) { const o = { done: false }; o.p = svc.getUser(id).finally(() => { o.done = true; }); ops.push(o); reads.push(o); }
        else { const o = { done: false }; o.p = svc.getProfile(id).finally(() => { o.done = true; }); ops.push(o); reads.push(o); }
        issued++;
      }
      await settle(2);
      if (db.pending.length && R() < 0.8) { const i = Math.floor(R() * db.pending.length); db.pending.splice(i, 1)[0](); }
      else if (!db.pending.length && issued >= nOps) await settle(3);
    }
    await Promise.all(ops.map((o) => o.p));
    await settle(); db.goAuto();
    for (const id of ["1", "2"]) {
      const u = await svc.getUser(id);
      assert.deepEqual(u, db.users.get(id), `run ${run}: getUser(${id}) incoerente`);
      assert.equal(db.users.get(id).version, 1 + updates[id], `run ${run}: versão do usuário ${id}`);
      const p = await svc.getProfile(id);
      assert.equal(p.version, db.users.get(id).version, `run ${run}: perfil ${id} incoerente`);
      assert.equal(p.name, db.users.get(id).name, `run ${run}: perfil ${id} nome`);
    }
  }
});

if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
