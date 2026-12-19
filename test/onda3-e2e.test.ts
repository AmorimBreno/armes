import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { startServer } from "../src/server/server.js";

/**
 * Onda 3 — Testes integrados ponta a ponta sobre o servidor HTTP e ProjectManager (US$ 0):
 * - CHEF-22 + DESC-15: abrir pasta existente em modo somente leitura, sem tocar .git nem criar README,
 *   reconhecimento determinístico (< 100 linhas), confirmação de confiança e exclusão preservando a pasta.
 * - CONT-14 + ECON-16 + ECON-21: observações com redação de segredos e filtro de sensíveis,
 *   sincronização e rejeição definitiva de lições, e inventário periódico (stocktake) somente leitura.
 * - CONT-17 + CONT-18: consultas ao mapa de código TypeScript nativo via HTTP.
 */

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

async function reqJson(port: number, method: string, path: string, body?: unknown) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as any;
  return { status: res.status, data };
}

test("Onda 3 E2E (CHEF-22 + DESC-15): abrir pasta existente, confiar e excluir preservando pasta do usuário", async () => {
  const root = mkdtempSync(join(tmpdir(), "armes-o3-open-"));
  const projectsDir = join(root, "projetos");
  const dataDir = join(root, "dados");
  const repoDir = join(root, "repo-existente");
  mkdirSync(join(repoDir, "src"), { recursive: true });
  mkdirSync(dataDir, { recursive: true });

  writeFileSync(
    join(repoDir, "package.json"),
    JSON.stringify(
      {
        name: "portal-cliente",
        version: "1.0.0",
        scripts: { test: "node --test", build: "tsc" },
        dependencies: { react: "^18.2.0" },
      },
      null,
      2,
    ),
    "utf8",
  );
  writeFileSync(join(repoDir, ".gitignore"), "node_modules/\n", "utf8");
  writeFileSync(join(repoDir, "src", "app.ts"), "export function ola(nome: string) { return `Olá, ${nome}`; }\n", "utf8");

  git(repoDir, ["init"]);
  git(repoDir, ["config", "user.name", "Teste Armes"]);
  git(repoDir, ["config", "user.email", "teste@armes.local"]);
  git(repoDir, ["add", "."]);
  git(repoDir, ["commit", "-m", "commit inicial"]);
  const headBefore = git(repoDir, ["rev-parse", "HEAD"]);

  const srv = await startServer({
    port: 0,
    dbPath: ":memory:",
    mode: "demo",
    projectsDir,
    dataDir,
  });

  try {
    // 1. Abrir pasta existente
    const opened = await reqJson(srv.port, "POST", "/api/projects/open-folder", { dir: repoDir });
    assert.equal(opened.status, 201, `esperava 201, veio ${opened.status}: ${JSON.stringify(opened.data)}`);
    assert.equal(opened.data.ok, true);
    const proj = opened.data.project;
    assert.equal(resolve(proj.pastaExterna), resolve(repoDir));
    assert.equal(proj.pastaConfiavel, false, "pasta externa deve nascer em modo somente leitura");

    // Nunca cria README.md na pasta existente
    assert.equal(existsSync(join(repoDir, "README.md")), false, "CHEF-22: nunca criar README.md em pasta existente");

    // .git intacto (HEAD e índice sem alterações)
    assert.equal(git(repoDir, ["rev-parse", "HEAD"]), headBefore, "HEAD do .git do usuário não pode mudar");
    assert.equal(git(repoDir, ["diff", "--cached", "--name-only"]), "", "índice staged do .git do usuário não pode mudar");

    // .gitignore preservou o conteúdo anterior e adicionou .armes/ e .scratch/
    const gi = readFileSync(join(repoDir, ".gitignore"), "utf8");
    assert.ok(gi.includes("node_modules/"), ".gitignore original deve ser preservado");
    assert.ok(gi.includes(".armes/"), ".armes/ deve estar no .gitignore");
    assert.ok(gi.includes(".scratch/"), ".scratch/ deve estar no .gitignore");

    // Cartão de confirmação de confiança está aberto nas mensagens
    const trustMsg = (proj.messages as any[]).find((m) => m.ask?.ref === "confiar-pasta");
    assert.ok(trustMsg, "deve existir cartão de confirmação de confiança");
    assert.equal(trustMsg.ask.picked, null);

    // 2. Reconhecimento determinístico F0 (< 100 linhas, idêntico entre chamadas)
    const rec1 = await reqJson(srv.port, "GET", `/api/projects/${proj.id}/reconhecimento`);
    const rec2 = await reqJson(srv.port, "GET", `/api/projects/${proj.id}/reconhecimento`);
    assert.equal(rec1.status, 200);
    assert.equal(rec1.data.ok, true);
    assert.equal(rec1.data.markdown, rec2.data.markdown, "reconhecimento F0 deve ser byte-idêntico entre execuções");
    const lines = String(rec1.data.markdown).split(/\r?\n/);
    assert.ok(lines.length < 100, `reconhecimento passou de 100 linhas (${lines.length})`);
    assert.ok(rec1.data.reconhecimento.manifestos.includes("package.json"));

    // Observação inicial de abertura registrada
    const obs = await reqJson(srv.port, "GET", `/api/projects/${proj.id}/observacoes`);
    assert.equal(obs.status, 200);
    assert.ok(obs.data.observacoes.some((o: any) => o.tipo === "discovery" && o.chave === "abertura-pasta-existente"));

    // 3. Confirmar confiança
    const conf = await reqJson(srv.port, "POST", `/api/projects/${proj.id}/confiar`, {});
    assert.equal(conf.status, 200);
    assert.equal(conf.data.ok, true);
    assert.equal(conf.data.pastaConfiavel, true);
    assert.equal(conf.data.planoCriado, true);
    assert.equal(existsSync(join(repoDir, "plano", "projeto.md")), true, "plano/projeto.md deve ser criado ao confirmar confiança");
    const trustAfter = (conf.data.project.messages as any[]).find((m) => m.ask?.ref === "confiar-pasta");
    assert.equal(trustAfter.ask.picked, "Confiar nesta pasta");

    // 4. Excluir projeto do Armes NUNCA apaga a pasta externa do usuário
    const del = await reqJson(srv.port, "POST", `/api/projects/${proj.id}/excluir`, { confirmar: proj.name });
    assert.equal(del.status, 200, `excluir pasta externa deveria retornar 200, veio ${del.status}: ${JSON.stringify(del.data)}`);
    assert.equal(del.data.ok, true);
    assert.equal(del.data.pastaPreservada, true);
    assert.equal(existsSync(repoDir), true, "CHEF-22: pasta externa do usuário DEVE continuar intacta no disco");
    assert.equal(existsSync(join(repoDir, "src", "app.ts")), true, "arquivos da pasta externa preservados");

    const listAfter = await reqJson(srv.port, "GET", "/api/projects");
    assert.equal(listAfter.data.some((p: any) => p.id === proj.id), false, "projeto removido do banco do Armes");
  } finally {
    await srv.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("Onda 3 E2E (CONT-14 + ECON-16 + ECON-21): observações redigidas, lições com rejeição definitiva e stocktake", async () => {
  const root = mkdtempSync(join(tmpdir(), "armes-o3-mem-"));
  const projectsDir = join(root, "projetos");
  const dataDir = join(root, "dados");
  mkdirSync(dataDir, { recursive: true });

  const srv = await startServer({
    port: 0,
    dbPath: ":memory:",
    mode: "demo",
    projectsDir,
    dataDir,
  });

  try {
    const created = await reqJson(srv.port, "POST", "/api/projects", {
      name: "Projeto Observacoes",
      kind: "web",
      summary: "Teste de observações, lições e stocktake",
    });
    assert.equal(created.status, 201);
    const pid = created.data.id as string;

    // Registrar 3 sinais recorrentes de correção do usuário (com segredo plantado para validar redação)
    for (let i = 0; i < 3; i++) {
      srv.projects.observacoes.registrar({
        projectId: pid,
        tipo: "correcao_usuario",
        bancada: "front-end",
        chave: "contraste-botao-primario",
        titulo: "Ajuste pedido no contraste do botão",
        fatos: `Usuário pediu contraste maior; token sk-live-secret1234567890abcdef não deve vazar (rodada ${i + 1})`,
      });
    }
    // Registrar 1 observação sensível (ex.: arquivo .env)
    srv.projects.observacoes.registrar({
      projectId: pid,
      tipo: "sensivel",
      chave: "segredo-env",
      titulo: "Leitura de .env",
      fatos: "Arquivo .env encontrado",
      arquivos: [".env"],
    });

    // Listagem padrão exclui sensíveis e redige segredos
    const obsDefault = await reqJson(srv.port, "GET", `/api/projects/${pid}/observacoes`);
    assert.equal(obsDefault.status, 200);
    assert.equal(obsDefault.data.observacoes.some((o: any) => o.chave === "segredo-env"), false, "observação sensível oculta por padrão");
    const corr = obsDefault.data.observacoes.find((o: any) => o.chave === "contraste-botao-primario");
    assert.ok(corr, "observação de correção deve existir");
    assert.equal(corr.recorrencia, 3, "deduplicação deve acumular recorrencia = 3");
    assert.equal(String(corr.fatos).includes("sk-live-secret1234567890abcdef"), false, "segredo não pode vazar nas observações");

    // Com ?incluirSensiveis=1 aparece
    const obsAll = await reqJson(srv.port, "GET", `/api/projects/${pid}/observacoes?incluirSensiveis=1`);
    assert.equal(obsAll.data.observacoes.some((o: any) => o.chave === "segredo-env"), true);

    // ECON-16: sincronizar lições gera 1 proposta pendente (>= 3 ocorrências)
    const sync1 = await reqJson(srv.port, "POST", "/api/tecnicas/licoes/sincronizar", {});
    assert.equal(sync1.status, 200);
    assert.equal(sync1.data.ok, true);
    assert.ok(sync1.data.criadas.length >= 1, "deve criar proposta para sinal recorrente >= 3");

    const lista1 = await reqJson(srv.port, "GET", "/api/tecnicas/licoes");
    assert.equal(lista1.status, 200);
    const prop = lista1.data.licoes.find((l: any) => l.chave === "contraste-botao-primario");
    assert.ok(prop, "proposta deve estar listada em /api/tecnicas/licoes");
    assert.equal(prop.status, "pendente");

    // Rejeitar a proposta
    const rej = await reqJson(srv.port, "POST", `/api/tecnicas/licoes/${encodeURIComponent(prop.id)}/decidir`, {
      decisao: "rejeitar",
      motivo: "específico deste projeto",
    });
    assert.equal(rej.status, 200);
    assert.equal(rej.data.licao.status, "rejeitada");

    // Sincronizar de novo nunca recria chave rejeitada
    const sync2 = await reqJson(srv.port, "POST", "/api/tecnicas/licoes/sincronizar", {});
    assert.equal(sync2.status, 200);
    assert.equal(sync2.data.criadas.length, 0, "chave rejeitada nunca volta a ser proposta");

    // ECON-21: stocktake somente leitura cobre todas as técnicas e nunca aposenta quem tem 0 amostras
    const st = await reqJson(srv.port, "GET", "/api/tecnicas/stocktake");
    assert.equal(st.status, 200);
    assert.equal(st.data.ok, true);
    const itens = st.data.relatorio.itens as any[];
    assert.ok(itens.length >= 9, "stocktake deve listar as técnicas registradas");
    for (const it of itens) {
      if (it.amostras === 0) {
        assert.equal(it.veredito, "nao_medido", `técnica ${it.id} com 0 amostras nunca pode receber veredito ${it.veredito}`);
      }
    }
    for (const idMedir of ["memoria-busca", "mapa-codigo", "prova-vermelho", "licoes-automaticas"]) {
      const found = itens.find((it) => it.id === idMedir);
      assert.ok(found, `técnica ${idMedir} deve aparecer no stocktake`);
      assert.equal(found.ativa, false);
      assert.equal(found.veredito, "nao_medido");
    }
  } finally {
    await srv.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("Onda 3 E2E (CONT-17 + CONT-18): consultas ao mapa de código TypeScript nativo via HTTP", async () => {
  const root = mkdtempSync(join(tmpdir(), "armes-o3-mapa-"));
  const projectsDir = join(root, "projetos");
  const dataDir = join(root, "dados");
  mkdirSync(dataDir, { recursive: true });

  const srv = await startServer({
    port: 0,
    dbPath: ":memory:",
    mode: "demo",
    projectsDir,
    dataDir,
  });

  try {
    const created = await reqJson(srv.port, "POST", "/api/projects", {
      name: "Projeto Mapa TS",
      kind: "web",
      summary: "Teste do mapa de código nativo",
    });
    assert.equal(created.status, 201);
    const pid = created.data.id as string;
    const slug = created.data.slug as string;
    const projDir = join(projectsDir, slug);
    mkdirSync(join(projDir, "src"), { recursive: true });

    writeFileSync(
      join(projDir, "src", "calc.ts"),
      "export function somarValores(a: number, b: number): number {\n  return a + b;\n}\n",
      "utf8",
    );
    writeFileSync(
      join(projDir, "src", "app.ts"),
      'import { somarValores } from "./calc.js";\nexport const total = somarValores(2, 3);\n',
      "utf8",
    );

    const esboco = await reqJson(srv.port, "GET", `/api/projects/${pid}/mapa?acao=esboco`);
    assert.equal(esboco.status, 200);
    assert.ok(esboco.data.itens.some((i: any) => i.nome === "somarValores"));

    const defOk = await reqJson(srv.port, "GET", `/api/projects/${pid}/mapa?acao=def&alvo=somarValores`);
    assert.equal(defOk.status, 200);
    assert.ok(defOk.data.itens.length >= 1);
    assert.ok(String(defOk.data.texto).includes("src/calc.ts:1"));

    const defMiss = await reqJson(srv.port, "GET", `/api/projects/${pid}/mapa?acao=def&alvo=SimboloInexistenteXYZ`);
    assert.equal(defMiss.status, 200);
    assert.equal(defMiss.data.texto, "desconhecido", "símbolo ausente deve responder desconhecido");

    const usos = await reqJson(srv.port, "GET", `/api/projects/${pid}/mapa?acao=quem_usa&alvo=somarValores`);
    assert.equal(usos.status, 200);
    assert.ok(usos.data.itens.some((u: any) => String(u.arquivo).includes("src/app.ts")));

    const afetados = await reqJson(srv.port, "GET", `/api/projects/${pid}/mapa?acao=afetados&alvo=src/calc.ts`);
    assert.equal(afetados.status, 200);
    assert.ok(afetados.data.arquivos.includes("src/app.ts"));

    const resumo = await reqJson(srv.port, "GET", `/api/projects/${pid}/mapa?acao=resumo`);
    assert.equal(resumo.status, 200);
    assert.ok(typeof resumo.data.resumo === "string" && resumo.data.resumo.length <= 1500);
  } finally {
    await srv.close();
    rmSync(root, { recursive: true, force: true });
  }
});
