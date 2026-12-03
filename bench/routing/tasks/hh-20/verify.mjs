import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const fails = [];
const fail = (m) => { console.log(m); process.exit(1); };
const T = async (name, f) => { try { await f(); } catch (e) { if (fails.length < 8) fails.push(name + ": " + String(e && e.message).split("\n")[0].slice(0, 200)); } };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const lib = (p) => import(pathToFileURL(resolve(p)).href);

const DATA = {
  tenants: {
    acme: { users: { u1: { id: "u1", name: "Ana (acme)" }, u2: { id: "u2", name: "Bia (acme)" }, u3: { id: "u3", name: "Caio (acme)" } }, plans: { u1: "enterprise", u2: "pro" } },
    globex: { users: { u1: { id: "u1", name: "Gil (globex)" }, u2: { id: "u2", name: "Gus (globex)" } }, plans: { u1: "team" } },
    initech: { users: { u1: { id: "u1", name: "Ivo (initech)" }, u3: { id: "u3", name: "Ira (initech)" } }, plans: { u3: "starter" } },
    hooli: { users: { u1: { id: "u1", name: "Hal (hooli)" } }, plans: {} },
  },
};
const OVERRIDES = {
  acme: { features: { beta: true, sso: true }, limits: { rpm: 600 }, branding: { name: "ACME!" } },
  globex: { features: { exportCsv: true }, limits: { seats: 50 } },
};
const DEFAULT_FEATURES = { beta: false, exportCsv: false, sso: false };
const EXP_FEATURES = (t) => ({ ...DEFAULT_FEATURES, ...(OVERRIDES[t]?.features || {}) });
const EXP_LIMITS = (t) => ({ rpm: 60, seats: 5, ...(OVERRIDES[t]?.limits || {}) });
const planOf = (t, u) => DATA.tenants[t].plans[u] || "free";
const get = (app, tenant, path, id) => app.handle({ method: "GET", path, headers: { "x-tenant": tenant, "x-request-id": id } });
const expectMe = (t, u) => ({ tenant: t, user: { id: u, name: DATA.tenants[t].users[u].name.slice(0) }, plan: planOf(t, u), features: EXP_FEATURES(t), limits: EXP_LIMITS(t) });
const tenants = Object.keys(DATA.tenants);
const idsOf = (t) => Object.keys(DATA.tenants[t].users);

