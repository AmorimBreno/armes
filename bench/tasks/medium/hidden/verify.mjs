import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { mkdtempSync, rmSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { runCases, assert } from "../../../lib/mini.mjs";

export default async function verify(dir) {
  dir = resolve(dir);
  let mod = {};
  try { mod = await import(pathToFileURL(join(dir, "server.mjs")).href + "?t=" + Date.now()); } catch (e) { mod = { _err: e }; }
  const tmp = mkdtempSync(join(tmpdir(), "tb-"));
  const open = [];
  let n = 0;
  async function start(opts = {}) {
    if (typeof mod.createServer !== "function") throw new Error("createServer ausente");
    const server = mod.createServer(opts);
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    open.push(server);
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (path, { method = "GET", body, token = "secret-a", raw, headers = {} } = {}) => {
      const r = await fetch(base + path, { method, headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined || raw ? { "content-type": "application/json" } : {}), ...headers }, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) });
      const text = await r.text(); let json; try { json = JSON.parse(text); } catch {}
      return { status: r.status, json, text, headers: r.headers };
    };
    const mk = async (body, token) => (await call("/tasks", { method: "POST", body, token })).json;
    return { server, call, mk, close: () => new Promise((r) => server.close(r) || r()) };
  }
  const file = () => join(tmp, `d${++n}.json`);
  const eq = assert.deepEqual, ok = assert.ok;
  const C = [], t = (f, nm, fn) => C.push([f, nm, fn]);
  const errCode = (r, status, code) => { eq(r.status, status); eq(r.json?.error?.code, code); ok(typeof r.json.error.message === "string"); };

  // auth
  t("auth", "sem token", async () => { const s = await start(); errCode(await s.call("/tasks", { token: null }), 401, "unauthorized"); });
  t("auth", "token invalido", async () => { const s = await start(); errCode(await s.call("/tasks", { token: "xx" }), 401, "unauthorized"); });
  t("auth", "rota desconhecida sem token = 401", async () => { const s = await start(); eq((await s.call("/nada", { token: null })).status, 401); });
  t("auth", "tokens customizados", async () => { const s = await start({ tokens: { k1: "carol" } }); eq((await s.call("/tasks", { token: "k1" })).status, 200); eq((await s.call("/tasks", { token: "secret-a" })).status, 401); });
  t("auth", "isolamento entre usuarios", async () => {
    const s = await start(); const a = await s.mk({ title: "A" });
    errCode(await s.call(`/tasks/${a.id}`, { token: "secret-b" }), 404, "not_found");
    errCode(await s.call(`/tasks/${a.id}`, { method: "DELETE", token: "secret-b" }), 404, "not_found");
    eq((await s.call("/tasks", { token: "secret-b" })).json.total, 0);
  });
  // create
  t("create", "campos e defaults", async () => {
    const s = await start(); const r = await s.call("/tasks", { method: "POST", body: { title: "  Oi  " } });
    eq(r.status, 201); ok(/^application\/json/.test(r.headers.get("content-type")));
    const x = r.json; eq(x.id, "t1"); eq(x.title, "Oi"); eq(x.description, ""); eq(x.priority, 3); eq(x.tags, []); eq(x.dueDate, null); eq(x.status, "todo"); eq(x.owner, "alice"); eq(x.completedAt, null);
    ok(!isNaN(Date.parse(x.createdAt))); ok(!isNaN(Date.parse(x.updatedAt)));
  });
  t("create", "ids crescentes globais", async () => { const s = await start(); eq((await s.mk({ title: "a" })).id, "t1"); eq((await s.mk({ title: "b" }, "secret-b")).id, "t2"); });
  t("create", "tags normalizadas", async () => { const s = await start(); eq((await s.mk({ title: "a", tags: [" Foo", "foo", "BAR", "Foo"] })).tags, ["foo", "bar"]); });
  t("create", "titulo invalido", async () => { const s = await start(); for (const b of [{}, { title: "" }, { title: "   " }, { title: 5 }, { title: "x".repeat(101) }]) { const r = await s.call("/tasks", { method: "POST", body: b }); errCode(r, 400, "validation"); ok(r.json.error.fields.title); } });
  t("create", "titulo 100 ok", async () => { const s = await start(); eq((await s.call("/tasks", { method: "POST", body: { title: "x".repeat(100) } })).status, 201); });
  t("create", "prioridade invalida", async () => { const s = await start(); for (const p of [0, 6, 2.5, "3", null]) { const r = await s.call("/tasks", { method: "POST", body: { title: "a", priority: p } }); errCode(r, 400, "validation"); ok(r.json.error.fields.priority); } });
  t("create", "tags invalidas", async () => { const s = await start(); for (const g of ["a", [1], [""], ["  "], Array.from({ length: 11 }, (_, i) => "t" + i)]) errCode(await s.call("/tasks", { method: "POST", body: { title: "a", tags: g } }), 400, "validation"); });
  t("create", "10 tags ok", async () => { const s = await start(); eq((await s.call("/tasks", { method: "POST", body: { title: "a", tags: Array.from({ length: 10 }, (_, i) => "t" + i) } })).status, 201); });
  t("create", "dueDate validacao", async () => { const s = await start(); for (const d of ["2024-02-30", "2024-13-01", "24-01-01", "2024-1-1", 5, "2024-01-01T00:00:00Z"]) errCode(await s.call("/tasks", { method: "POST", body: { title: "a", dueDate: d } }), 400, "validation"); eq((await s.mk({ title: "a", dueDate: "2024-02-29" })).dueDate, "2024-02-29"); });
  t("create", "todos os campos invalidos listados", async () => { const s = await start(); const r = await s.call("/tasks", { method: "POST", body: { title: "", priority: 9, dueDate: "x" } }); eq(Object.keys(r.json.error.fields).sort(), ["dueDate", "priority", "title"]); });
  t("create", "campos desconhecidos ignorados", async () => { const s = await start(); const x = await s.mk({ title: "a", status: "done", id: "zz", owner: "bob", foo: 1 }); eq(x.status, "todo"); eq(x.id, "t1"); eq(x.owner, "alice"); ok(!("foo" in x)); });
  // get / list
  t("list", "get e 404", async () => { const s = await start(); const a = await s.mk({ title: "a" }); eq((await s.call(`/tasks/${a.id}`)).json.title, "a"); errCode(await s.call("/tasks/t99"), 404, "not_found"); });
  t("list", "formato paginado", async () => { const s = await start(); await s.mk({ title: "a" }); const r = await s.call("/tasks"); eq(r.status, 200); eq([r.json.page, r.json.limit, r.json.total, r.json.items.length], [1, 10, 1, 1]); });
  t("list", "paginacao", async () => { const s = await start(); for (let i = 1; i <= 7; i++) await s.mk({ title: "n" + i }); const r = await s.call("/tasks?page=2&limit=3"); eq(r.json.items.map((x) => x.title), ["n4", "n5", "n6"]); eq(r.json.total, 7); eq((await s.call("/tasks?page=9")).json.items, []); });
  t("list", "limite maximo e invalidos", async () => { const s = await start(); eq((await s.call("/tasks?limit=50")).status, 200); for (const q of ["limit=51", "limit=0", "page=0", "page=x", "limit=1.5"]) errCode(await s.call("/tasks?" + q), 400, "validation"); });
  t("list", "filtro status", async () => { const s = await start(); const a = await s.mk({ title: "a" }); await s.mk({ title: "b" }); await s.call(`/tasks/${a.id}/transition`, { method: "POST", body: { to: "doing" } }); eq((await s.call("/tasks?status=doing")).json.items.map((x) => x.id), ["t1"]); eq((await s.call("/tasks?status=todo")).json.total, 1); errCode(await s.call("/tasks?status=zz"), 400, "validation"); });
  t("list", "filtro tag", async () => { const s = await start(); await s.mk({ title: "a", tags: ["x"] }); await s.mk({ title: "b", tags: ["y"] }); eq((await s.call("/tasks?tag=X")).json.items.map((i) => i.title), ["a"]); });
  t("list", "filtro prioridade", async () => { const s = await start(); await s.mk({ title: "a", priority: 1 }); await s.mk({ title: "b", priority: 5 }); eq((await s.call("/tasks?priority=5")).json.items.map((i) => i.title), ["b"]); errCode(await s.call("/tasks?priority=abc"), 400, "validation"); });
  t("list", "busca q", async () => { const s = await start(); await s.mk({ title: "Comprar Pão" }); await s.mk({ title: "x", description: "ir ao PADARIA" }); await s.mk({ title: "z" }); eq((await s.call("/tasks?q=pão")).json.total, 1); eq((await s.call("/tasks?q=padaria")).json.total, 1); });
  t("list", "filtros combinados + total", async () => { const s = await start(); for (let i = 0; i < 5; i++) await s.mk({ title: "a" + i, tags: ["k"], priority: 2 }); await s.mk({ title: "b", tags: ["k"], priority: 4 }); const r = await s.call("/tasks?tag=k&priority=2&limit=2"); eq([r.json.total, r.json.items.length], [5, 2]); });
  t("list", "sort prioridade", async () => { const s = await start(); await s.mk({ title: "a", priority: 3 }); await s.mk({ title: "b", priority: 1 }); await s.mk({ title: "c", priority: 3 }); eq((await s.call("/tasks?sort=priority")).json.items.map((i) => i.title), ["b", "a", "c"]); eq((await s.call("/tasks?sort=-priority")).json.items.map((i) => i.title), ["a", "c", "b"]); });
  t("list", "sort dueDate sem data por ultimo", async () => { const s = await start(); await s.mk({ title: "a" }); await s.mk({ title: "b", dueDate: "2025-02-01" }); await s.mk({ title: "c", dueDate: "2025-01-01" }); eq((await s.call("/tasks?sort=dueDate")).json.items.map((i) => i.title), ["c", "b", "a"]); eq((await s.call("/tasks?sort=-dueDate")).json.items.map((i) => i.title), ["b", "c", "a"]); });
  t("list", "sort createdAt e invalido", async () => { const s = await start(); await s.mk({ title: "a" }); await new Promise((r) => setTimeout(r, 4)); await s.mk({ title: "b" }); eq((await s.call("/tasks?sort=-createdAt")).json.items.map((i) => i.title), ["b", "a"]); errCode(await s.call("/tasks?sort=title"), 400, "validation"); });
  // patch
  t("patch", "parcial", async () => { const s = await start(); const a = await s.mk({ title: "a", priority: 2, tags: ["x"] }); await new Promise((r) => setTimeout(r, 5)); const r = await s.call(`/tasks/${a.id}`, { method: "PATCH", body: { title: " novo ", tags: ["Y"] } }); eq(r.status, 200); eq([r.json.title, r.json.priority, r.json.tags], ["novo", 2, ["y"]]); ok(r.json.updatedAt > a.updatedAt); eq(r.json.createdAt, a.createdAt); });
  t("patch", "limpa dueDate", async () => { const s = await start(); const a = await s.mk({ title: "a", dueDate: "2025-01-01" }); eq((await s.call(`/tasks/${a.id}`, { method: "PATCH", body: { dueDate: null } })).json.dueDate, null); });
  t("patch", "validacao", async () => { const s = await start(); const a = await s.mk({ title: "a" }); errCode(await s.call(`/tasks/${a.id}`, { method: "PATCH", body: { title: "" } }), 400, "validation"); errCode(await s.call(`/tasks/${a.id}`, { method: "PATCH", body: { priority: 7 } }), 400, "validation"); eq((await s.call(`/tasks/${a.id}`)).json.title, "a"); });
  t("patch", "status proibido", async () => { const s = await start(); const a = await s.mk({ title: "a" }); const r = await s.call(`/tasks/${a.id}`, { method: "PATCH", body: { status: "done" } }); errCode(r, 400, "validation"); ok(r.json.error.fields.status); });
  t("patch", "404", async () => { const s = await start(); errCode(await s.call("/tasks/t9", { method: "PATCH", body: { title: "x" } }), 404, "not_found"); });
  // transition
  const tr = (s, id, to) => s.call(`/tasks/${id}/transition`, { method: "POST", body: { to } });
  t("transition", "fluxo valido", async () => { const s = await start(); const a = await s.mk({ title: "a" }); eq((await tr(s, a.id, "doing")).json.status, "doing"); const d = await tr(s, a.id, "done"); eq(d.json.status, "done"); ok(!isNaN(Date.parse(d.json.completedAt))); const o = await tr(s, a.id, "todo"); eq([o.json.status, o.json.completedAt], ["todo", null]); });
  t("transition", "doing -> todo", async () => { const s = await start(); const a = await s.mk({ title: "a" }); await tr(s, a.id, "doing"); eq((await tr(s, a.id, "todo")).json.status, "todo"); });
  t("transition", "todo -> done invalido", async () => { const s = await start(); const a = await s.mk({ title: "a" }); errCode(await tr(s, a.id, "done"), 409, "invalid_transition"); });
  t("transition", "mesmo estado e done->doing", async () => { const s = await start(); const a = await s.mk({ title: "a" }); errCode(await tr(s, a.id, "todo"), 409, "invalid_transition"); await tr(s, a.id, "doing"); await tr(s, a.id, "done"); errCode(await tr(s, a.id, "doing"), 409, "invalid_transition"); });
  t("transition", "to invalido", async () => { const s = await start(); const a = await s.mk({ title: "a" }); errCode(await tr(s, a.id, "x"), 400, "validation"); errCode(await s.call(`/tasks/${a.id}/transition`, { method: "POST", body: {} }), 400, "validation"); });
  t("transition", "404", async () => { const s = await start(); errCode(await tr(s, "t5", "doing"), 404, "not_found"); });
  // delete
  t("delete", "204 e depois 404", async () => { const s = await start(); const a = await s.mk({ title: "a" }); const r = await s.call(`/tasks/${a.id}`, { method: "DELETE" }); eq(r.status, 204); eq(r.text, ""); errCode(await s.call(`/tasks/${a.id}`), 404, "not_found"); errCode(await s.call(`/tasks/${a.id}`, { method: "DELETE" }), 404, "not_found"); });
  t("delete", "id nao reutilizado", async () => { const s = await start(); const a = await s.mk({ title: "a" }); await s.call(`/tasks/${a.id}`, { method: "DELETE" }); eq((await s.mk({ title: "b" })).id, "t2"); });
  // stats
  t("stats", "contagens", async () => { const s = await start(); const a = await s.mk({ title: "a", tags: ["x", "y"] }); await s.mk({ title: "b", tags: ["x"] }); await s.mk({ title: "c" }, "secret-b"); await tr(s, a.id, "doing"); const r = await s.call("/stats"); eq(r.status, 200); eq(r.json, { total: 2, byStatus: { todo: 1, doing: 1, done: 0 }, byTag: { x: 2, y: 1 }, overdue: 0 }); });
  t("stats", "overdue com X-Today", async () => { const s = await start(); await s.mk({ title: "a", dueDate: "2025-01-01" }); await s.mk({ title: "b", dueDate: "2025-06-01" }); await s.mk({ title: "c", dueDate: "2025-03-10" }); const c = await s.mk({ title: "d", dueDate: "2024-01-01" }); await tr(s, c.id, "doing"); await tr(s, c.id, "done"); eq((await s.call("/stats", { headers: { "x-today": "2025-03-10" } })).json.overdue, 1); eq((await s.call("/stats", { headers: { "x-today": "2025-03-11" } })).json.overdue, 2); });
  t("stats", "overdue sem cabecalho usa hoje", async () => { const s = await start(); await s.mk({ title: "a", dueDate: "2000-01-01" }); await s.mk({ title: "b", dueDate: "2999-01-01" }); eq((await s.call("/stats")).json.overdue, 1); });
  t("stats", "vazio", async () => { const s = await start(); eq((await s.call("/stats")).json, { total: 0, byStatus: { todo: 0, doing: 0, done: 0 }, byTag: {}, overdue: 0 }); });
  // errors
  t("errors", "405", async () => { const s = await start(); await s.mk({ title: "a" }); errCode(await s.call("/tasks/t1", { method: "PUT", body: {} }), 405, "method_not_allowed"); errCode(await s.call("/tasks", { method: "DELETE" }), 405, "method_not_allowed"); errCode(await s.call("/stats", { method: "POST", body: {} }), 405, "method_not_allowed"); });
  t("errors", "404 rota", async () => { const s = await start(); errCode(await s.call("/nada"), 404, "not_found"); errCode(await s.call("/tasks/t1/x"), 404, "not_found"); });
  t("errors", "json invalido", async () => { const s = await start(); errCode(await s.call("/tasks", { method: "POST", raw: "{oops" }), 400, "bad_json"); const a = await s.mk({ title: "a" }); errCode(await s.call(`/tasks/${a.id}`, { method: "PATCH", raw: "[1" }), 400, "bad_json"); });
  t("errors", "json nao objeto", async () => { const s = await start(); const r = await s.call("/tasks", { method: "POST", raw: "123" }); ok([400].includes(r.status)); });
  t("errors", "servidor continua vivo apos erro", async () => { const s = await start(); await s.call("/tasks", { method: "POST", raw: "{" }); eq((await s.call("/tasks")).status, 200); });
  // persistence
  t("persist", "sobrevive a reinicio", async () => { const f = file(); const s = await start({ dataFile: f }); const a = await s.mk({ title: "a", tags: ["p"] }); await tr(s, a.id, "doing"); await new Promise((r) => s.server.close(r)); const s2 = await start({ dataFile: f }); const g = (await s2.call(`/tasks/${a.id}`)).json; eq([g.title, g.status, g.tags], ["a", "doing", ["p"]]); });
  t("persist", "contador continua", async () => { const f = file(); const s = await start({ dataFile: f }); await s.mk({ title: "a" }); await s.mk({ title: "b" }); await s.call("/tasks/t2", { method: "DELETE" }); await new Promise((r) => s.server.close(r)); const s2 = await start({ dataFile: f }); eq((await s2.mk({ title: "c" })).id, "t3"); });
  t("persist", "arquivo json valido gravado", async () => { const f = file(); const s = await start({ dataFile: f }); await s.mk({ title: "a" }); ok(existsSync(f)); JSON.parse(readFileSync(f, "utf8")); });
  t("persist", "remocao persistida", async () => { const f = file(); const s = await start({ dataFile: f }); await s.mk({ title: "a" }); await s.call("/tasks/t1", { method: "DELETE" }); await new Promise((r) => s.server.close(r)); const s2 = await start({ dataFile: f }); eq((await s2.call("/tasks")).json.total, 0); });
  t("persist", "isolamento mantido", async () => { const f = file(); const s = await start({ dataFile: f }); await s.mk({ title: "a" }); await new Promise((r) => s.server.close(r)); const s2 = await start({ dataFile: f }); eq((await s2.call("/tasks", { token: "secret-b" })).json.total, 0); eq((await s2.call("/tasks")).json.total, 1); });
  t("persist", "memoria sem dataFile", async () => { const s = await start({}); await s.mk({ title: "a" }); eq((await s.call("/tasks")).json.total, 1); });

  const res = await runCases(C);
  for (const s of open) { try { s.closeAllConnections?.(); s.close(); } catch {} }
  rmSync(tmp, { recursive: true, force: true });
  if (mod._err) res.failures.unshift("import server.mjs falhou: " + String(mod._err.message).slice(0, 120));
  return res;
}
