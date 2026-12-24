/**
 * Costuras da onda 0 dos níveis (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T0.2): o que muda de lugar ou nasce para as ondas
 * seguintes. Modo demo, sem rede e sem modelo.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { arquivoDeSegredo } from "../src/agent/permissions.js";
import { Conversa } from "../src/conversa/conversa.js";
import { startServer, type RunningServer } from "../src/server/server.js";
import { createSnapshot, diffSnapshot } from "../src/workbench/git-snapshot.js";

type Call = (method: string, url: string, body?: unknown) => Promise<{ status: number; body: any }>;

async function comServidor(f: (h: { call: Call; srv: RunningServer; novo: (modo: "conversa" | "bancadas") => Promise<string> }) => Promise<void>) {
  const raiz = mkdtempSync(join(tmpdir(), "armes-costuras-"));
  const srv = await startServer({ port: 0, dbPath: ":memory:", mode: "demo", projectsDir: join(raiz, "projetos"), dataDir: join(raiz, "dados") });
  const call: Call = async (method, url, body) => {
    const r = await fetch(`http://127.0.0.1:${srv.port}${url}`, { method, ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: await r.json() };
  };
  const novo = async (modo: "conversa" | "bancadas") => {
    const r = await call("POST", "/api/projects", { name: `Costura ${modo}`, kind: "web", modo });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.id as string;
  };
  try {
    await f({ call, srv, novo });
  } finally {
    await srv.close();
    rmSync(raiz, { recursive: true, force: true });
  }
}

test("arquivoDeSegredo: reconhece com barra invertida, maiúscula e nas formas que o Windows abre", () => {
  for (const p of [
    ".env", ".env.local", ".env.production", "app/.env", "app\\.env", "APP\\.ENV", ".Env.Local", "app\\config\\.ENV.LOCAL",
    "chaves/ID_RSA", "chaves\\servidor.PEM", ".npmrc", "home\\.aws\\credentials", ".ssh/config", "credentials.json",
    ".env::$DATA", ".env ", "app\\.env.", "app/.env. .",
  ])
    assert.equal(arquivoDeSegredo(p), true, `deveria ser segredo: ${JSON.stringify(p)}`);
});

test("arquivoDeSegredo: libera só os modelos de .env, e não a pasta de segredo em volta deles", () => {
  for (const p of [".env.example", ".env.sample", ".env.template", "app/.env.example", "app\\.env.sample", "app\\.ENV.Template", "src/env.ts", "docs/environment.md", "README.md"])
    assert.equal(arquivoDeSegredo(p), false, `não é segredo: ${JSON.stringify(p)}`);
  for (const p of [".env.example.local", ".env.examples", ".env.example/.env", ".ssh/.env.example", ".aws\\.env.sample", ".env.example/id_rsa"])
    assert.equal(arquivoDeSegredo(p), true, `continua segredo: ${JSON.stringify(p)}`);
});

test("diffSnapshot: dois ao mesmo tempo no mesmo milissegundo não dividem o índice", async () => {
  const d = mkdtempSync(join(tmpdir(), "armes-costuras-snap-"));
  const agora = Date.now;
  try {
    writeFileSync(join(d, "a.txt"), "um\n");
    const s = await createSnapshot(d, "antes");
    assert.ok(s.ok, JSON.stringify(s));
    writeFileSync(join(d, "a.txt"), "dois\n");
    writeFileSync(join(d, "b.txt"), "novo\n");
    const parado = agora();
    Date.now = () => parado;
    const r = await Promise.all([1, 2, 3, 4].map(() => diffSnapshot(d, s.id)));
    for (const x of r) {
      assert.ok(x.ok, JSON.stringify(x));
      assert.deepEqual(x.files.map((f) => [f.status, f.path]), [["modified", "a.txt"], ["added", "b.txt"]]);
      assert.match(x.patch, /\+dois/);
    }
    assert.deepEqual(readdirSync(join(d, ".armes", "snapshots.git")).filter((n) => n.startsWith("index.diff-")), [], "o índice temporário sai no fim");
  } finally {
    Date.now = agora;
    rmSync(d, { recursive: true, force: true });
  }
});

test("rota de parar um especialista: 404 para o que não existe, 405 para outro método, 400 para id malformado", async () => {
  await comServidor(async ({ call, novo }) => {
    const id = await novo("conversa");
    // sem conversa aberta e, depois de abrir (a árvore abre), com ela
    for (const _ of [1, 2]) {
      const r = await call("POST", `/api/projects/${id}/agentes/nao-existe/parar`);
      assert.equal(r.status, 404);
      assert.equal(r.body.error, "esse agente não está rodando");
      assert.equal((await call("GET", `/api/projects/${id}/delegacoes`)).status, 200);
    }
    const semProjeto = await call("POST", "/api/projects/nao-existe/agentes/x/parar");
    assert.equal(semProjeto.status, 404);
    assert.equal(semProjeto.body.error, "projeto não encontrado");
    const metodo = await call("GET", `/api/projects/${id}/agentes/x/parar`);
    assert.equal(metodo.status, 405);
    assert.equal(metodo.body.error, "método não permitido (use POST)");
    const torto = await call("POST", `/api/projects/${id}/agentes/%E0%A4%A/parar`);
    assert.equal(torto.status, 400);
    assert.equal(torto.body.error, "id inválido");
  });
});

test("rota das delegações: responde nos dois modos e recusa projeto e método errados", async () => {
  await comServidor(async ({ call, novo }) => {
    const conversa = await call("GET", `/api/projects/${await novo("conversa")}/delegacoes?limite=5`);
    assert.equal(conversa.status, 200);
    assert.equal(conversa.body.modo, "conversa");
    assert.deepEqual(conversa.body.arvore, []);
    assert.ok(conversa.body.estado, "com o estado do chat");
    const bancadas = await novo("bancadas");
    const antigo = await call("GET", `/api/projects/${bancadas}/delegacoes`);
    assert.equal(antigo.status, 200);
    assert.equal(antigo.body.modo, "bancadas");
    assert.equal(antigo.body.estado, undefined, "o fluxo antigo não abre conversa");
    assert.equal((await call("GET", "/api/projects/nao-existe/delegacoes")).status, 404);
    const metodo = await call("POST", `/api/projects/${bancadas}/delegacoes`, {});
    assert.equal(metodo.status, 405);
    assert.equal(metodo.body.error, "método não permitido (use GET)");
  });
});

test("fechar o servidor fecha cada conversa aberta, uma vez", async (t) => {
  const fechar = t.mock.method(Conversa.prototype, "fechar");
  await comServidor(async ({ call, novo }) => {
    for (const id of [await novo("conversa"), await novo("conversa")]) await call("GET", `/api/projects/${id}/delegacoes`);
    await novo("conversa"); // nunca aberta: não há o que fechar
    assert.equal(fechar.mock.callCount(), 0);
  });
  assert.equal(fechar.mock.callCount(), 2);
});
