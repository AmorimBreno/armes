import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/api.mjs";

const admin = { id: "u-admin", role: "admin" };
const ana = { id: "u-ana", role: "member" };
const bia = { id: "u-bia", role: "member" };
const viewer = { id: "u-v", role: "viewer" };

function setup() {
  const app = createApp();
  const call = (user, method, path, body, query) => app.handle({ user, method, path, body, query });
  return { app, call };
}

test("cria projeto e tarefas, contadores", () => {
  const { call } = setup();
  const p = call(ana, "POST", "/projects", { name: "Site" });
  assert.equal(p.status, 201);
  assert.equal(p.body.taskCount, 0);
  call(ana, "POST", "/projects/p1/tasks", { title: "Home" });
  call(ana, "POST", "/projects/p1/tasks", { title: "Contato" });
  call(ana, "PATCH", "/tasks/t2", { status: "done" });
  const g = call(viewer, "GET", "/projects/p1");
  assert.deepEqual([g.body.taskCount, g.body.openCount], [2, 1]);
});

test("nomes únicos", () => {
  const { call } = setup();
  call(ana, "POST", "/projects", { name: "Site" });
  assert.equal(call(bia, "POST", "/projects", { name: " site " }).status, 409);
  call(ana, "POST", "/projects/p1/tasks", { title: "A" });
  assert.equal(call(ana, "POST", "/projects/p1/tasks", { title: "a" }).body.error, "duplicate_title");
});

test("permissões básicas", () => {
  const { call } = setup();
  call(ana, "POST", "/projects", { name: "Site" });
  assert.equal(call(viewer, "POST", "/projects", { name: "X" }).status, 403);
  assert.equal(call(bia, "DELETE", "/projects/p1").status, 403);
  assert.equal(call(admin, "GET", "/audit").status, 200);
  assert.equal(call(ana, "GET", "/audit").status, 403);
  assert.equal(call(null, "GET", "/projects").status, 401);
});

test("remove tarefa e projeto", () => {
  const { call } = setup();
  call(ana, "POST", "/projects", { name: "Site" });
  call(ana, "POST", "/projects/p1/tasks", { title: "A" });
  assert.equal(call(ana, "DELETE", "/tasks/t1").status, 204);
  assert.equal(call(ana, "GET", "/tasks/t1").status, 404);
  assert.equal(call(ana, "DELETE", "/projects/p1").status, 204);
  assert.equal(call(ana, "GET", "/projects/p1").status, 404);
});
