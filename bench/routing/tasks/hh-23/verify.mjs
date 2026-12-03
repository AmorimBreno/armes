import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
const fails = [];
const check = (n, f) => { try { f(); } catch (e) { if (fails.length < 12) fails.push(n + ": " + String(e && e.message).split("\n")[0].slice(0, 220)); } };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(424242);
const ri = (n) => Math.floor(R() * n);
const pick = (a) => a[ri(a.length)];
const load = (p) => import(pathToFileURL(process.cwd() + "/" + p).href + "?t=" + Math.random());
let I;
try { I = await load("src/index.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }
const { createAuthz, PolicyError, matchPath } = I;
const code = (c) => (e) => e instanceof PolicyError && e.code === c;

// ---- matchPath
const mp = [
  ["a/*", "a/b", true], ["a/*", "a", false], ["a/*", "a/b/c", false], ["a/**", "a", true], ["a/**", "a/b/c", true], ["a/**", "b", false],
  ["**", "x", true], ["**", "x/y/z", true], ["a/**/c", "a/c", true], ["a/**/c", "a/x/y/c", true], ["a/**/c", "a/c/d", false], ["**/c", "c", true], ["**/c", "a/b/c", true],
  ["a/**/**/c", "a/c", true], ["a/*/**", "a", false], ["a/*/**", "a/b", true], ["a*", "a", false], ["a*", "ab", false], ["a*", "a*", true], ["*/*", "a/b", true],
  ["a/**/b/**/c", "a/b/c", true], ["a/**/b/**/c", "a/x/b/y/z/c", true], ["a/**/b/**/c", "a/x/y/c", false], ["a/b", "a/b", true], ["a/b", "a/B", false],
];
for (const [p, s, e] of mp) check(`matchPath(${p}, ${s})`, () => assert.equal(matchPath(p, s), e));
check("matchPath inválido", () => { assert.throws(() => matchPath("a//b", "a/b"), code("BAD_PATH")); assert.throws(() => matchPath("a/b", "/a"), code("BAD_PATH")); assert.throws(() => matchPath("", "a"), code("BAD_PATH")); assert.throws(() => matchPath("a/", "a"), code("BAD_PATH")); });
check("matchPath não explode", () => { const t = Date.now(); const pat = Array(14).fill("**").join("/") + "/z"; const path = Array(40).fill("a").join("/"); assert.equal(matchPath(pat, path), false); assert.ok(Date.now() - t < 3000, "lento"); });

// ---- cenário manual
const S = {
  roles: {
    base: { rules: [{ effect: "allow", actions: ["doc:read"], resources: ["org/**"] }] },
    left: { extends: ["base"], rules: [{ effect: "allow", actions: ["doc:comment"], resources: ["org/*/docs/*"] }] },
    right: { extends: ["base"], rules: [{ effect: "deny", actions: ["doc:*"], resources: ["org/*/secret/**"] }] },
    top: { extends: ["left", "right"], rules: [{ effect: "allow", actions: ["*"], resources: ["org/acme/**"], when: { owner: true } }, { effect: "allow", actions: ["doc:publish"], resources: ["org/**"], when: { attr: { tier: "gold", region: "br" } } }] },
    lonely: { rules: [] },
    ghosts: { extends: ["lonely"] },
  },
  resources: {
    "org/acme": { owner: "boss", tier: "gold", region: "br" },
    "org/acme/docs/d1": { owner: "u1" },
    "org/acme/docs": { region: null },
    "org/acme/secret/s1": { owner: "u1" },
    "org/globex/docs/d9": { owner: "u1", tier: "gold" },
  },
  assignments: { u1: ["top"], u2: [{ role: "left", scope: "org/acme" }], u3: [{ role: "base", scope: "org/acme/docs" }, { role: "right", scope: "org/acme" }, "lonely"], u4: [{ role: "top", scope: "org/globex" }, { role: "base" }], u5: [] },
};
const A = createAuthz(S);
const ex = (u, a, r) => A.explain(u, a, r);
check("diamond: id único pelo definidor", () => assert.deepEqual(ex("u1", "doc:read", "org/acme/docs/d1"), { allowed: true, decision: "allow", matched: ["base#0", "top#0"] }));
check("deny vence allow, ids ordenados", () => assert.deepEqual(ex("u1", "doc:read", "org/acme/secret/s1"), { allowed: false, decision: "deny", matched: ["right#0"] }));
check("deny: apenas os deny entram em matched", () => assert.deepEqual(ex("u1", "doc:write", "org/acme/secret/s1"), { allowed: false, decision: "deny", matched: ["right#0"] }));
check("owner: dono por herança do ancestral", () => assert.deepEqual(ex("boss", "doc:read", "org/acme/x"), { allowed: false, decision: "default-deny", matched: [] }));
check("scope cobre o próprio e descendentes", () => { assert.equal(A.can("u2", "doc:comment", "org/acme/docs/d1"), true); assert.equal(A.can("u2", "doc:comment", "org/globex/docs/d1"), false); assert.equal(A.can("u2", "doc:read", "org/acme"), true); assert.equal(A.can("u2", "doc:read", "org/acmex"), false); assert.equal(A.can("u2", "doc:read", "org/acme/q"), true); });
check("scope é por segmento, não prefixo de string", () => { const a = createAuthz({ roles: { r: { rules: [{ effect: "allow", actions: ["*"], resources: ["**"] }] } }, assignments: { u: [{ role: "r", scope: "org/ac" }] } }); assert.equal(a.can("u", "x", "org/acme"), false); assert.equal(a.can("u", "x", "org/ac"), true); assert.equal(a.can("u", "x", "org/ac/x"), true); });
check("atributos: null remove herdado e attr exige existir", () => {
  assert.equal(A.can("u1", "doc:publish", "org/acme/x"), true);
  assert.equal(A.can("u1", "doc:publish", "org/acme/docs/d2"), false); // region removido em org/acme/docs
  assert.equal(A.can("u1", "doc:publish", "org/globex/docs/d9"), false); // sem region
});
check("escopo combinado com deny de outro papel", () => {
  assert.deepEqual(ex("u3", "doc:read", "org/acme/docs/q"), { allowed: true, decision: "allow", matched: ["base#0"] });
  assert.deepEqual(ex("u3", "doc:read", "org/acme/secret/z"), { allowed: false, decision: "deny", matched: ["right#0"] });
  assert.deepEqual(ex("u3", "doc:read", "org/globex/docs/d9"), { allowed: false, decision: "default-deny", matched: [] });
});
check("mesmo papel, atribuído duas vezes: id uma vez só", () => assert.deepEqual(ex("u4", "doc:read", "org/globex/docs/d9"), { allowed: true, decision: "allow", matched: ["base#0", "top#0"].filter((x) => x !== "top#0") }));
check("owner:true com escopo + owner herdado", () => assert.deepEqual(ex("u4", "doc:zap", "org/globex/docs/d9"), { allowed: false, decision: "default-deny", matched: [] }));
check("ações: ns:* exige algo depois", () => { const a = createAuthz({ roles: { r: { rules: [{ effect: "allow", actions: ["doc:*"], resources: ["a"] }] } }, assignments: { u: ["r"] } }); assert.equal(a.can("u", "doc:", "a"), false); assert.equal(a.can("u", "doc", "a"), false); assert.equal(a.can("u", "doc:x:y", "a"), true); assert.equal(a.can("u", "docs:x", "a"), false); });
check("owner:false com recurso sem dono", () => { const a = createAuthz({ roles: { r: { rules: [{ effect: "deny", actions: ["*"], resources: ["a/**"], when: { owner: false } }, { effect: "allow", actions: ["*"], resources: ["a/**"] }] } }, assignments: { u: ["r"] }, resources: { "a/mine": { owner: "u" } } }); assert.equal(a.can("u", "x", "a/mine"), true); assert.equal(a.can("u", "x", "a/other"), false); assert.equal(a.can("u", "x", "a/mine/sub"), true); });
check("attr: tipos estritos", () => { const a = createAuthz({ roles: { r: { rules: [{ effect: "allow", actions: ["*"], resources: ["**"], when: { attr: { n: 1 } } }] } }, assignments: { u: ["r"] }, resources: { x: { n: "1" }, y: { n: 1 }, "y/z": {} } }); assert.equal(a.can("u", "a", "x"), false); assert.equal(a.can("u", "a", "y"), true); assert.equal(a.can("u", "a", "y/z"), true); assert.equal(a.can("u", "a", "w"), false); });
check("attr: múltiplas chaves exigem todas", () => { const a = createAuthz({ roles: { r: { rules: [{ effect: "allow", actions: ["*"], resources: ["**"], when: { attr: { a: 1, b: 2 }, owner: false } }] } }, assignments: { u: ["r"] }, resources: { p: { a: 1 }, "p/q": { b: 2 }, "p/q/r": { owner: "u" } } }); assert.equal(a.can("u", "x", "p"), false); assert.equal(a.can("u", "x", "p/q"), true); assert.equal(a.can("u", "x", "p/q/r"), false); });
check("filter", () => assert.deepEqual(A.filter("u1", "doc:read", ["org/acme/secret/s1", "org/acme/docs/d1", "zzz", "org/acme/docs/d1"]), ["org/acme/docs/d1", "org/acme/docs/d1"]));
check("usuário desconhecido/sem atribuição", () => { assert.equal(A.can("ghost", "doc:read", "org/a"), false); assert.deepEqual(ex("u5", "doc:read", "org/a"), { allowed: false, decision: "default-deny", matched: [] }); });

// ---- erros
check("ROLE_CYCLE", () => {
  const mk = (roles) => () => createAuthz({ roles });
  assert.throws(mk({ a: { extends: ["a"] } }), code("ROLE_CYCLE"));
  assert.throws(mk({ a: { extends: ["b"] }, b: { extends: ["c"] }, c: { extends: ["a"] } }), code("ROLE_CYCLE"));
  assert.throws(mk({ ok: {}, a: { extends: ["ok", "b"] }, b: { extends: ["a"] } }), code("ROLE_CYCLE"));
  assert.doesNotThrow(mk({ a: { extends: ["b", "c"] }, b: { extends: ["d"] }, c: { extends: ["d"] }, d: {} }));
});
check("UNKNOWN_ROLE", () => {
  assert.throws(() => createAuthz({ roles: { a: { extends: ["zz"] } } }), code("UNKNOWN_ROLE"));
  assert.throws(() => createAuthz({ roles: { a: {} }, assignments: { u: ["b"] } }), code("UNKNOWN_ROLE"));
  assert.throws(() => createAuthz({ roles: { a: {} }, assignments: { u: [{ role: "b" }] } }), code("UNKNOWN_ROLE"));
});
check("BAD_ASSIGNMENT", () => { for (const bad of [[42], [{}], [{ scope: "a" }], [null]]) assert.throws(() => createAuthz({ roles: { a: {} }, assignments: { u: bad } }), code("BAD_ASSIGNMENT")); });
check("BAD_PATH em scope", () => { for (const s of ["a//b", "/a", "a/"]) assert.throws(() => createAuthz({ roles: { a: {} }, assignments: { u: [{ role: "a", scope: s }] } }), code("BAD_PATH")); });
check("BAD_RULE", () => {
  const r = (rule) => () => createAuthz({ roles: { a: { rules: [rule] } } });
  const ok = { effect: "allow", actions: ["x"], resources: ["a"] };
  assert.doesNotThrow(r(ok));
  assert.throws(r({ ...ok, effect: "maybe" }), code("BAD_RULE"));
  assert.throws(r({ ...ok, actions: [] }), code("BAD_RULE"));
  assert.throws(r({ ...ok, resources: "a" }), code("BAD_RULE"));
  assert.throws(r({ ...ok, when: { who: 1 } }), code("BAD_RULE"));
  assert.throws(r({ ...ok, when: { owner: "yes" } }), code("BAD_RULE"));
  assert.throws(r({ ...ok, when: { attr: 3 } }), code("BAD_RULE"));
  assert.throws(r(null), code("BAD_RULE"));
});
check("BAD_ACTION / BAD_PATH em can", () => {
  assert.throws(() => A.can("u1", "", "a"), code("BAD_ACTION"));
  assert.throws(() => A.can("u1", 5, "a"), code("BAD_ACTION"));
  assert.throws(() => A.can("u1", "x", "a//b"), code("BAD_PATH"));
  assert.throws(() => A.filter("u1", "x", ["a", "/b"]), code("BAD_PATH"));
});

// ---- oráculo + fuzz
const reOf = (pat) => new RegExp("^" + pat.split("/").map((s) => (s === "**" ? "(?:/[^/]+)*" : s === "*" ? "/[^/]+" : "/" + s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("") + "$");
const actOk = (p, a) => (p === "*" ? true : p.endsWith(":*") ? a.startsWith(p.slice(0, -1)) && a.length > p.length - 1 : p === a);
function oracle(cfg, userId, action, resource) {
  const closure = (name, seen = new Set()) => { const set = new Set([name]); for (const p of cfg.roles[name].extends ?? []) for (const x of closure(p)) set.add(x); return set; };
  const attrs = {};
  const parts = resource.split("/");
  for (let i = 1; i <= parts.length; i++) { const o = cfg.resources[parts.slice(0, i).join("/")]; if (o) for (const [k, v] of Object.entries(o)) { if (v === null) delete attrs[k]; else attrs[k] = v; } }
  const hit = new Map();
  for (const it of cfg.assignments[userId] ?? []) {
    const role = typeof it === "string" ? it : it.role, scope = typeof it === "string" ? undefined : it.scope;
    if (scope && !(resource === scope || resource.startsWith(scope + "/"))) continue;
    for (const d of closure(role)) (cfg.roles[d].rules ?? []).forEach((rule, i) => {
      if (!rule.actions.some((p) => actOk(p, action))) return;
      if (!rule.resources.some((p) => reOf(p).test("/" + resource))) return;
      const w = rule.when ?? {};
      if ("owner" in w && ((attrs.owner === userId) !== w.owner)) return;
      if (w.attr) for (const [k, v] of Object.entries(w.attr)) if (!(k in attrs) || attrs[k] !== v) return;
      hit.set(`${d}#${i}`, rule.effect);
    });
  }
  const ids = (e) => [...hit].filter(([, f]) => f === e).map(([id]) => id).sort();
  if (ids("deny").length) return { allowed: false, decision: "deny", matched: ids("deny") };
  if (ids("allow").length) return { allowed: true, decision: "allow", matched: ids("allow") };
  return { allowed: false, decision: "default-deny", matched: [] };
}
const SEG = ["a", "b", "c", "d"];
const rpath = (max) => Array.from({ length: 1 + ri(max) }, () => pick(SEG)).join("/");
const rpat = () => Array.from({ length: 1 + ri(4) }, () => pick(["a", "b", "c", "*", "*", "**", "**"])).join("/");
const ACTS = ["doc:read", "doc:write", "img:read", "doc:x:y", "admin"];
const APAT = ["*", "doc:*", "img:*", "doc:read", "admin", "doc:x:*"];
function genCfg() {
  const n = 2 + ri(6), names = Array.from({ length: n }, (_, i) => "r" + i), roles = {};
  names.forEach((nm, i) => {
    const ext = names.slice(0, i).filter(() => R() < 0.4);
    const rules = Array.from({ length: ri(4) }, () => {
      const w = {};
      if (R() < 0.25) w.owner = R() < 0.5;
      if (R() < 0.25) w.attr = { [pick(["k", "j"])]: pick([1, 2]) };
      return { effect: R() < 0.3 ? "deny" : "allow", actions: Array.from({ length: 1 + ri(2) }, () => pick(APAT)), resources: Array.from({ length: 1 + ri(2) }, rpat), ...(Object.keys(w).length ? { when: w } : {}) };
    });
    roles[nm] = { ...(ext.length ? { extends: ext } : {}), rules };
  });
  const resources = {};
  for (let i = 0; i < 8; i++) { const o = {}; if (R() < 0.5) o.owner = pick(["u0", "u1", null]); if (R() < 0.5) o.k = pick([1, 2, null]); if (R() < 0.3) o.j = pick([1, 2]); resources[rpath(3)] = o; }
  const assignments = {};
  for (const u of ["u0", "u1", "u2"]) assignments[u] = Array.from({ length: ri(4) }, () => (R() < 0.5 ? pick(names) : { role: pick(names), ...(R() < 0.8 ? { scope: rpath(2) } : {}) }));
  return { roles, resources, assignments };
}
let nq = 0;
for (let c = 0; c < 150 && fails.length < 3; c++) {
  const cfg = genCfg();
  let az;
  try { az = createAuthz(cfg); } catch (e) { fails.push("createAuthz fuzz: " + e.message); break; }
  for (let q = 0; q < 40; q++) {
    const u = pick(["u0", "u1", "u2", "u9"]), a = pick(ACTS), r = rpath(4);
    const exp = oracle(cfg, u, a, r);
    nq++;
    let got;
    try { got = az.explain(u, a, r); } catch (e) { got = "EXC " + e.message; }
    if (JSON.stringify(got) !== JSON.stringify(exp)) { fails.push(`fuzz cfg#${c}: explain(${u},${a},${r}) esperado ${JSON.stringify(exp)} obtido ${JSON.stringify(got)}`); break; }
    if (az.can(u, a, r) !== exp.allowed) { fails.push("fuzz can != explain"); break; }
  }
}
const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 20000 });
if (t.status !== 0) fails.push("testes visíveis falham");
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
