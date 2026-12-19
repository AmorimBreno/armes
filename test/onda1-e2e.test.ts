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

test("ECON-23: fluxo HTTP multiplataforma, Produto, verificação, decisões, autonomia, custos, retrabalho e ledger ECON-12", async () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-onda1-e2e-"));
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
    // 1. Criação multiplataforma (web-desktop + mobile -> Design System compartilhado + Produto primeiro)
    const c1 = await call("POST", "/api/projects", {
      name: "Carteira Multi",
      plataformas: ["web-desktop", "mobile"],
      incluirProduto: true,
      verificacao: "equilibrada",
      summary: "Controle financeiro pessoal para web e celular.",
    });
    assert.equal(c1.status, 201);
    const pid = c1.body.id;
    assert.deepEqual(c1.body.plataformas, ["web-desktop", "mobile"]);
    assert.equal(c1.body.designSystemCompartilhado, true);
    assert.equal(c1.body.verificacao, "equilibrada");
    assert.equal(c1.body.benches[0].id, "produto");
    assert.ok(c1.body.benches.some((b: any) => b.id === "front-end"));
    assert.ok(c1.body.benches.some((b: any) => b.id === "api"));
    assert.ok(c1.body.benches.some((b: any) => b.id === "publicacao"));

    // 2. Criação "ideia primeiro" (plataformas: []) -> só Produto -> evoluir para desktop + mobile
    const c2 = await call("POST", "/api/projects", {
      name: "Ideia Aberta",
      plataformas: [],
      incluirProduto: true,
    });
    assert.equal(c2.status, 201);
    const pid2 = c2.body.id;
    assert.deepEqual(c2.body.plataformas, []);
    assert.equal(c2.body.designSystemCompartilhado, false);
    assert.deepEqual(c2.body.benches.map((b: any) => b.id), ["produto"]);

    const evol = await call("PATCH", `/api/projects/${pid2}/plataformas`, {
      plataformas: ["desktop", "mobile"],
      motivo: "usuário decidiu ter app desktop e celular",
    });
    assert.equal(evol.status, 200);
    assert.deepEqual(evol.body.plataformas, ["desktop", "mobile"]);
    assert.equal(evol.body.designSystemCompartilhado, true);
    assert.ok(evol.body.benches.some((b: any) => b.id === "produto"));
    assert.ok(evol.body.benches.some((b: any) => b.id === "front-end"));
    assert.ok(evol.body.benches.some((b: any) => b.id === "publicacao"));

    // 3. Troca de nível de verificação (projeto e bancada) + validação
    const vBad = await call("PATCH", `/api/projects/${pid}/verificacao`, { nivel: "turbo" });
    assert.equal(vBad.status, 400);
    const vForte = await call("PATCH", `/api/projects/${pid}/verificacao`, { nivel: "forte" });
    assert.equal(vForte.status, 200);
    assert.equal(vForte.body.nivel, "forte");
    assert.equal(vForte.body.politica.rodadasCorrecao, 2);
    const vEcoBench = await call("PATCH", `/api/projects/${pid}/verificacao`, { nivel: "economica", bench: "api" });
    assert.equal(vEcoBench.status, 200);
    assert.equal(vEcoBench.body.nivel, "economica");

    // 4. Decisões e Suposições HTTP API (POST, GET com filtro, PATCH confirmar/rejeitar)
    const d1 = await call("POST", `/api/projects/${pid}/decisoes`, {
      tema: "autenticacao",
      texto: "Usar login por email e senha",
      tipo: "suposicao",
      mudaProduto: true,
      custoSeErrado: "alto",
    });
    assert.equal(d1.status, 201);
    assert.match(d1.body.id, /^D-\d{4}$/);

    const listAll = await call("GET", `/api/projects/${pid}/decisoes`);
    assert.equal(listAll.status, 200);
    assert.ok(listAll.body.decisoes.some((d: any) => d.id === d1.body.id));

    const upd = await call("PATCH", `/api/projects/${pid}/decisoes/${d1.body.id}`, {
      status: "rejeitada",
      revisada: true,
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.status, "rejeitada");
    assert.equal(upd.body.revisada, true);

    // 5. Autonomia pausar / retomar
    const aut1 = await call("POST", `/api/projects/${pid}/autonomia`, { pausado: true });
    assert.equal(aut1.status, 200);
    assert.equal(aut1.body.pausado, true);
    const viewPaused = await call("GET", `/api/projects/${pid}`);
    assert.equal(viewPaused.body.autonomia.pausado, true);

    const aut2 = await call("POST", `/api/projects/${pid}/autonomia`, { pausado: false });
    assert.equal(aut2.status, 200);
    assert.equal(aut2.body.pausado, false);

    // 6. Handoffs, Custos e Retrabalho HTTP API
    const hs = await call("GET", `/api/projects/${pid}/handoffs`);
    assert.equal(hs.status, 200);
    assert.ok(Array.isArray(hs.body.handoffs));

    const cust = await call("GET", `/api/projects/${pid}/custos`);
    assert.equal(cust.status, 200);
    assert.equal(typeof cust.body.resumo, "string");

    const ret = await call("GET", `/api/projects/${pid}/retrabalho`);
    assert.equal(ret.status, 200);
    assert.equal(typeof ret.body.kpiPrincipal.ajustesPedidos, "number");
    assert.equal(typeof ret.body.cargaUsuario.interacoesBloqueantes, "number");

    // 7. Reativar bancada nao_se_aplica
    const reat = await call("POST", `/api/projects/${pid}/benches/api/reativar`, {});
    assert.equal(reat.status, 200);
    assert.equal(reat.body.ok, true);

    // 8. ECON-12: tentar promover técnica embutida sem ledger completo -> 409
    const tecs = await call("GET", "/api/tecnicas");
    assert.equal(tecs.status, 200);
    const embutida = tecs.body.tecnicas.find((t: any) => t.origem === "embutida");
    if (embutida) {
      const prom = await call("PATCH", `/api/tecnicas/${encodeURIComponent(embutida.id)}`, {
        ativa: true,
        promover: true,
      });
      assert.equal(prom.status, 409);
      assert.match(prom.body.error, /ledger/i);
    }
  } finally {
    await srv.close();
  }
});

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

    // 2. Inicializa Git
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
