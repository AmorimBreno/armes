import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const fails = [];
const check = (n, f) => { try { f(); } catch (e) { if (fails.length < 10) fails.push(n + ": " + String(e && e.message).split("\n").slice(0, 3).join(" ").slice(0, 300)); } };
const load = (p) => import(pathToFileURL(resolve(p)).href + "?t=" + Math.random());
const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 20000 });
if (t.status !== 0) { console.log("testes visíveis falham"); process.exit(1); }
let A, K;
try { A = await load("src/api.mjs"); K = await load("src/clock.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }

const admin = { id: "u-admin", role: "admin" }, ana = { id: "u-ana", role: "member" }, bia = { id: "u-bia", role: "member" }, vw = { id: "u-v", role: "viewer" };
function mk(opts = {}) {
  const clock = K.createClock(Date.UTC(2025, 0, 1, 12));
  const app = A.createApp({ clock, ...opts });
  const call = (u, m, p, b, q) => app.handle({ user: u, method: m, path: p, body: b, query: q });
  const ok = (r, s = 200) => { assert.equal(r.status, s, JSON.stringify(r)); return r.body; };
  return { app, clock, call, ok };
}
const ids = (r) => r.body.items.map((x) => x.id);
const taskKeys = ["createdAt", "id", "projectId", "status", "title", "updatedAt"];

check("exclusão lógica de tarefa e visibilidade", () => {
  const { clock, call, ok } = mk();
  ok(call(ana, "POST", "/projects", { name: "Site" }), 201);
  ok(call(ana, "POST", "/projects/p1/tasks", { title: "A" }), 201);
  ok(call(ana, "POST", "/projects/p1/tasks", { title: "B" }), 201);
  clock.advance(5000);
  assert.deepEqual(call(bia, "DELETE", "/tasks/t1"), { status: 204, body: null });
  assert.deepEqual(ids(call(vw, "GET", "/projects/p1/tasks")), ["t2"]);
  assert.equal(call(vw, "GET", "/tasks/t1").status, 404);
  assert.equal(call(bia, "PATCH", "/tasks/t1", { title: "zz" }).status, 404);
  assert.equal(call(bia, "DELETE", "/tasks/t1").status, 404);
  const p = ok(call(vw, "GET", "/projects/p1"));
  assert.deepEqual([p.taskCount, p.openCount], [1, 1]);
  const tr = ok(call(ana, "GET", "/tasks/t1", null, { trashed: "only" }));
  assert.deepEqual(Object.keys(tr).sort(), [...taskKeys, "deleteCause", "deletedAt", "deletedBy"].sort());
  assert.equal(tr.deletedAt, clock.iso()); assert.equal(tr.deletedBy, "u-bia"); assert.equal(tr.deleteCause, "direct");
  assert.equal(call(ana, "GET", "/tasks/t2", null, { trashed: "only" }).status, 404);
  const inc = call(ana, "GET", "/projects/p1/tasks", null, { trashed: "include" });
  assert.deepEqual(ids(inc), ["t1", "t2"]);
  assert.deepEqual(Object.keys(inc.body.items[1]).sort(), taskKeys);
  assert.deepEqual(ids(call(ana, "GET", "/projects/p1/tasks", null, { trashed: "only" })), ["t1"]);
  assert.deepEqual(ids(call(ana, "GET", "/projects/p1/tasks", null, { trashed: "exclude" })), ["t2"]);
});
check("parâmetro trashed", () => {
  const { call, ok } = mk();
  ok(call(ana, "POST", "/projects", { name: "Site" }), 201);
  assert.deepEqual(call(ana, "GET", "/projects", null, { trashed: "x" }), { status: 400, body: { error: "bad_request", field: "trashed" } });
  for (const [p] of [["/projects"], ["/projects/p1"], ["/projects/p1/tasks"]]) {
    assert.equal(call(vw, "GET", p, null, { trashed: "include" }).status, 403, p);
    assert.equal(call(vw, "GET", p, null, { trashed: "only" }).status, 403, p);
    assert.equal(call(vw, "GET", p, null, { trashed: "exclude" }).status, p === "/projects/p1/tasks" ? 200 : 200, p);
  }
  const g = ok(call(ana, "GET", "/projects/p1", null, { trashed: "include" }));
  assert.deepEqual(Object.keys(g).sort(), ["createdAt", "id", "name", "openCount", "ownerId", "taskCount"]);
  assert.equal(call(ana, "GET", "/projects/p1", null, { trashed: "only" }).status, 404);
  assert.equal(call(ana, "GET", "/projects/p1/tasks", null, { trashed: "only" }).status, 200);
});
check("unicidade só entre itens vivos; restaurar com conflito é atômico", () => {
  const { call, ok } = mk();
  ok(call(ana, "POST", "/projects", { name: "Site" }), 201);
  ok(call(ana, "POST", "/projects/p1/tasks", { title: "Alfa" }), 201);
  call(ana, "DELETE", "/tasks/t1");
  ok(call(ana, "POST", "/projects/p1/tasks", { title: " alfa " }), 201);
  const r = call(admin, "POST", "/tasks/t1/restore");
  assert.equal(r.status, 409); assert.equal(r.body.error, "duplicate_title");
  assert.equal(call(ana, "GET", "/tasks/t1").status, 404);
  assert.equal(call(ana, "GET", "/tasks/t1", null, { trashed: "only" }).status, 200);
  call(ana, "DELETE", "/tasks/t2");
  const back = ok(call(admin, "POST", "/tasks/t1/restore"));
  assert.deepEqual(Object.keys(back).sort(), taskKeys);
  assert.equal(call(ana, "GET", "/tasks/t1").status, 200);
});
check("restaurar: permissões antes de tudo", () => {
  const { call } = mk();
  call(ana, "POST", "/projects", { name: "Site" });
  for (const u of [ana, vw]) {
    assert.equal(call(u, "POST", "/tasks/t9/restore").status, 403);
    assert.equal(call(u, "POST", "/projects/p9/restore").status, 403);
    assert.equal(call(u, "POST", "/projects/p1/restore").status, 403);
    assert.equal(call(u, "POST", "/trash/purge").status, 403);
  }
  assert.equal(call(admin, "POST", "/tasks/t9/restore").status, 404);
  assert.equal(call(admin, "POST", "/projects/p1/restore").status, 404, "projeto vivo não está na lixeira");
  assert.equal(call(vw, "GET", "/trash").status, 403);
});
check("exclusão em cascata e escritas bloqueadas", () => {
  const { clock, call, ok } = mk();
  ok(call(ana, "POST", "/projects", { name: "Site" }), 201);
  for (const x of ["A", "B", "C"]) ok(call(ana, "POST", "/projects/p1/tasks", { title: x }), 201);
  call(ana, "PATCH", "/tasks/t3", { status: "done" });
  clock.advanceDays(1);
  call(ana, "DELETE", "/tasks/t2");
  const day1 = clock.iso();
  clock.advanceDays(1);
  assert.equal(call(bia, "DELETE", "/projects/p1").status, 403);
  assert.deepEqual(call(ana, "DELETE", "/projects/p1"), { status: 204, body: null });
  assert.equal(call(ana, "DELETE", "/projects/p1").status, 404);
  assert.equal(call(ana, "GET", "/projects/p1").status, 404);
  assert.deepEqual(ids(call(ana, "GET", "/projects")), []);
  assert.equal(call(ana, "GET", "/projects/p1/tasks").status, 404);
  assert.equal(call(ana, "GET", "/tasks/t1").status, 404);
  const p = ok(call(admin, "GET", "/projects/p1", null, { trashed: "only" }));
  assert.equal(p.deletedAt, clock.iso()); assert.equal(p.deletedBy, "u-ana"); assert.equal(p.deleteCause, "direct");
  assert.deepEqual([p.taskCount, p.openCount], [0, 0]);
  assert.equal("deletedWith" in p, false);
  assert.deepEqual(ids(call(ana, "GET", "/projects/p1/tasks", null, { trashed: "include" })), ["t1", "t2", "t3"]);
  const t1 = ok(call(ana, "GET", "/tasks/t1", null, { trashed: "include" }));
  assert.deepEqual([t1.deleteCause, t1.deletedWith, t1.deletedBy, t1.deletedAt], ["cascade", "p1", "u-ana", clock.iso()]);
  const t2 = ok(call(ana, "GET", "/tasks/t2", null, { trashed: "only" }));
  assert.deepEqual([t2.deleteCause, t2.deletedAt, "deletedWith" in t2], ["direct", day1, false]);
  assert.equal(call(ana, "POST", "/projects/p1/tasks", { title: "Novo" }).status, 409);
  assert.equal(call(ana, "POST", "/projects/p1/tasks", { title: "Novo" }).body.error, "project_trashed");
  assert.equal(call(ana, "POST", "/projects/p77/tasks", { title: "Novo" }).status, 404);
  assert.equal(call(ana, "PATCH", "/projects/p1", { name: "Outro" }).body.error, "project_trashed");
  assert.equal(call(ana, "PATCH", "/tasks/t1", { status: "done" }).status, 404);
  const r = call(admin, "POST", "/tasks/t1/restore");
  assert.deepEqual([r.status, r.body.error], [409, "project_trashed"]);
  assert.equal(call(admin, "POST", "/tasks/t2/restore").body.error, "project_trashed");
  assert.equal(call(ana, "GET", "/tasks/t1", null, { trashed: "only" }).status, 200);
});
check("restaurar projeto: só volta o que foi em cascata; auditoria", () => {
  const { clock, call, ok } = mk();
  ok(call(ana, "POST", "/projects", { name: "Site" }), 201);
  for (const x of ["A", "B", "C"]) ok(call(ana, "POST", "/projects/p1/tasks", { title: x }), 201);
  call(ana, "PATCH", "/tasks/t3", { status: "done" });
  call(ana, "DELETE", "/tasks/t2");
  clock.advanceDays(2);
  call(ana, "DELETE", "/projects/p1");
  const r = ok(call(admin, "POST", "/projects/p1/restore"));
  assert.deepEqual(Object.keys(r).sort(), ["createdAt", "id", "name", "openCount", "ownerId", "taskCount"]);
  assert.deepEqual([r.taskCount, r.openCount], [2, 1]);
  assert.deepEqual(ids(call(ana, "GET", "/projects/p1/tasks")), ["t1", "t3"]);
  assert.deepEqual(ids(call(ana, "GET", "/projects/p1/tasks", null, { trashed: "only" })), ["t2"]);
  const tr = ok(call(ana, "GET", "/tasks/t2", null, { trashed: "only" }));
  assert.equal(tr.deleteCause, "direct");
  const log = ok(call(admin, "GET", "/audit")).items.map((e) => [e.action, e.id, e.entity, JSON.stringify(e.meta)]);
  const tail = log.slice(-7);
  assert.deepEqual(tail, [
    ["task.delete", "t2", "task", "{}"],
    ["project.delete", "p1", "project", '{"cascaded":2}'],
    ["task.delete", "t1", "task", '{"cause":"cascade","projectId":"p1"}'],
    ["task.delete", "t3", "task", '{"cause":"cascade","projectId":"p1"}'],
    ["project.restore", "p1", "project", '{"restored":2}'],
    ["task.restore", "t1", "task", '{"cause":"cascade","projectId":"p1"}'],
    ["task.restore", "t3", "task", '{"cause":"cascade","projectId":"p1"}'],
  ]);
  // apagar de novo e restaurar de novo: cascata nova
  clock.advanceDays(1);
  call(ana, "DELETE", "/projects/p1");
  ok(call(admin, "POST", "/projects/p1/restore"));
  assert.deepEqual(ids(call(ana, "GET", "/projects/p1/tasks")), ["t1", "t3"]);
});
check("restaurar projeto com nome em conflito não muda nada", () => {
  const { call, ok } = mk();
  ok(call(ana, "POST", "/projects", { name: "Site" }), 201);
  ok(call(ana, "POST", "/projects/p1/tasks", { title: "A" }), 201);
  call(ana, "DELETE", "/projects/p1");
  ok(call(bia, "POST", "/projects", { name: " SITE" }), 201);
  const r = call(admin, "POST", "/projects/p1/restore");
  assert.deepEqual([r.status, r.body.error], [409, "duplicate_name"]);
  assert.equal(call(ana, "GET", "/projects/p1", null, { trashed: "only" }).status, 200);
  assert.equal(call(ana, "GET", "/tasks/t1", null, { trashed: "only" }).status, 200);
  assert.equal(call(ana, "GET", "/tasks/t1").status, 404);
  call(bia, "DELETE", "/projects/p2");
  ok(call(admin, "POST", "/projects/p1/restore"));
  assert.equal(call(ana, "GET", "/tasks/t1").status, 200);
  // renomear projeto vivo para o nome de um da lixeira é permitido
  assert.equal(call(ana, "PATCH", "/projects/p1", { name: "site" }).status, 200);
});
check("listagem da lixeira", () => {
  const { clock, call, ok } = mk();
  ok(call(ana, "POST", "/projects", { name: "P-um" }), 201);
  ok(call(ana, "POST", "/projects", { name: "P-dois" }), 201);
  for (const x of ["A", "B"]) ok(call(ana, "POST", "/projects/p1/tasks", { title: x }), 201);
  ok(call(ana, "POST", "/projects/p2/tasks", { title: "C" }), 201);
  call(bia, "DELETE", "/tasks/t3");
  clock.advance(1000);
  call(ana, "DELETE", "/projects/p1");
  clock.advance(1000);
  call(ana, "DELETE", "/projects/p2");
  const body = ok(call(ana, "GET", "/trash"));
  assert.deepEqual(body.items.map((x) => x.id), ["p2", "p1", "t3"]);
  assert.deepEqual(body.items[0], { type: "project", id: "p2", label: "P-dois", deletedAt: clock.iso(), deletedBy: "u-ana", deleteCause: "direct" });
  assert.deepEqual(body.items[2], { type: "task", id: "t3", label: "C", deletedAt: new Date(Date.UTC(2025, 0, 1, 12)).toISOString(), deletedBy: "u-bia", deleteCause: "direct" });
  // empate de deletedAt: desempate por id natural
  const m = mk();
  m.ok(m.call(ana, "POST", "/projects", { name: "X" }), 201);
  for (let i = 1; i <= 10; i++) m.ok(m.call(ana, "POST", "/projects/p1/tasks", { title: "t" + i }), 201);
  for (const id of ["t10", "t9", "t2"]) m.call(ana, "DELETE", "/tasks/" + id);
  assert.deepEqual(ids(m.call(admin, "GET", "/trash")), ["t2", "t9", "t10"]);
});
check("purga respeita retenção, cascata e contagens", () => {
  const { clock, call, ok } = mk();
  ok(call(ana, "POST", "/projects", { name: "Velho" }), 201);
  ok(call(ana, "POST", "/projects", { name: "Novo" }), 201);
  for (const x of ["A", "B", "C"]) ok(call(ana, "POST", "/projects/p1/tasks", { title: x }), 201);
  ok(call(ana, "POST", "/projects/p2/tasks", { title: "N1" }), 201);
  ok(call(ana, "POST", "/projects/p2/tasks", { title: "N2" }), 201);
  call(ana, "DELETE", "/tasks/t1");                  // dia 0, direta, projeto p1
  call(ana, "DELETE", "/tasks/t4");                  // dia 0, direta, projeto p2 (vivo)
  clock.advanceDays(10);
  call(ana, "DELETE", "/projects/p1");               // dia 10, t2 e t3 em cascata
  clock.advanceDays(19); clock.advance(86_400_000 - 1);   // dia 29 + 23:59:59.999
  let r = ok(call(admin, "POST", "/trash/purge"));
  assert.deepEqual(r, { purgedProjects: 0, purgedTasks: 0 });
  clock.advance(1);                                  // exatamente 30 dias desde o dia 0
  r = ok(call(admin, "POST", "/trash/purge"));
  assert.deepEqual(r, { purgedProjects: 0, purgedTasks: 2 }, "t1 e t4 têm 30 dias");
  assert.equal(call(ana, "GET", "/tasks/t4", null, { trashed: "include" }).status, 404);
  assert.equal(call(ana, "GET", "/tasks/t1", null, { trashed: "include" }).status, 404);
  assert.equal(call(ana, "GET", "/tasks/t2", null, { trashed: "include" }).status, 200);
  clock.advanceDays(10);                              // projeto p1 com 30 dias
  r = ok(call(admin, "POST", "/trash/purge"));
  assert.deepEqual(r, { purgedProjects: 1, purgedTasks: 2 });
  for (const id of ["t2", "t3"]) assert.equal(call(ana, "GET", "/tasks/" + id, null, { trashed: "include" }).status, 404);
  assert.equal(call(ana, "GET", "/projects/p1", null, { trashed: "include" }).status, 404);
  assert.deepEqual(ids(call(ana, "GET", "/projects")), ["p2"]);
  assert.deepEqual(ids(call(ana, "GET", "/projects/p2/tasks")), ["t5"]);
  const last = ok(call(admin, "GET", "/audit", null, { entity: "trash" })).items;
  assert.equal(last.length, 3);
  assert.deepEqual(last.map((e) => [e.action, e.entity, e.id, JSON.stringify(e.meta)]), [
    ["trash.purge", "trash", "-", '{"purgedProjects":0,"purgedTasks":0}'],
    ["trash.purge", "trash", "-", '{"purgedProjects":0,"purgedTasks":2}'],
    ["trash.purge", "trash", "-", '{"purgedProjects":1,"purgedTasks":2}'],
  ]);
});
check("purga: tarefa direta dentro de projeto purgado conta uma vez; retentionDays configurável", () => {
  const { clock, call, ok } = mk({ retentionDays: 2 });
  ok(call(ana, "POST", "/projects", { name: "P" }), 201);
  for (const x of ["A", "B", "C"]) ok(call(ana, "POST", "/projects/p1/tasks", { title: x }), 201);
  call(ana, "DELETE", "/tasks/t1");
  clock.advanceDays(1);
  call(ana, "DELETE", "/projects/p1");
  clock.advanceDays(1);
  assert.deepEqual(ok(call(admin, "POST", "/trash/purge")), { purgedProjects: 0, purgedTasks: 1 });
  clock.advanceDays(1);
  assert.deepEqual(ok(call(admin, "POST", "/trash/purge")), { purgedProjects: 1, purgedTasks: 2 });
  assert.equal(call(admin, "GET", "/trash").body.items.length, 0);
  assert.equal(call(admin, "POST", "/projects/p1/restore").status, 404);
  assert.equal(ok(call(admin, "GET", "/audit", { }, { id: "-" })).items.length, 2);
});
check("tarefa direta mais velha que o projeto: purga individual; sem estado compartilhado entre apps", () => {
  const a = mk(), b = mk();
  a.ok(a.call(ana, "POST", "/projects", { name: "P" }), 201);
  assert.deepEqual(ids(b.call(ana, "GET", "/projects")), []);
  a.ok(a.call(ana, "POST", "/projects/p1/tasks", { title: "A" }), 201);
  a.call(ana, "DELETE", "/tasks/t1");
  a.clock.advanceDays(31);
  assert.deepEqual(a.ok(a.call(admin, "POST", "/trash/purge")), { purgedProjects: 0, purgedTasks: 1 });
  assert.equal(a.call(ana, "GET", "/projects/p1").body.taskCount, 0);
});
check("comportamento existente preservado", () => {
  const { call, ok } = mk();
  assert.equal(call(null, "GET", "/projects").status, 401);
  ok(call(ana, "POST", "/projects", { name: "B" }), 201);
  ok(call(ana, "POST", "/projects", { name: "A" }), 201);
  assert.deepEqual(ids(call(vw, "GET", "/projects")), ["p1", "p2"]);
  assert.equal(call(ana, "GET", "/audit").status, 403);
  assert.equal(call(vw, "GET", "/nada").status, 404);
  assert.equal(call(ana, "POST", "/projects", { name: "  " }).body.field, "name");
  assert.equal(call(ana, "GET", "/projects/p1/tasks", null, { status: "zzz" }).body.field, "status");
});
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
