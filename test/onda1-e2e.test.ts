import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { startServer } from "../src/server/server.js";

/**
 * ECON-23 + Multiplataforma + Painel Git Fase 1 (US$ 0):
 * Testa de ponta a ponta todas as rotas HTTP da Onda 1 no servidor real em modo demo,
 * sem gastar nenhuma chamada paga de LLM.
 */

function mkJsonCall(base: string) {
  return async (method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, {
      method,
      headers: body !== undefined ? { "content-type": "application/json" } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    return { status: r.status, body: parsed };
  };
}

test("Painel Git Fase 1 via HTTP: status, init, diff, branch, commit e isolamento total de .armes/", async () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-git-api-e2e-"));
  const srv = await startServer({
    port: 0,
    dbPath: join(dir, "armes.db"),
    dataDir: dir,
    projectsDir: join(dir, "projetos"),
    mode: "demo",
  });
  const base = `http://127.0.0.1:${srv.port}`;
  const call = mkJsonCall(base);

  try {
    const created = await call("POST", "/api/projects", {
      name: "Projeto Git",
      plataformas: ["web-desktop"],
      incluirProduto: true,
    });
    assert.equal(created.status, 201);
    const pid = created.body.id;
    const projDir = srv.projects.dirOfId(pid);

    // 1. Antes de init: isRepo = false
    const st0 = await call("GET", `/api/projects/${pid}/git/status`);
    assert.equal(st0.status, 200);
    assert.equal(st0.body.ok, true);
    assert.equal(st0.body.isRepo, false);

    // 2. Inicializa Git: é só aí que o .gitignore nasce
    assert.equal(existsSync(join(projDir, ".gitignore")), false);
    const init = await call("POST", `/api/projects/${pid}/git/init`, { initialBranch: "main" });
    assert.equal(init.status, 200);
    assert.equal(init.body.ok, true);

    // Configura identidade local só no repo temporário de teste
    execFileSync("git", ["config", "user.name", "Teste Armes"], { cwd: projDir, windowsHide: true });
    execFileSync("git", ["config", "user.email", "teste@armes.local"], { cwd: projDir, windowsHide: true });

    // Garante que .gitignore protege .armes/ e .scratch/
    const gi = readFileSync(join(projDir, ".gitignore"), "utf8");
    assert.match(gi, /\.armes\//);
    assert.match(gi, /\.scratch\//);
    assert.match(gi, /^\.env\*$/m, "e as senhas do projeto");

    // Cria um arquivo de projeto e um arquivo interno em .armes/ (que nunca deve entrar no git)
    mkdirSync(join(projDir, ".armes", "snapshots.git"), { recursive: true });
    writeFileSync(join(projDir, ".armes", "snapshots.git", "HEAD"), "ref: refs/heads/main\n");
    writeFileSync(join(projDir, "app.txt"), "versao 1\n");

    const st1 = await call("GET", `/api/projects/${pid}/git/status`);
    assert.equal(st1.status, 200);
    assert.equal(st1.body.isRepo, true);
    assert.ok(st1.body.untracked.includes("app.txt"));
    assert.ok(!st1.body.untracked.some((f: string) => f.startsWith(".armes")));

    // 3. Diff preview + bloqueio de travessia ../
    const diffOk = await call("GET", `/api/projects/${pid}/git/diff?path=app.txt`);
    assert.equal(diffOk.status, 200);
    assert.equal(diffOk.body.ok, true);
    assert.match(diffOk.body.diff, /versao 1/);

    const diffBad = await call("GET", `/api/projects/${pid}/git/diff?path=../fora.txt`);
    assert.equal(diffBad.status, 400);

    // 4. Commit com stageAll + validação de mensagem vazia
    const commitEmpty = await call("POST", `/api/projects/${pid}/git/commit`, { message: "   " });
    assert.equal(commitEmpty.status, 400);

    const commit1 = await call("POST", `/api/projects/${pid}/git/commit`, {
      message: "primeiro commit",
      stageAll: true,
    });
    assert.equal(commit1.status, 200);
    assert.equal(commit1.body.ok, true);
    assert.ok(commit1.body.hash);

    // 5. Branch: rejeita nome inválido, cria branch válida
    const brBad = await call("POST", `/api/projects/${pid}/git/branch`, { name: "bad..branch", create: true });
    assert.equal(brBad.status, 400);

    const brOk = await call("POST", `/api/projects/${pid}/git/branch`, { name: "feat/painel-git", create: true });
    assert.equal(brOk.status, 200);
    assert.equal(brOk.body.branch, "feat/painel-git");

    // 6. Status final: limpo, na nova branch, com histórico, sem .armes/ rastreado
    const st2 = await call("GET", `/api/projects/${pid}/git/status`);
    assert.equal(st2.status, 200);
    assert.equal(st2.body.branch, "feat/painel-git");
    assert.deepEqual(st2.body.staged, []);
    assert.deepEqual(st2.body.modified, []);
    assert.deepEqual(st2.body.untracked, []);
    assert.ok(st2.body.log.length >= 1);
    assert.equal(st2.body.log[0].subject, "primeiro commit");
    assert.ok(existsSync(join(projDir, ".armes", "snapshots.git", "HEAD")), "repo sombra intacto");
  } finally {
    await srv.close();
  }
});
