import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "../src/app.mjs";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const mk = () => createApp({ users: read("../data/users.json"), seed: read("../data/seed.json") });
const call = (app, user, method, path, body) => app.request({ method, path, body, headers: user ? { "x-user": user } : {} });

test("401, 404 de rota e de organização", () => {
  const app = mk();
  assert.equal(call(app, null, "GET", "/projects").status, 401);
  assert.equal(call(app, "mara", "GET", "/nada").status, 404);
  assert.equal(call(app, "mara", "GET", "/projects/p-2/documents").status, 404);
  assert.equal(call(app, "root", "GET", "/projects/p-2/documents").status, 200);
});

test("listagem e criação por organização", () => {
  const app = mk();
  assert.deepEqual(call(app, "mara", "GET", "/projects").body.map((p) => p.id), ["p-1"]);
  const r = call(app, "mara", "POST", "/projects", { name: " Novo " });
  assert.equal(r.status, 201);
  assert.equal(r.body.name, "Novo");
  assert.equal(call(app, "mara", "POST", "/projects", {}).status, 400);
});

test("publicar e apagar", () => {
  const app = mk();
  assert.equal(call(app, "mara", "POST", "/documents/d-1/publish").status, 200);
  assert.equal(call(app, "mara", "POST", "/documents/d-1/publish").status, 409);
  assert.equal(call(app, "adam", "DELETE", "/projects/p-1").status, 409);
  assert.equal(call(app, "otto", "DELETE", "/projects/p-2").status, 204);
});