try {
  const v = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 20000 });
  if (v.status !== 0) fail("testes visíveis falham");
  const { createApp } = await lib("src/app.mjs");
  const { createDb } = await lib("src/db.mjs");
  const mk = (seed = 1, maxDelay = 4) => { const R = rng(seed); const db = createDb({ data: DATA, delay: () => Math.floor(R() * maxDelay) }); return { db, app: createApp({ db, overrides: OVERRIDES }) }; };

  // 1) defaults não podem ser alterados por overrides: tenants com override primeiro, depois os sem
  await T("flags de outro tenant (defaults compartilhados)", async () => {
    const { app } = mk();
    for (const t of ["acme", "globex"]) { const r = await get(app, t, "/me/u1", "x"); assert.deepEqual(r.body.features, EXP_FEATURES(t), "features de " + t); }
    for (const t of ["initech", "hooli"]) {
      const r = await get(app, t, "/me/u1", "y"); assert.deepEqual(r.body.features, EXP_FEATURES(t), "features de " + t + " contaminadas por outro tenant");
      assert.deepEqual(r.body.limits, EXP_LIMITS(t));
    }
    const c = await get(app, "initech", "/config", "z");
    assert.deepEqual(c.body, { tenant: "initech", features: DEFAULT_FEATURES, limits: { rpm: 60, seats: 5 }, branding: { name: "Acme Cloud", color: "#336699" } });
    const c2 = await get(app, "acme", "/config", "z");
    assert.deepEqual(c2.body.branding, { name: "ACME!", color: "#336699" });
  });

  // 2) respostas não compartilham objetos com o cache interno
  await T("mutar a resposta não pode afetar as seguintes", async () => {
    const { app } = mk();
    const a = await get(app, "globex", "/me/u1", "1");
    a.body.features.beta = true; a.body.features.sso = true; a.body.limits.rpm = 1;
    const c = await get(app, "globex", "/config", "2"); c.body.features.beta = true; c.body.branding.name = "pwn"; c.body.limits.seats = 0;
    const b = await get(app, "globex", "/me/u1", "3");
    assert.deepEqual(b.body.features, EXP_FEATURES("globex")); assert.deepEqual(b.body.limits, EXP_LIMITS("globex"));
    const d = await get(app, "globex", "/config", "4"); assert.equal(d.body.branding.name, "Acme Cloud");
    const e = await get(app, "initech", "/me/u1", "5"); assert.deepEqual(e.body.features, DEFAULT_FEATURES);
  });

  // 3) cache de plano por tenant+usuário
  await T("plano não pode vazar entre tenants com o mesmo userId", async () => {
    const { app, db } = mk();
    const order = [["acme", "u1"], ["globex", "u1"], ["initech", "u1"], ["hooli", "u1"], ["acme", "u2"], ["globex", "u2"], ["initech", "u3"], ["acme", "u3"]];
    for (const [t, u] of order) { const r = await get(app, t, `/me/${u}`, "p"); assert.equal(r.status, 200); assert.equal(r.body.plan, planOf(t, u), `${t}/${u}`); }
    const before = db.stats.planQueries;
    for (const [t, u] of order) { const r = await get(app, t, `/me/${u}`, "p2"); assert.equal(r.body.plan, planOf(t, u), `2ª ${t}/${u}`); }
    assert.equal(db.stats.planQueries, before, "o cache de plano deve continuar valendo por tenant+usuário");
  });
  await T("plano: concorrência do mesmo tenant+usuário faz 1 consulta; tenants diferentes consultam separado", async () => {
    const { app, db } = mk(5);
    const reqs = [];
    for (let i = 0; i < 5; i++) reqs.push(get(app, "acme", "/me/u1", "a" + i), get(app, "globex", "/me/u1", "g" + i), get(app, "initech", "/me/u1", "i" + i));
    const rs = await Promise.all(reqs);
    rs.forEach((r, i) => { const t = ["acme", "globex", "initech"][i % 3]; assert.equal(r.body.plan, planOf(t, "u1")); assert.equal(r.body.user.name, DATA.tenants[t].users.u1.name); });
    assert.equal(db.stats.planQueries, 3, "esperava 1 consulta de plano por tenant, houve " + db.stats.planQueries);
    const seen = new Set(db.stats.planLog.map((x) => x.tenant)); assert.equal(seen.size, 3);
  });

  // 4) lote de usuários por tenant, sem trocar o tenant do lote
  await T("lote de usuários: um por tenant, com o tenant certo", async () => {
    const { app, db } = mk(9);
    const reqs = [], meta = [];
    for (const t of tenants) for (const u of idsOf(t)) { reqs.push(get(app, t, `/me/${u}`, `${t}-${u}`)); meta.push([t, u]); }
    for (const t of tenants) { reqs.push(get(app, t, "/me/u1", `dup-${t}`)); meta.push([t, "u1"]); }
    const rs = await Promise.all(reqs);
    rs.forEach((r, i) => { const [t, u] = meta[i]; assert.equal(r.status, 200, `${t}/${u}`); assert.deepEqual(r.body, expectMe(t, u), `${t}/${u}`); });
    assert.equal(db.stats.userQueries, tenants.length, `esperava ${tenants.length} consultas em lote (uma por tenant), houve ${db.stats.userQueries}`);
    for (const q of db.stats.userLog) { assert.deepEqual([...q.ids].sort(), idsOf(q.tenant).sort(), "lote de " + q.tenant + " com ids " + q.ids); assert.equal(new Set(q.ids).size, q.ids.length); }
    assert.equal(new Set(db.stats.userLog.map((q) => q.tenant)).size, tenants.length);
  });
  await T("lote: usuário inexistente num tenant e existente em outro", async () => {
    const { app } = mk(3);
    const [a, b, c] = await Promise.all([get(app, "hooli", "/me/u2", "1"), get(app, "globex", "/me/u2", "2"), get(app, "acme", "/me/u9", "3")]);
    assert.deepEqual([a.status, b.status, c.status], [404, 200, 404]); assert.equal(b.body.user.name, "Gus (globex)");
  });

  // 5) tráfego aleatório concorrente: respostas e auditoria
  await T("tráfego concorrente: respostas e auditoria por tenant", async () => {
    const { app, db } = mk(2024, 6);
    const R = rng(99); const want = new Map(); const jobs = [];
    const fire = async (n) => {
      const batch = [];
      for (let i = 0; i < n; i++) {
        const t = tenants[Math.floor(R() * tenants.length)], us = idsOf(t), u = us[Math.floor(R() * us.length)];
        const id = `rq${want.size}`; want.set(id, [t, u]);
        const kind = R();
        if (kind < 0.8) batch.push(get(app, t, `/me/${u}`, id).then((r) => assert.deepEqual(r.body, expectMe(t, u), id)));
        else batch.push(get(app, t, "/config", id).then((r) => { assert.equal(r.body.tenant, t); assert.deepEqual(r.body.features, EXP_FEATURES(t)); }));
      }
      await Promise.all(batch);
    };
    for (let round = 0; round < 6; round++) { await fire(25); await new Promise((r) => setTimeout(r, Math.floor(R() * 3))); }
    const entries = app.audit.entries();
    assert.equal(entries.length, want.size, "uma entrada de auditoria por requisição");
    for (const e of entries) { const [t] = want.get(e.requestId); assert.equal(e.tenant, t, `auditoria de ${e.requestId} atribuída a ${e.tenant} em vez de ${t}`); }
    assert.ok(db.stats.userQueries <= 6 * tenants.length, "lotes demais: " + db.stats.userQueries);
  });
  await T("auditoria: ação registrada com o id da requisição certo", async () => {
    const { app } = mk(4, 5);
    const rs = await Promise.all([get(app, "acme", "/me/u1", "A"), get(app, "globex", "/me/u2", "B"), get(app, "initech", "/config", "C")]);
    const e = Object.fromEntries(app.audit.entries().map((x) => [x.requestId, x]));
    assert.deepEqual([e.A.tenant, e.A.action], ["acme", "me:u1"]); assert.deepEqual([e.B.tenant, e.B.action], ["globex", "me:u2"]); assert.deepEqual([e.C.tenant, e.C.action], ["initech", "config"]);
  });

  // 6) falhas não ficam em cache
  await T("falha no plano não é cacheada", async () => {
    const R = rng(1); let fail1 = true;
    const base = createDb({ data: DATA, delay: () => 1 });
    const db = { ...base, getPlan: async (t, u) => { if (fail1) { fail1 = false; throw new Error("db down"); } return base.getPlan(t, u); } };
    const app = createApp({ db, overrides: OVERRIDES });
    let first; try { first = await get(app, "acme", "/me/u1", "f"); } catch (e) { first = { thrown: e.message }; }
    const second = await get(app, "acme", "/me/u1", "g");
    assert.equal(second.status, 200); assert.equal(second.body.plan, "enterprise");
  });
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
if (fails.length) fail(fails.join(" | "));
