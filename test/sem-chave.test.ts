import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { startServer } from "../src/server/server.js";

function http(port: number, method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  return new Promise((ok, fail) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const req = request({ host: "127.0.0.1", port, method, path, headers: data ? { "content-type": "application/json", "content-length": Buffer.byteLength(data) } : {} }, (res) => {
      let buf = "";
      res.on("data", (c) => (buf += c));
      res.on("end", () => { let j: any = null; try { j = JSON.parse(buf); } catch { /* não é JSON */ } ok({ status: res.statusCode ?? 0, json: j }); });
    });
    req.on("error", fail);
    if (data) req.write(data);
    req.end();
  });
}

const CHAVES = ["OPENROUTER_API_KEY", "ARMES_OPENROUTER_KEY", "ARMES_MODE", "TAVILY_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"];

test("sem chave e sem demo explícito: nada de resposta simulada, tudo que precisa de modelo recusa com 409", async () => {
  const salvo: Record<string, string | undefined> = {};
  for (const k of CHAVES) { salvo[k] = process.env[k]; delete process.env[k]; }
  const dir = mkdtempSync(join(tmpdir(), "armes-sem-chave-"));
  mkdirSync(join(dir, "ui"));
  writeFileSync(join(dir, "ui", "index.html"), "<html></html>");
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), uiDir: join(dir, "ui"), project: join(dir, "projeto"), projectsDir: join(dir, "projetos") });
  try {
    const h = await http(srv.port, "GET", "/api/health");
    assert.equal(h.json.hasKey, false);
    assert.equal(h.json.semChave, true);

    // criar e ler projeto continuam livres (não usam modelo)
    const p = await http(srv.port, "POST", "/api/projects", { name: "Sem chave", kind: "web" });
    assert.equal(p.status, 201);

    for (const [m, path, body] of [
      ["POST", `/api/projects/${p.json.id}/messages`, { text: "oi" }],
      ["POST", `/api/projects/${p.json.id}/benches/api/start`, {}],
      ["POST", `/api/projects/${p.json.id}/benches/api/testar`, {}],
      ["POST", "/api/global/messages", { text: "como estão os projetos?" }],
      ["POST", "/api/message", { text: "oi" }],
    ] as const) {
      const r = await http(srv.port, m, path, body);
      assert.equal(r.status, 409, path);
      assert.match(r.json.error, /chave do OpenRouter/, path);
    }
    // nada foi gravado como resposta da IA no projeto
    const v = await http(srv.port, "GET", `/api/projects/${p.json.id}`);
    assert.equal(v.json.messages.filter((x: any) => x.from === "me").length, 0);

    // com a chave entregue pelo app, o núcleo deixa de recusar por falta de chave (a chave aqui é falsa: não há chamada de rede neste teste)
    const k = await http(srv.port, "POST", "/api/config/key", { key: "sk-or-v1-" + "a".repeat(40) });
    assert.equal(k.status, 200);
    assert.equal((await http(srv.port, "GET", "/api/health")).json.semChave, false);
  } finally {
    await srv.close();
    for (const k of CHAVES) { if (salvo[k] === undefined) delete process.env[k]; else process.env[k] = salvo[k]; }
  }
});

test("demo explícito continua funcionando sem chave (testes e demonstrações)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-demo-"));
  mkdirSync(join(dir, "ui"));
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", uiDir: join(dir, "ui"), project: join(dir, "projeto"), projectsDir: join(dir, "projetos") });
  try {
    const h = await http(srv.port, "GET", "/api/health");
    assert.equal(h.json.semChave, false);
    assert.equal(h.json.mode, "demo");
  } finally {
    await srv.close();
  }
});
