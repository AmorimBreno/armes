import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "../src/app.mjs";
import { permissionsOf, can } from "../src/rbac.mjs";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const mk = () => createApp({ users: read("../data/users.json"), seed: read("../data/seed.json") });
const call = (app, user, method, path, body) => app.request({ method, path, body, headers: { "x-user": user } });

test("herança e deny", () => {
  assert.ok(permissionsOf({ roles: ["manager"] }).has("doc:read"));
  assert.ok(!can({ roles: ["admin"], deny: ["doc:*"] }, "doc:read"));
  assert.equal(permissionsOf({ roles: ["nope"] }).size, 0);
});

test("403 e auditoria", () => {
  const app = mk();
  const r = call(app, "vera", "POST", "/projects", { name: "x" });
  assert.equal(r.status, 403);
  assert.deepEqual(r.body, { error: "forbidden", permission: "project:create" });
  assert.deepEqual(app.audit.entries().at(-1), { user: "vera", method: "POST", path: "/projects", permission: "project:create", outcome: "denied" });
});
