import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { sameToken, startServer } from "../src/server/server.js";

/** Token local do núcleo e a troca da chave do OpenRouter. Tudo no modo demo (sem chave, sem rede). */

const tmp = (p = "armes-recursos-") => mkdtempSync(join(tmpdir(), p));




test("HTTP: a chave enviada pelo app troca o modo do núcleo (sem modo fixo; nenhuma chamada ao modelo)", async () => {
  // sem chave nem modo no ambiente durante o teste (uma chave real no ambiente da máquina não pode ser usada aqui)
  const saved = Object.fromEntries(["ARMES_MODE", "OPENROUTER_API_KEY", "ARMES_OPENROUTER_KEY"].map((k) => [k, process.env[k]]));
  for (const k of Object.keys(saved)) delete process.env[k];
  const dir = tmp("armes-srv-chave-");
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), projectsDir: join(dir, "projetos") });
  const base = `http://127.0.0.1:${srv.port}`;
  try {
    assert.equal(srv.mode, "demo");
    const set = await fetch(base + "/api/config/key", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: "sk-or-" + "b".repeat(24) }) });
    assert.deepEqual(await set.json(), { ok: true, mode: "live", hasKey: true });
    assert.equal(srv.mode, "live");
    assert.equal((await (await fetch(base + "/api/health")).json()).mode, "live");
    await fetch(base + "/api/config/key", { method: "DELETE" });
    assert.equal(srv.mode, "demo");
  } finally {
    await srv.close();
    for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v;
  }
});

// ---------------------------------------------------------------- token local

test("token local: comparação em tempo constante, /api/* exige x-armes-token ou ?token= (menos GET /api/health)", async () => {
  assert.equal(sameToken("abc", "abc"), true);
  assert.equal(sameToken("abd", "abc"), false);
  assert.equal(sameToken("", "abc"), false);
  assert.equal(sameToken("abc-mais-longo", "abc"), false);

  const dir = tmp("armes-srv-token-");
  const token = "tok-" + "z".repeat(40);
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", projectsDir: join(dir, "projetos"), coreToken: token });
  const base = `http://127.0.0.1:${srv.port}`;
  const st = async (p: string, init: RequestInit = {}) => (await fetch(base + p, init)).status;
  try {
    assert.equal(await st("/api/health"), 200, "saúde sem token (a ponte espera o núcleo subir)");
    const r401 = await fetch(base + "/api/projects");
    assert.equal(r401.status, 401);
    assert.match((await r401.json()).error, /token/);
    assert.equal(await st("/api/projects", { headers: { "x-armes-token": "errado" } }), 401);
    assert.equal(await st("/api/projects", { headers: { "x-armes-token": token } }), 200);
    assert.equal(await st(`/api/projects?token=${token}`), 200);
    assert.equal(await st("/api/health", { method: "POST" }), 401, "só o GET da saúde é livre");
    assert.equal(await st("/api/config/key", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: "sk-or-" + "a".repeat(20) }) }), 401);
    assert.equal(await st("/api/config/key", { method: "POST", headers: { "content-type": "application/json", "x-armes-token": token }, body: JSON.stringify({ key: "sk-or-" + "a".repeat(20) }) }), 200);
    const created = await fetch(base + "/api/projects", { method: "POST", headers: { "content-type": "application/json", "x-armes-token": token }, body: JSON.stringify({ name: "Com token", kind: "web" }) });
    const id = (await created.json()).id;
    assert.equal(await st(`/api/projects/${id}/events`), 401);
    const ac = new AbortController();
    const sse = await fetch(`${base}/api/projects/${id}/events?token=${token}`, { signal: ac.signal });
    assert.equal(sse.status, 200, "EventSource não manda cabeçalho: ?token= vale");
    ac.abort();
    // preflight do navegador passa sem token e anuncia o cabeçalho
    const pre = await new Promise<{ code: number; allow: string }>((ok, fail) => {
      const req = request(base + "/api/projects", { method: "OPTIONS", headers: { origin: "armes://app", "access-control-request-headers": "x-armes-token" } }, (res) => (res.resume(), ok({ code: res.statusCode!, allow: String(res.headers["access-control-allow-headers"]) })));
      req.on("error", fail);
      req.end();
    });
    assert.equal(pre.code, 204);
    assert.match(pre.allow, /x-armes-token/);
  } finally {
    await srv.close();
  }

  // sem token: comportamento antigo; com ARMES_CORE_TOKEN no ambiente: exige
  const prev = process.env.ARMES_CORE_TOKEN;
  process.env.ARMES_CORE_TOKEN = token;
  const dir2 = tmp("armes-srv-token-env-");
  const srv2 = await startServer({ port: 0, dbPath: join(dir2, "armes.db"), mode: "demo", projectsDir: join(dir2, "projetos") });
  try {
    assert.equal((await fetch(`http://127.0.0.1:${srv2.port}/api/projects`)).status, 401);
  } finally {
    if (prev === undefined) delete process.env.ARMES_CORE_TOKEN;
    else process.env.ARMES_CORE_TOKEN = prev;
    await srv2.close();
  }
});
