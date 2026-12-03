import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.mjs";
import { createDb } from "../src/db.mjs";

const data = {
  tenants: {
    acme: { users: { u1: { id: "u1", name: "Ana" } }, plans: { u1: "pro" } },
    globex: { users: { u1: { id: "u1", name: "Gil" }, u2: { id: "u2", name: "Gus" } }, plans: { u1: "free", u2: "team" } },
  },
};
const get = (app, tenant, path, id) => app.handle({ method: "GET", path, headers: { "x-tenant": tenant, "x-request-id": id } });

test("me devolve usuário e plano do tenant", async () => {
  const app = createApp({ db: createDb({ data }) });
  const r = await get(app, "acme", "/me/u1", "r1");
  assert.equal(r.status, 200);
  assert.equal(r.body.user.name, "Ana");
  assert.equal(r.body.plan, "pro");
});

test("tenant ou usuário inexistentes", async () => {
  const app = createApp({ db: createDb({ data }) });
  assert.equal((await get(app, "nope", "/me/u1", "r")).status, 404);
  assert.equal((await get(app, "acme", "/me/zzz", "r")).status, 404);
  assert.equal((await app.handle({ method: "GET", path: "/config", headers: {} })).status, 400);
});

test("config aplica overrides do tenant", async () => {
  const app = createApp({ db: createDb({ data }), overrides: { acme: { features: { beta: true } } } });
  const r = await get(app, "acme", "/config", "r");
  assert.equal(r.body.features.beta, true);
  assert.equal(r.body.limits.rpm, 60);
});
