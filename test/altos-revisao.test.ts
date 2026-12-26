/**
 * Os defeitos altos da revisão da implementação (docs/REVISAO-IMPLEMENTACAO-FLUXO.md, "Altos").
 * Cada teste entra pela porta que o app usa (create, send, stop, rota HTTP) e usa roteiros (US$ 0).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { Ajustes } from "../src/ajustes/index.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { Llm } from "../src/core/llm.js";
import { classificarComando } from "../src/core/loop/comando.js";
import { Store } from "../src/core/store.js";
import { ProjectManager } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { startServer } from "../src/server/server.js";
import { relatorioCustos } from "../src/tecnicas/custos.js";

const novo = () => {
  const raiz = mkdtempSync(join(tmpdir(), "armes-altos-"));
  const cfg = loadConfig();
  const projects = new ProjectStore(":memory:");
  const ajustes = new Ajustes({ cfg, dataDir: raiz, dbPath: ":memory:" });
  const m = new ProjectManager({ cfg, store: new Store(":memory:"), projects, makeLlm: (c) => new Llm(c ?? cfg, "demo"), projectsDir: join(raiz, "projetos"), agentesDir: resolve(ROOT, "agentes"), ajustes });
  return { m, ajustes };
};
const git = (dir: string, ...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8" });

async function comServidor(f: (o: { base: string; call: (metodo: string, url: string, body?: unknown) => Promise<{ status: number; body: any }>; raiz: string }) => Promise<void>) {
  const raiz = mkdtempSync(join(tmpdir(), "armes-altos-srv-"));
  const srv = await startServer({ port: 0, dbPath: ":memory:", mode: "demo", projectsDir: join(raiz, "projetos") });
  const base = `http://127.0.0.1:${srv.port}`;
  try {
    await f({
      base,
      raiz,
      call: async (method, url, body) => {
        const r = await fetch(base + url, { method, ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
        return { status: r.status, body: await r.json() };
      },
    });
  } finally {
    await srv.close();
  }
}

// ---------------------------------------------------------------- segurança e perda de dados

test("painel Git: pasta não confiada não roda programa da configuração dela, e as ações recusam até confiar", async () => {
  await comServidor(async ({ call, raiz }) => {
    const pasta = join(raiz, "de-fora");
    mkdirSync(pasta);
    git(pasta, "init", "-q");
    writeFileSync(join(pasta, "a.txt"), "a");
    const marca = join(raiz, "rodou.txt").replace(/\\/g, "/");
    const gancho = join(raiz, "gancho.sh");
    writeFileSync(gancho, `#!/bin/sh\necho x > "${marca}"\n`, { mode: 0o755 });
    git(pasta, "config", "core.fsmonitor", gancho.replace(/\\/g, "/"));
    const aberto = await call("POST", "/api/projects/open-folder", { dir: pasta });
    assert.ok(aberto.status < 300, JSON.stringify(aberto.body));
    const id = aberto.body.id ?? aberto.body.project.id;
    const st = await call("GET", `/api/projects/${id}/git/status`);
    assert.equal(st.status, 200);
    assert.equal(st.body.precisaConfiar, true);
    assert.equal((await call("POST", `/api/projects/${id}/git/commit`, { message: "x", stageAll: true })).status, 409);
    await call("POST", `/api/projects/${id}/confiar`, {});
    const ok = await call("GET", `/api/projects/${id}/git/status`);
    assert.equal(ok.body.isRepo, true);
    assert.equal(existsSync(marca), false, "nem depois de confiar o painel roda o programa");
  });
});

test("painel Git: commit de um arquivo não leva o que já estava preparado; trocar de branch recusa com trabalho rodando", async () => {
  await comServidor(async ({ call, raiz }) => {
    const { body } = await call("POST", "/api/projects", { name: "Git", kind: "web", summary: "x", permissionMode: "autonomous" });
    const id = body.id ?? body.project.id;
    const dir = join(raiz, "projetos", body.slug ?? body.project.slug);
    await call("POST", `/api/projects/${id}/git/init`, {});
    git(dir, "config", "user.name", "Teste");
    git(dir, "config", "user.email", "teste@armes.local");
    writeFileSync(join(dir, ".env"), "SEGREDO=1\n");
    writeFileSync(join(dir, "a.txt"), "a\n");
    git(dir, "add", "-f", ".env");
    const c = await call("POST", `/api/projects/${id}/git/commit`, { message: "só o a", files: ["a.txt"] });
    assert.equal(c.status, 200, JSON.stringify(c.body));
    assert.deepEqual(git(dir, "show", "--name-only", "--format=", "HEAD").trim().split("\n"), ["a.txt"]);
    assert.match(git(dir, "diff", "--cached", "--name-only"), /\.env/, "o que estava preparado continua preparado");
    await call("POST", `/api/projects/${id}/messages`, { text: "crie a pagina inicial em index.html" });
    assert.equal((await call("POST", `/api/projects/${id}/git/branch`, { name: "outra", create: true })).status, 409);
    await call("POST", `/api/projects/${id}/stop`, {});
    // parar é assíncrono: só fecha o servidor depois de a conversa largar o banco
    for (let i = 0, rodando = true; rodando && i < 200; i++) {
      await new Promise((ok) => setTimeout(ok, 25));
      rodando = (await call("GET", `/api/projects/${id}`)).body.conversa.ocupada;
    }
  });
});

test("a mesma pasta não vira dois projetos, nem com outra grafia", async () => {
  const t = novo();
  const pasta = mkdtempSync(join(tmpdir(), "armes-mesma-"));
  const p = await t.m.openFolder({ dir: pasta } as never);
  await assert.rejects(() => t.m.openFolder({ dir: join(pasta, "x", "..") } as never), /já é do projeto/);
  const interno = t.m.create({ name: "Loja", kind: "web" });
  await assert.rejects(() => t.m.openFolder({ dir: t.m.dirOfId(interno.id) } as never), /já é do projeto/);
  assert.ok(p);
});

// ---------------------------------------------------------------- verificação

test("comando que só cita o teste, engole o erro ou não roda teste nenhum não vale como prova", () => {
  const r = (command: string, saida: string) => classificarComando("bash", { command }, saida);
  assert.equal(r("echo npm test", "npm test\n[exit 0]").verificacao, false);
  assert.equal(r("npm test || true", "Error: quebrou\n[exit 0]").resultado === "passou", false);
  assert.equal(r("npm test", "# tests 0\n# pass 0\n# fail 0\n[exit 0]").resultado, "incerto");
  assert.equal(r("npm test", "# tests 3\n# pass 3\n# fail 0\n[exit 0]").resultado, "passou");
});

test("medição: a conversa com o chefe entra no custo sem virar entrega nem perda", async () => {
  const t = novo();
  const pid = t.m.create({ name: "Loja", kind: "web" }).id;
  t.m.send(pid, "oi, quanto falta?");
  let rel = relatorioCustos(t.ajustes.metricas, { projeto: pid });
  for (let i = 0; !(rel.execucoes > 0) && i < 400; i++) {
    await new Promise((ok) => setTimeout(ok, 25));
    rel = relatorioCustos(t.ajustes.metricas, { projeto: pid });
  }
  assert.ok(rel.totalUsd > 0);
  assert.equal(rel.totalUsd, t.m.view(pid).cost.total, "igual ao que a tela mostra");
  assert.equal(rel.entregas, 0);
  assert.equal(rel.execucoesSemEntrega.length, 0);
});
