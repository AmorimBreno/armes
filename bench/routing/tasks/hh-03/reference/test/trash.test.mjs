import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/api.mjs";

const admin = { id: "u-admin", role: "admin" };
const ana = { id: "u-ana", role: "member" };

test("excluir tarefa vai para a lixeira e pode ser restaurada", () => {
  const app = createApp();
  const call = (u, m, p, b, q) => app.handle({ user: u, method: m, path: p, body: b, query: q });
  call(ana, "POST", "/projects", { name: "Site" });
  call(ana, "POST", "/projects/p1/tasks", { title: "A" });
  assert.equal(call(ana, "DELETE", "/tasks/t1").status, 204);
  assert.equal(call(ana, "GET", "/tasks/t1").status, 404);
  assert.equal(call(ana, "GET", "/tasks/t1", null, { trashed: "only" }).body.deleteCause, "direct");
  assert.equal(call(admin, "POST", "/tasks/t1/restore").status, 200);
  assert.equal(call(ana, "GET", "/tasks/t1").status, 200);
});
