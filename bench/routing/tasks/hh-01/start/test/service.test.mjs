import test from "node:test";
import assert from "node:assert/strict";
import { createUserService } from "../src/service.mjs";

function memDb(seed) {
  const users = new Map(Object.entries(seed).map(([k, v]) => [k, { ...v }]));
  return {
    users,
    async get(id) { const u = users.get(id); return u ? { ...u } : undefined; },
    async put(id, u) { users.set(id, { ...u }); },
    async getSettings(id) { return { theme: "dark", id }; },
  };
}

test("atualiza e lê o novo valor", async () => {
  const db = memDb({ 1: { id: "1", name: "Ana", email: "a@x", version: 1 } });
  const svc = createUserService({ db });
  assert.equal((await svc.getUser("1")).name, "Ana");
  const next = await svc.updateUser("1", { name: "Ana B" });
  assert.equal(next.version, 2);
  assert.equal((await svc.getUser("1")).name, "Ana B");
});

test("perfil inclui configurações e é invalidado na atualização", async () => {
  const db = memDb({ 1: { id: "1", name: "Ana", email: "a@x", version: 1 } });
  const svc = createUserService({ db });
  const p = await svc.getProfile("1");
  assert.equal(p.settings.theme, "dark");
  await svc.updateUser("1", { email: "b@x" });
  assert.equal((await svc.getProfile("1")).email, "b@x");
});

test("usuário inexistente", async () => {
  const svc = createUserService({ db: memDb({}) });
  await assert.rejects(svc.updateUser("9", { name: "x" }), /not_found/);
});
