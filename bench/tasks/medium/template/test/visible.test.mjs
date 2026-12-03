import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../server.mjs";

async function start() {
  const server = createServer({});
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (path, { method = "GET", body, token = "secret-a" } = {}) =>
    fetch(base + path, { method, headers: { ...(token && { authorization: `Bearer ${token}` }), "content-type": "application/json" }, body: body && JSON.stringify(body) });
  return { server, call };
}

test("cria e lê tarefa", async () => {
  const { server, call } = await start();
  const r = await call("/tasks", { method: "POST", body: { title: "Estudar" } });
  assert.equal(r.status, 201);
  const t = await r.json();
  assert.equal(t.id, "t1");
  assert.equal(t.status, "todo");
  assert.equal((await call("/tasks/t1")).status, 200);
  server.close();
});

test("sem token é 401", async () => {
  const { server, call } = await start();
  assert.equal((await call("/tasks", { token: null })).status, 401);
  server.close();
});
