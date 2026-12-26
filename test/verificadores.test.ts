import assert from "node:assert/strict";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/agent/permissions.js";
import { Ajustes } from "../src/ajustes/index.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { ProjectFileError, safeResolve } from "../src/projects/files.js";
import { ProjectManager } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { abrirOuRecuperarBanco, isJsonType, providerEnv, startServer } from "../src/server/server.js";

/**
 * Regressões dos dois verificadores independentes (relatório de 2026-12-09): um teste por item. Tudo no modo demo ou
 * com roteiro : nenhuma chamada paga, nenhum servidor sem `mode: "demo"`, nenhum banco real.
 */

const tmp = (p = "armes-verif-") => mkdtempSync(join(tmpdir(), p));

function setup() {
  const dataDir = tmp();
  const cfg = loadConfig();
  const aj = new Ajustes({ cfg, dataDir, dbPath: ":memory:" });
  const m = new ProjectManager({
    cfg,
    store: new Store(":memory:"),
    projects: new ProjectStore(":memory:"),
    makeLlm: (c) => new Llm(c ?? cfg, "demo"),
    projectsDir: join(dataDir, "projetos"),
    audit: new AuditLog(),
    ajustes: aj,
  });
  return { m, aj, dataDir };
}


// ---------------------------------------------------------------- M1 e (m): leitura de arquivos do projeto

