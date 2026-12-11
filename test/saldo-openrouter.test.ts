import assert from "node:assert/strict";
import { test } from "node:test";
import { consultarSaldoOpenRouter } from "../src/providers/saldo-openrouter.js";

const resp = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const KEY = { data: { label: "armes", limit: 20, limit_remaining: 5.28, limit_reset: "monthly", usage: 40, usage_daily: 0.4, usage_monthly: 14.72, is_free_tier: false } };

test("chave comum: restante da chave; /credits 403 fica de fora", async () => {
  const pedidos: string[] = [];
  const f = (async (u: string, init: RequestInit) => {
    pedidos.push(u);
    assert.equal((init.headers as Record<string, string>).authorization, "Bearer sk-teste");
    return u.endsWith("/key") ? resp(200, KEY) : resp(403, { error: { code: 403, message: "Only management keys can perform this operation" } });
  }) as typeof fetch;
  const s = await consultarSaldoOpenRouter("sk-teste", f, 1);
  assert.deepEqual(pedidos.sort(), ["https://openrouter.ai/api/v1/credits", "https://openrouter.ai/api/v1/key"]);
  assert.equal(s.disponivel, 5.28);
  assert.equal(s.fonte, "chave");
  assert.equal(s.chave.limite, 20);
  assert.equal(s.chave.reinicio, "monthly");
  assert.equal(s.chave.usoMes, 14.72);
  assert.equal(s.conta, undefined);
});

test("chave de gerenciamento sem limite: saldo da conta", async () => {
  const f = (async (u: string) => (u.endsWith("/key") ? resp(200, { data: { ...KEY.data, limit: null, limit_remaining: null, limit_reset: null } }) : resp(200, { data: { total_credits: 30, total_usage: 15.28 } }))) as typeof fetch;
  const s = await consultarSaldoOpenRouter("k", f);
  assert.equal(s.fonte, "conta");
  assert.equal(s.disponivel?.toFixed(2), "14.72");
  assert.deepEqual(s.conta, { comprado: 30, usado: 15.28, saldo: 30 - 15.28 });
});

test("vale o menor entre a chave e a conta", async () => {
  const f = (async (u: string) => (u.endsWith("/key") ? resp(200, KEY) : resp(200, { data: { total_credits: 100, total_usage: 0 } }))) as typeof fetch;
  const s = await consultarSaldoOpenRouter("k", f);
  assert.equal(s.disponivel, 5.28);
  assert.equal(s.fonte, "chave");
});

test("chave recusada vira erro legível", async () => {
  const f = (async () => resp(401, { error: { message: "No auth" } })) as typeof fetch;
  await assert.rejects(consultarSaldoOpenRouter("k", f), /recusou a chave/);
});

test("rota /api/saldo: com a chave do app consulta (com cache); em demonstração não", async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { startServer } = await import("../src/server/server.js");
  const dir = mkdtempSync(join(tmpdir(), "armes-saldo-"));
  let n = 0;
  const saldoFetch = (async (u: string) => { n++; return u.endsWith("/key") ? resp(200, KEY) : resp(403, {}); }) as typeof fetch;
  const base = { port: 0, uiDir: join(dir, "sem-ui"), project: join(dir, "principal"), projectsDir: join(dir, "projetos"), dataDir: join(dir, "dados"), saldoFetch };
  const live = await startServer({ ...base, dbPath: join(dir, "a.db"), mode: "live", openrouterKey: "sk-teste" });
  const demo = await startServer({ ...base, dbPath: join(dir, "b.db"), mode: "demo" });
  try {
    const get = async (port: number, q = "") => (await fetch(`http://127.0.0.1:${port}/api/saldo${q}`)).json();
    const a = await get(live.port);
    assert.equal(a.ok, true);
    assert.equal(a.saldo.disponivel, 5.28);
    await get(live.port);
    assert.equal(n, 2); // a segunda veio do cache (2 pedidos: /key e /credits)
    await get(live.port, "?fresco=1");
    assert.equal(n, 4);
    assert.deepEqual(await get(demo.port), { ok: false, motivo: "modo demonstração" });
  } finally {
    await live.close();
    await demo.close();
  }
});
