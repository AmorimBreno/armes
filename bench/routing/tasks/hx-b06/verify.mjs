import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (R, a) => a[Math.floor(R() * a.length)];
const norm = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const NAMES = ["Álamo", "alamo", "ÁLAMO 2", "Bateria", "bateria", "Cadeira", "Câmera", "camera", "Édredom", "Zebra", "zebra", "Ávila", "avila", "Óculos", "oculos", "Mouse", "Mouse X"];
const TAGS = ["a", "b", "c", "d", "ç"];
const mkItem = (R, id) => ({ id, name: pick(R, NAMES), status: pick(R, ["active", "archived", "draft"]), tags: TAGS.filter(() => R() < 0.35), price: R() < 0.2 ? null : pick(R, [0, 5, 5, 10, 10, 10, 25.5, 99]), rating: R() < 0.2 ? null : pick(R, [1, 2, 3, 3, 4, 5]), createdAt: `2024-0${1 + Math.floor(R() * 3)}-${String(1 + Math.floor(R() * 5)).padStart(2, "0")}T${pick(R, ["00:00:00", "12:00:00", "23:59:59"])}Z`, owner: pick(R, ["x", "y", "z"]) });
// ---- modelo independente
const keyOf = (it, f) => (f === "name" ? norm(it.name) : it[f]);
function cmpModel(a, b, sort) {
  for (const s of sort) {
    const x = keyOf(a, s.f), y = keyOf(b, s.f);
    if (x === null && y === null) continue;
    if (x === null) return 1;
    if (y === null) return -1;
    if (x !== y) return (x < y ? -1 : 1) * s.d;
  }
  return a.id === b.id ? 0 : a.id < b.id ? -1 : 1;
}
function matches(it, f) {
  if (f.status && !f.status.includes(it.status)) return false;
  if (f.tag && !f.tag.every((t) => it.tags.includes(t))) return false;
  if (f.tagAny && !f.tagAny.some((t) => it.tags.includes(t))) return false;
  if ((f.minPrice !== undefined || f.maxPrice !== undefined) && it.price === null) return false;
  if (f.minPrice !== undefined && it.price < f.minPrice) return false;
  if (f.maxPrice !== undefined && it.price > f.maxPrice) return false;
  if (f.q && !norm(it.name).includes(norm(f.q))) return false;
  const day = it.createdAt.slice(0, 10);
  if (f.createdAfter && day < f.createdAfter) return false;
  if (f.createdBefore && day >= f.createdBefore) return false;
  if (f.owner && it.owner !== f.owner) return false;
  return true;
}
function genQuery(R) {
  const fields = ["price", "rating", "createdAt", "name"].filter(() => R() < 0.5);
  const sortSpec = fields.sort(() => R() - 0.5).map((f) => ({ f, d: R() < 0.5 ? 1 : -1 }));
  const q = {}, f = {};
  if (sortSpec.length) q.sort = sortSpec.map((s) => (s.d < 0 ? "-" : "") + s.f).join(",");
  const sort = sortSpec.length ? sortSpec : [{ f: "createdAt", d: -1 }];
  if (R() < 0.4) { const v = ["active", "archived", "draft"].filter(() => R() < 0.5); if (v.length) { f.status = v; q.status = R() < 0.5 ? v.join(",") : [...v].reverse(); } }
  if (R() < 0.3) { const v = TAGS.filter(() => R() < 0.3); if (v.length) { f.tag = v; q.tag = R() < 0.5 ? v.join(",") : v; } }
  if (R() < 0.3) { const v = TAGS.filter(() => R() < 0.4); if (v.length) { f.tagAny = v; q.tagAny = v.join(","); } }
  if (R() < 0.3) { f.minPrice = pick(R, [0, 5, 10, 25.5]); q.minPrice = String(f.minPrice); }
  if (R() < 0.3) { f.maxPrice = pick(R, [5, 10, 25.5, 99]); q.maxPrice = String(f.maxPrice); }
  if (R() < 0.25) { f.q = pick(R, ["al", "ÁL", "cam", "e", "ZEB", "xx", "ou"]); q.q = f.q; }
  if (R() < 0.2) { f.createdAfter = "2024-02-0" + (1 + Math.floor(R() * 4)); q.createdAfter = f.createdAfter; }
  if (R() < 0.2) { f.createdBefore = "2024-03-0" + (1 + Math.floor(R() * 4)); q.createdBefore = f.createdBefore; }
  if (R() < 0.2) { f.owner = pick(R, ["x", "y"]); q.owner = f.owner; }
  return { q, sort, f };
}
const ids = (r) => r.body.items.map((i) => i.id);
try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const { createStore } = await import(pathToFileURL(resolve("src/store.mjs")).href);
  const { createApi } = await import(pathToFileURL(resolve("src/api.mjs")).href);
  const R = rng(5150);
  let walks = 0;
  for (let k = 0; k < 160; k++) {
    const data = Array.from({ length: 40 + Math.floor(R() * 60) }, (_, i) => mkItem(R, "i-" + String(i + 1).padStart(3, "0")));
    const store = createStore(structuredClone(data));
    const api = createApi(store);
    let model = structuredClone(data);
    const { q, sort, f } = genQuery(R);
    const ctx = `walk ${k} q=${JSON.stringify(q)}`;
    // primeira página
    let limit = 1 + Math.floor(R() * 12);
    let cursor = null, last = null, seen = new Set(), nextId = 1000, pages = 0;
    for (;;) {
      const query = { ...q, limit: String(limit), ...(cursor ? { cursor } : {}) };
      const r = api.list(structuredClone(query));
      if (r.status !== 200) fail(`${ctx}: status ${r.status} ${JSON.stringify(r.body)}`);
      const matching = model.filter((it) => matches(it, f)).sort((a, b) => cmpModel(a, b, sort));
      const rest = last ? matching.filter((it) => cmpModel(it, last, sort) > 0) : matching;
      const exp = rest.slice(0, limit);
      if (JSON.stringify(ids(r)) !== JSON.stringify(exp.map((i) => i.id))) fail(`${ctx} página ${pages}: ids ${ids(r)}, esperado ${exp.map((i) => i.id)}`);
      if (r.body.total !== matching.length) fail(`${ctx}: total ${r.body.total}, esperado ${matching.length}`);
      for (const it of r.body.items) { const m = model.find((x) => x.id === it.id); if (JSON.stringify(it) !== JSON.stringify(m)) fail(`${ctx}: item alterado na resposta ${it.id}`); }
      if ((rest.length > limit) !== (r.body.nextCursor !== null)) fail(`${ctx}: nextCursor ${r.body.nextCursor === null ? "nulo" : "presente"} com ${rest.length - limit} itens restantes`);
      pages++;
      if (exp.length) last = { ...exp[exp.length - 1] };
      if (!r.body.nextCursor) break;
      if (typeof r.body.nextCursor !== "string") fail("nextCursor deve ser string");
      cursor = r.body.nextCursor;
      // mutações entre páginas
      const mut = R();
      if (mut < 0.5) { const it = mkItem(R, "n-" + String(nextId++)); store.insert(structuredClone(it)); model.push(it); }
      if (R() < 0.4 && model.length) { const v = pick(R, model); store.remove(v.id); model = model.filter((x) => x.id !== v.id); }
      if (R() < 0.4 && model.length) { const v = pick(R, model); const patch = { price: pick(R, [null, 5, 10, 99]), name: pick(R, NAMES) }; store.update(v.id, structuredClone(patch)); Object.assign(v, patch); }
      if (R() < 0.3) limit = 1 + Math.floor(R() * 12);
      if (pages > 80) fail(`${ctx}: não termina`);
    }
    walks++;
  }
  // consultas equivalentes e cursores de outras consultas
  {
    const data = Array.from({ length: 60 }, (_, i) => mkItem(R, "i-" + String(i + 1).padStart(3, "0")));
    const api = createApi(createStore(data));
    const a = api.list({ status: "active,draft", tag: ["a", "a"], limit: "3" }).body;
    if (!a.nextCursor) fail("esperava mais páginas");
    for (const eq of [{ status: ["draft", "active", "draft"], tag: "a", limit: "50" }, { status: "draft,active", tag: "a,a", limit: "2" }]) {
      const r = api.list({ ...eq, cursor: a.nextCursor });
      if (r.status !== 200) fail("consulta equivalente deveria aceitar o cursor: " + JSON.stringify(r.body));
    }
    const d1 = api.list({ limit: "3" }).body.nextCursor, d2 = api.list({ sort: "-createdAt", limit: "3" }).body.nextCursor;
    if (api.list({ sort: "-createdAt", cursor: d1 }).status !== 200 || api.list({ cursor: d2 }).status !== 200) fail("ordenação padrão explícita deve ser equivalente");
    for (const other of [{ status: "active" }, { tag: "b" }, { sort: "price" }, { sort: "-createdAt,name" }, { q: "a" }, { owner: "x" }, { minPrice: "1" }, { createdAfter: "2024-01-01" }]) {
      const r = api.list({ ...other, cursor: a.nextCursor });
      if (r.status !== 400 || r.body.error !== "cursor_mismatch" || r.body.field !== "cursor") fail(`cursor de outra consulta ${JSON.stringify(other)}: ${JSON.stringify(r)}`);
    }
    for (const bad of ["", "!!!", "%%%", Buffer.from("{}").toString("base64url"), Buffer.from("[]").toString("base64url"), Buffer.from("null").toString("base64url"), Buffer.from("não json").toString("base64url"), "12"]) {
      const r = api.list({ cursor: bad });
      if (r.status !== 400 || r.body.field !== "cursor" || r.body.error !== "bad_request") fail(`cursor inválido ${JSON.stringify(bad)}: ${JSON.stringify(r)}`);
    }
    // erros
    const errs = [[{ limit: "0" }, "limit"], [{ limit: "101" }, "limit"], [{ limit: "x" }, "limit"], [{ offset: "-1" }, "offset"], [{ offset: "1", cursor: a.nextCursor }, "cursor"], [{ sort: "foo" }, "sort"], [{ sort: "price,price" }, "sort"], [{ sort: "price,-price" }, "sort"], [{ sort: "id" }, "sort"], [{ status: "x" }, "status"], [{ status: "active,x" }, "status"], [{ minPrice: "abc" }, "minPrice"], [{ maxPrice: "Infinity" }, "maxPrice"], [{ createdAfter: "2024-13-01" }, "createdAfter"], [{ createdBefore: "ontem" }, "createdBefore"], [{ createdAfter: "2024-02-30" }, "createdAfter"], [{ zzz: "1" }, "zzz"]];
    for (const [qq, field] of errs) { const r = api.list(qq); if (r.status !== 400 || r.body.error !== "bad_request" || r.body.field !== field) fail(`erro esperado para ${JSON.stringify(qq)}: ${JSON.stringify(r)}`); }
    // offset legado
    const sortedIds = (qq) => { const out = []; let cur; do { const r = api.list({ ...qq, limit: "100", ...(cur ? { cursor: cur } : {}) }); out.push(...ids(r)); cur = r.body.nextCursor; } while (cur); return out; };
    const full = sortedIds({ sort: "rating,-price" });
    const off = api.list({ sort: "rating,-price", offset: "13", limit: "9" });
    if (JSON.stringify(ids(off)) !== JSON.stringify(full.slice(13, 22))) fail("offset legado divergiu");
    // nulos sempre no fim, em ambas direções
    for (const s of ["price", "-price", "rating", "-rating"]) {
      const all = sortedIds({ sort: s }).map((id) => data.find((x) => x.id === id));
      const f = s.replace("-", "");
      const firstNull = all.findIndex((x) => x[f] === null);
      if (firstNull < 0 || all.slice(firstNull).some((x) => x[f] !== null)) fail(`nulos devem ficar no fim em sort=${s}`);
    }
  }
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