test("M1: /file, /asset e /tree recusam .ARMES, .Armes., sub/.GIT sem diferenciar maiúsculas", () => {
  const d = tmp();
  try {
    mkdirSync(join(d, ".armes"), { recursive: true });
    writeFileSync(join(d, ".armes", "interno.txt"), "x");
    mkdirSync(join(d, "sub", ".git"), { recursive: true });
    writeFileSync(join(d, "sub", ".git", "config"), "x");
    for (const p of [".ARMES/interno.txt", ".Armes/interno.txt", ".armes./interno.txt", "sub/.GIT/config", "sub/.Git /config", "NODE_MODULES/x"]) {
      assert.throws(() => safeResolve(d, p), (e: any) => e instanceof ProjectFileError && e.status === 403, p);
    }
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("(m): arquivo com link físico (nlink > 1) não é servido por /file nem /asset", () => {
  const d = tmp();
  const fora = tmp();
  try {
    writeFileSync(join(fora, "segredo.png"), "SEGREDO");
    linkSync(join(fora, "segredo.png"), join(d, "foto.png"));
    assert.throws(() => safeResolve(d, "foto.png"), (e: any) => e.status === 403 && /link físico/.test(e.message));
    writeFileSync(join(d, "normal.png"), "ok");
    assert.equal(safeResolve(d, "normal.png").rel, "normal.png");
  } finally {
    rmSync(d, { recursive: true, force: true });
    rmSync(fora, { recursive: true, force: true });
  }
});

test("(g): chat global casa projeto por palavra inteira, pede para escolher se ambíguo e diz 'projeto não encontrado'", async () => {
  const { m } = setup();
  m.create({ name: "App", kind: "web" });
  m.create({ name: "Loja", kind: "web" });
  const g = m.global;
  assert.equal(g.acharProjeto("aplicativo"), undefined, "'App' não casa dentro de 'aplicativo'");
  assert.equal(g.acharProjeto("loja")?.name, "Loja");
  const resp = async (t: string) => {
    g.send(t);
    for (let i = 0; i < 200 && g.isBusy; i++) await new Promise((ok) => setTimeout(ok, 10));
    return g.messages().at(-1)!.t;
  };
  assert.doesNotMatch(await resp("como vai o aplicativo de vendas?"), /Chefe do App|App responde/);
  assert.match(await resp("como está o projeto Inexistente?"), /[Pp]rojeto não encontrado/);
  m.create({ name: "Loja Norte", kind: "web" });
  m.create({ name: "Loja Sul", kind: "web" });
  assert.equal(g.acharProjeto("norte")?.name, "Loja Norte");
  assert.match(await resp("como está a Loja Norte e a Loja Sul?"), /Mais de um projeto/);
});

test("(j): projeto arquivado nunca aparece como 'running'", async () => {
  const { m } = setup();
  const p = m.create({ name: "Arq", kind: "web" });
  m.send(p.id, "oi");
  m.archive(p.id);
  assert.equal(m.view(p.id).status, "archived");
  assert.equal(m.list(true).find((x) => x.id === p.id)!.status, "archived");
});

// ---------------------------------------------------------------- servidor: M3, M4, M5, (e), (h), (i)

function raw(port: number, method: string, path: string, headers: Record<string, string> = {}, body?: string): Promise<{ status: number; ct: string; body: string }> {
  return new Promise((ok, fail) => {
    const req = request({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      let b = "";
      res.on("data", (c) => (b += c));
      res.on("end", () => ok({ status: res.statusCode ?? 0, ct: String(res.headers["content-type"] ?? ""), body: b }));
    });
    req.on("error", fail);
    if (body) req.write(body);
    req.end();
  });
}

test("servidor (sem token): Host inválido 403 (DNS rebinding), /api inexistente 404 JSON, content-type exato, lista de projetos sem caminho", async () => {
  const dir = tmp();
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", projectsDir: join(dir, "projetos") });
  try {
    const port = srv.port;
    assert.equal((await raw(port, "GET", "/api/health", { host: "evil.example:" + port })).status, 403);
    assert.equal((await raw(port, "GET", "/api/health", { host: `localhost:${port}` })).status, 200);
    assert.equal((await raw(port, "GET", "/api/health", { host: `localhost:${port}`, origin: `http://evil.example:${port}` })).status, 403);
    const nada = await raw(port, "GET", "/api/nada");
    assert.equal(nada.status, 404);
    assert.match(nada.ct, /application\/json/);
    assert.equal((await raw(port, "GET", "/qualquer-pagina")).status, 404, "o núcleo não serve página nenhuma");
    const bad = await raw(port, "POST", "/api/projects", { "content-type": "application/jsonXX" }, JSON.stringify({ name: "x", kind: "web" }));
    assert.equal(bad.status, 415);
    const okp = await raw(port, "POST", "/api/projects", { "content-type": "application/json; charset=utf-8" }, JSON.stringify({ name: "x", kind: "web" }));
    assert.equal(okp.status, 201);
    assert.ok(!(await raw(port, "GET", "/api/projects")).body.includes(dir.replace(/\\/g, "\\\\")), "sem caminho absoluto");
  } finally {
    await srv.close();
  }
});

test("M3: com token, chaves de provedor herdadas do ambiente são ignoradas (hasKey coerente com o modo)", async () => {
  const env = providerEnv({ OPENROUTER_API_KEY: "sk-or-x", TAVILY_API_KEY: "t", ARMES_OPENROUTER_KEY: "y", PATH: "p" });
  assert.deepEqual(env, { PATH: "p" });
  const dir = tmp();
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", projectsDir: join(dir, "projetos"), coreToken: "tok-123" });
  try {
    const h = JSON.parse((await raw(srv.port, "GET", "/api/health")).body);
    assert.equal(h.mode, "demo");
    assert.equal(h.hasKey, false);
  } finally {
    await srv.close();
  }
  // core.cjs também tira as chaves do ambiente do filho
  const cjs = readFileSync(resolve(ROOT, "desktop/src/core.cjs"), "utf8");
  assert.match(cjs, /OPENROUTER_API_KEY/);
  assert.match(cjs, /TAVILY_API_KEY/);
});

test("M5: banco corrompido não derruba a subida: vai para .corrompido-<ts> e o aviso sai em /api/health", async () => {
  const dir = tmp();
  const db = join(dir, "armes.db");
  writeFileSync(db, "isto não é um banco sqlite ".repeat(200));
  const srv = await startServer({ port: 0, dbPath: db, mode: "demo", projectsDir: join(dir, "projetos") });
  try {
    const h = JSON.parse((await raw(srv.port, "GET", "/api/health")).body);
    assert.equal(h.ok, true);
    assert.ok(h.avisos.some((x: string) => /corrompido/.test(x)));
    assert.ok(existsSync(db));
  } finally {
    await srv.close();
  }
  assert.equal(abrirOuRecuperarBanco(db), undefined, "o banco novo é legível");
  assert.equal(isJsonType("application/jsonXX"), false);
  assert.equal(isJsonType("Application/JSON; charset=utf-8"), true);
});
