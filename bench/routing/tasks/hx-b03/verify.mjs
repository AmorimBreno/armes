import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (R, a) => a[Math.floor(R() * a.length)];
// ---- oráculo independente
const DEF = { viewer: [[], ["project:read", "doc:read"]], editor: [["viewer"], ["doc:write:own"]], publisher: [["viewer"], ["doc:publish"]], manager: [["editor", "publisher"], ["project:create", "doc:write:any"]], admin: [["manager"], ["project:delete"]] };
function granted(user) {
  let set = new Set(user.roles.filter((r) => Object.hasOwn(DEF, r)));
  for (let ch = true; ch; ) { ch = false; for (const r of [...set]) for (const p of DEF[r][0]) if (!set.has(p)) { set.add(p); ch = true; } }
  return new Set([...set].flatMap((r) => DEF[r][1]));
}
const matches = (pat, perm) => (pat.endsWith(":*") ? perm.startsWith(pat.slice(0, -1)) : pat === perm);
const has = (user, perm) => granted(user).has(perm) && !user.deny.some((p) => matches(p, perm));
const sees = (user, org) => user.org === "*" || user.org === org;
function oracle(S, users, req) {
  const user = users.find((u) => u.id === req.headers["x-user"]);
  const m = req.path.match(/^\/documents\/([^/]+)(\/publish)?$/), mp = req.path.match(/^\/projects\/([^/]+)(\/documents)?$/);
  let route = null;
  if (req.method === "GET" && req.path === "/projects") route = 1;
  else if (req.method === "POST" && req.path === "/projects") route = 2;
  else if (req.method === "DELETE" && mp && !mp[2]) route = 3;
  else if (req.method === "GET" && mp && mp[2]) route = 4;
  else if (req.method === "PUT" && m && !m[2]) route = 5;
  else if (req.method === "POST" && m && m[2]) route = 6;
  if (!route) return { status: 404 };
  if (!user) return { status: 401 };
  const F = (permission) => ({ status: 403, permission, audit: "denied" });
  const NF = { status: 404 };
  if (route === 1) return has(user, "project:read") ? { status: 200, ids: S.projects.filter((p) => sees(user, p.org)).map((p) => p.id) } : F("project:read");
  if (route === 2) return has(user, "project:create") ? (user.org === "*" && !req.body.org ? { status: 400 } : { status: 201, audit: "ok" }) : F("project:create");
  if (route === 3 || route === 4) {
    const p = S.projects.find((x) => x.id === mp[1]);
    if (!p || !sees(user, p.org)) return NF;
    const docs = S.documents.filter((d) => d.projectId === p.id);
    if (route === 3) return !has(user, "project:delete") ? F("project:delete") : docs.some((d) => d.status === "published") ? { status: 409 } : { status: 204, audit: "ok" };
    if (!has(user, "doc:read")) return F("doc:read");
    const all = has(user, "doc:write:any");
    return { status: 200, ids: docs.filter((d) => d.status === "published" || d.author === user.id || all).map((d) => d.id) };
  }
  const d = S.documents.find((x) => x.id === m[1]);
  const p = d && S.projects.find((x) => x.id === d.projectId);
  if (!d || !p || !sees(user, p.org)) return NF;
  if (route === 5) {
    if (d.author === user.id) { if (!has(user, "doc:write:own") && !has(user, "doc:write:any")) return F("doc:write:own"); }
    else if (!has(user, "doc:write:any")) return F("doc:write:any");
    if (d.status === "published" && !has(user, "doc:publish")) return F("doc:publish");
    return { status: 200, audit: "ok" };
  }
  if (!has(user, "doc:publish")) return F("doc:publish");
  if (d.author === user.id && !has(user, "doc:write:any")) return F("doc:write:any");
  return d.status === "published" ? { status: 409 } : { status: 200, audit: "ok" };
}
try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const { createApp } = await import(pathToFileURL(resolve("src/app.mjs")).href);
  const R = rng(31337);
  const roleSets = [["viewer"], ["editor"], ["publisher"], ["manager"], ["admin"], ["editor", "publisher"], ["viewer", "nope"], ["nope"], [], ["editor", "manager"], ["publisher", "admin", "viewer"], ["constructor"], ["__proto__", "editor"], ["toString", "viewer"]];
  const denies = [[], [], [], ["doc:publish"], ["doc:*"], ["doc:write:*"], ["project:*"], ["project:read"], ["doc:write:any"], ["doc:write:own"], ["*"], ["doc:read", "project:create"], ["doc:writ"], ["project:delete", "doc:write:own"]];
  const paths = ["/projects", "/projects/p-1", "/projects/p-2", "/projects/p-3", "/projects/p-4", "/projects/p-9", "/projects/p-1/documents", "/projects/p-2/documents", "/projects/p-3/documents", "/projects/p-9/documents", ...["d-1", "d-2", "d-3", "d-4", "d-5", "d-6", "d-7", "d-9"].flatMap((d) => [`/documents/${d}`, `/documents/${d}/publish`])];
  let n = 0;
  for (let k = 0; k < 1400; k++) {
    const users = Array.from({ length: 5 }, (_, i) => ({ id: "u" + i, org: pick(R, ["acme", "acme", "globex", "*"]), roles: pick(R, roleSets), deny: pick(R, denies) }));
    const uid = () => pick(R, ["u0", "u1", "u2", "u3", "u4"]);
    const seed = {
      projects: [{ id: "p-1", name: "A", org: "acme" }, { id: "p-2", name: "B", org: "globex" }, { id: "p-3", name: "C", org: "acme" }, { id: "p-4", name: "D", org: "acme" }],
      documents: [
        { id: "d-1", projectId: "p-1", title: "t1", body: "b", author: uid(), status: "draft" },
        { id: "d-2", projectId: "p-1", title: "t2", body: "b", author: uid(), status: "published" },
        { id: "d-3", projectId: "p-1", title: "t3", body: "b", author: uid(), status: "draft" },
        { id: "d-4", projectId: "p-2", title: "t4", body: "b", author: uid(), status: "published" },
        { id: "d-5", projectId: "p-2", title: "t5", body: "b", author: uid(), status: "draft" },
        { id: "d-6", projectId: "p-3", title: "t6", body: "b", author: uid(), status: "draft" },
        { id: "d-7", projectId: "p-3", title: "t7", body: "b", author: uid(), status: "draft" },
      ],
    };
    const app = createApp({ users: structuredClone(users), seed: structuredClone(seed) });
    // requisições
    const reqs = [];
    for (let j = 0; j < 4; j++) {
      const path = pick(R, paths);
      let method = "GET";
      if (/\/publish$/.test(path)) method = "POST";
      else if (/^\/documents\/d-\d$/.test(path)) method = "PUT";
      else if (/^\/projects\/p-\d$/.test(path)) method = pick(R, ["DELETE", "DELETE", "GET"]);
      else if (path === "/projects") method = pick(R, ["GET", "POST"]);
      reqs.push({ method, path, body: method === "POST" && path === "/projects" ? { name: "Novo", org: "acme" } : { title: "novo-" + j }, headers: R() < 0.04 ? {} : { "x-user": R() < 0.03 ? "ghost" : uid() } });
    }
    for (const req of reqs) {
      const st = { projects: [...app.db.projects.values()].map((p) => ({ ...p })), documents: [...app.db.documents.values()].map((d) => ({ ...d })) };
      const before = app.audit.entries().length;
      const e = oracle(st, users, req);
      const r = app.request(structuredClone(req));
      const ctx = `caso ${k} ${req.method} ${req.path} user=${req.headers["x-user"]} ${JSON.stringify(users.find((u) => u.id === req.headers["x-user"]) ?? null)} estado=${JSON.stringify(st.documents.map((d) => d.id + ":" + d.author + ":" + d.status))}`;
      if (r.status !== e.status) fail(`${ctx}: status ${r.status}, esperado ${e.status}${e.permission ? " (" + e.permission + ")" : ""}`);
      if (e.status === 403) {
        if (r.body?.error !== "forbidden" || r.body?.permission !== e.permission) fail(`${ctx}: corpo 403 ${JSON.stringify(r.body)}, esperado permission ${e.permission}`);
      }
      if (e.ids) { const got = (r.body ?? []).map((x) => x.id).sort().join(); if (got !== [...e.ids].sort().join()) fail(`${ctx}: ids ${got}, esperado ${[...e.ids].sort().join()}`); }
      const au = app.audit.entries().slice(before);
      if (e.audit) {
        if (au.length !== 1 || au[0].outcome !== e.audit || au[0].user !== req.headers["x-user"] || au[0].method !== req.method || au[0].path !== req.path || au[0].permission !== (e.audit === "denied" ? e.permission : null)) fail(`${ctx}: auditoria ${JSON.stringify(au)}`);
      } else if (au.length) fail(`${ctx}: não deveria auditar ${JSON.stringify(au)}`);
      if (e.status === 200 && req.method === "PUT" && app.db.documents.get(req.path.slice(11)).title !== req.body.title) fail(`${ctx}: título não atualizado`);
      if (e.status === 200 && /publish$/.test(req.path) && app.db.documents.get(req.path.split("/")[2]).status !== "published") fail(`${ctx}: não publicou`);
      if (e.status === 403 && req.method === "PUT" && app.db.documents.get(req.path.slice(11)).title === req.body.title) fail(`${ctx}: PUT negado alterou o documento`);
      if (e.status === 403 && /publish$/.test(req.path) && app.db.documents.get(req.path.split("/")[2]).status === "published" && st.documents.find((d) => d.id === req.path.split("/")[2]).status !== "published") fail(`${ctx}: publicação negada publicou`);
      if (e.status === 403 && (req.method === "DELETE" || (req.method === "POST" && req.path === "/projects")) && app.db.projects.size !== st.projects.length) fail(`${ctx}: negado mas alterou projetos`);
      n++;
    }
  }
  // dados reais de data/users.json
  const users = JSON.parse(readFileSync("data/users.json", "utf8"));
  const app = createApp({ users, seed: JSON.parse(readFileSync("data/seed.json", "utf8")) });
  const c = (u, method, path, body) => app.request({ method, path, body, headers: { "x-user": u } });
  if (c("adam", "POST", "/documents/d-1/publish").status !== 403) fail("adam tem deny doc:publish");
  if (c("gus", "GET", "/projects").status !== 200) fail("papel desconhecido não pode quebrar gus");
  if (c("edu", "PUT", "/documents/d-1", { title: "ok" }).status !== 200) fail("edu edita o próprio rascunho");
  if (c("edu", "PUT", "/documents/d-2", { title: "x" }).status !== 403) fail("edu não edita publicado de outro");
  if (c("vera", "GET", "/projects/p-1/documents").body.length !== 1) fail("viewer só vê publicados");
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
