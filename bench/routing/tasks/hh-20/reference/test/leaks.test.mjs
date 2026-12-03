import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.mjs";
import { createDb } from "../src/db.mjs";

const data = {
  tenants: {
    acme: { users: { u1: { id: "u1", name: "Ana" } }, plans: { u1: "pro" } },
    globex: { users: { u1: { id: "u1", name: "Gil" } }, plans: { u1: "free" } },
  },
};
const get = (app, tenant, path, id) => app.handle({ method: "GET", path, headers: { "x-tenant": tenant, "x-request-id": id } });

test("requisições simultâneas de tenants diferentes não se misturam", async () => {
  const app = createApp({ db: createDb({ data }), overrides: { acme: { features: { beta: true } } } });
  const [a, g] = await Promise.all([get(app, "acme", "/me/u1", "a"), get(app, "globex", "/me/u1", "g")]);
  assert.equal(a.body.user.name, "Ana");
  assert.equal(g.body.user.name, "Gil");
  assert.equal(g.body.plan, "free");
  assert.equal(g.body.features.beta, false);
  const entries = app.audit.entries();
  assert.equal(entries.find((e) => e.requestId === "g").tenant, "globex");
});
