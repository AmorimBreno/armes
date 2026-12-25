import assert from "node:assert/strict";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { AuditLog } from "../src/agent/permissions.js";
import { Ajustes } from "../src/ajustes/index.js";
import { scriptDriver } from "../src/core/agent-driver.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { demoReply } from "../src/core/demo.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { taskLabel } from "../src/core/session.js";
import { Store } from "../src/core/store.js";
import { CONFIRMAR_MCP } from "../src/projects/bancada-config.js";
import { ProjectFileError, safeResolve } from "../src/projects/files.js";
import { emDolares } from "../src/core/dinheiro.js";
import { ProjectManager } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { abrirOuRecuperarBanco, isJsonType, providerEnv, startServer } from "../src/server/server.js";
import { validarCampos } from "../src/tecnicas/registry.js";
import { bancadaEmBranco } from "../src/workbench/biblioteca.js";

/**
 * Regressões dos dois verificadores independentes (relatório de 2026-12-09): um teste por item. Tudo no modo demo ou
 * com roteiro (scriptDriver): nenhuma chamada paga, nenhum servidor sem `mode: "demo"`, nenhum banco real.
 */

const BANCADAS = resolve(ROOT, "bancadas");
const ECO = resolve(ROOT, "test/fixtures/mcp-eco.mjs");
const tmp = (p = "armes-verif-") => mkdtempSync(join(tmpdir(), p));

function setup(o: { driver?: Parameters<typeof scriptDriver>[0] } = {}) {
  const dataDir = tmp();
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 60, maxSeconds: 600 };
  const aj = new Ajustes({ cfg, dataDir, dbPath: ":memory:", repoTecnicasDir: resolve(ROOT, "tecnicas"), eccDir: join(BANCADAS, "ecc") });
  const m = new ProjectManager({
    cfg,
    store: new Store(":memory:"),
    projects: new ProjectStore(":memory:"),
    makeLlm: (c) => new Llm(c ?? cfg, "demo"),
    projectsDir: join(dataDir, "projetos"),
    bancadasDir: BANCADAS,
    userBancadasDir: join(dataDir, "bancadas"),
    propostasFile: join(dataDir, "propostas.json"),
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
    ajustes: aj,
    ...(o.driver ? { toolDriver: () => scriptDriver(o.driver!) } : {}),
  });
  return { m, aj, dataDir };
}

function waitBench(m: ProjectManager, pid: string, bid: string, pred: (b: any) => boolean, ms = 60_000): Promise<any> {
  return new Promise((ok, fail) => {
    const t = setTimeout(() => (off(), fail(new Error("bancada não chegou ao estado"))), ms);
    const off = m.subscribe(pid, (e) => {
      if (e.type === "bench" && (e as any).bench.id === bid && pred((e as any).bench)) (clearTimeout(t), off(), ok((e as any).bench));
    });
  });
}
const errOf = async (fn: () => unknown) => {
  try {
    await fn();
  } catch (e) {
    return e as Error & { status: number };
  }
  throw new Error("não lançou erro");
};
const benchOf = (m: ProjectManager, pid: string, bid: string) => (m.view(pid).benches as any[]).find((b) => b.id === bid);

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

// ---------------------------------------------------------------- A1: corridas

test("A1: Parar ou arquivar durante o snapshot de antes cancela o início (nada roda num projeto arquivado)", async () => {
  const { m } = setup();
  const p = m.create({ name: "Corrida", kind: "web" });
  const ini = m.startBench(p.id, "api");
  m.stop(p.id); // chega enquanto o snapshot está sendo tirado
  const e = await errOf(() => ini);
  assert.equal(e.status, 409);
  assert.match(e.message, /parado antes de começar/);
  assert.equal(benchOf(m, p.id, "api").state, "idle");
  assert.equal((m as any).lives.get(p.id).benches.has("api"), false, "nenhuma sessão de bancada foi criada");

  const ini2 = m.startBench(p.id, "api");
  m.archive(p.id);
  const e2 = await errOf(() => ini2);
  assert.equal(e2.status, 409);
  assert.equal(benchOf(m, p.id, "api").state, "idle");
  assert.equal((m as any).lives.get(p.id).benches.has("api"), false);
});

test("A1: mensagem no chat durante a restauração é recusada (409)", async () => {
  const { m } = setup();
  const p = m.create({ name: "Restaura", kind: "web" });
  const dir = m.dirOf(p as any);
  const done = waitBench(m, p.id, "api", (b) => b.state === "done");
  await m.startBench(p.id, "api");
  await done;
  const snap = benchOf(m, p.id, "api").snapshots[0].id;
  writeFileSync(join(dir, "x.txt"), "x");
  const rest = m.restoreBench(p.id, "api", snap);
  const e = await errOf(() => m.send(p.id, "oi"));
  assert.equal(e.status, 409);
  assert.match(e.message, /restaurando/);
  await rest;
});

// ---------------------------------------------------------------- M6: pasta apagada

test("M6: pasta do projeto apagada: iniciar e testar dão 409 sem caminho e a bancada não fica presa", async () => {
  const { m } = setup();
  const p = m.create({ name: "Sumiu", kind: "web" });
  rmSync(m.dirOf(p as any), { recursive: true, force: true });
  const e = await errOf(() => m.startBench(p.id, "api"));
  assert.equal(e.status, 409);
  assert.match(e.message, /pasta do projeto ausente/);
  assert.doesNotMatch(e.message, /[\\/]/);
  assert.equal(benchOf(m, p.id, "api").state, "idle");
  const e2 = await errOf(() => m.config.testar(p.id, "api", "x"));
  assert.equal(e2.status, 409);
  assert.match(e2.message, /pasta do projeto ausente/);
});

// ---------------------------------------------------------------- M2: teto no Testar

test("M2: Testar respeita o teto de gasto e o valor aparece com a precisão certa", async () => {
  const { m, aj } = setup();
  const p = m.create({ name: "Teto", kind: "web" });
  await m.config.testar(p.id, "api", "Escreva um arquivo");
  assert.ok(m.view(p.id).cost.total > 0);
  aj.setModelos({ limites: { projetoUsd: 0.0001 } });
  const e = await errOf(() => m.config.testar(p.id, "api", "de novo"));
  assert.equal(e.status, 409);
  assert.match(e.message, /US\$ 0,0001/);
  assert.equal(emDolares(0.001), "US$ 0,0010");
  assert.equal(emDolares(0.000012), "US$ 0,000012");
  assert.equal(emDolares(0), "US$ 0,00");
  assert.equal(emDolares(2), "US$ 2,00");
});

// ---------------------------------------------------------------- M7 e (l): cartões de proposta

test("M7: cartão de MCP mostra programa, argumentos e ambiente e exige 'Confirmar instalação do MCP'; global sem messageId não instala", async () => {
  const { m, aj } = setup();
  const p = m.create({ name: "Mcp", kind: "web" });
  const pr = m.config.propor(p.id, { tipo: "mcp", agente: "t", bancada: "api", args: { id: "eco-m7", nome: "Eco", descricao: "devolve", comando: ["node", ECO, "--x"], env: { MODO: "t" }, ferramentas: ["eco"], motivo: "x" } });
  const card = m.view(p.id).messages.find((x: any) => x.ask?.ref === pr.id) as any;
  assert.deepEqual(card.ask.opts, [CONFIRMAR_MCP, "Editar", "Recusar"]);
  assert.match(card.t, /Programa: `node`/);
  assert.match(card.t, /`--x`/);
  assert.match(card.t, /MODO=t/);
  assert.equal((await errOf(() => m.decide(p.id, { messageId: card.id, answer: "Aprovar" }))).status, 400, "Aprovar genérico não é opção");
  // sem messageId (última pergunta aberta) não instala MCP
  assert.equal((await errOf(() => m.decide(p.id, { answer: CONFIRMAR_MCP }))).status, 409);
  assert.equal(aj.registry.get("eco-m7"), undefined);
  m.decide(p.id, { messageId: card.id, answer: CONFIRMAR_MCP });
  assert.ok(aj.registry.get("eco-m7"));

  // chat global: mesma regra
  const g = m.config.propor("$global", { tipo: "mcp", agente: "Chat global", global: true, args: { id: "eco-g", nome: "Eco", descricao: "x", comando: ["node", ECO], ferramentas: ["eco"], motivo: "x" } });
  const e = await errOf(() => m.global.decide({ answer: CONFIRMAR_MCP }));
  assert.equal(e.status, 409);
  assert.equal(aj.registry.get("eco-g"), undefined);
  const gm = m.global.messages().find((x) => x.ask?.ref === g.id)!;
  m.global.decide({ messageId: gm.id, answer: CONFIRMAR_MCP });
  assert.ok(aj.registry.get("eco-g"));
});

test("(l): o cartão da skill proposta mostra o conteúdo antes de aprovar", () => {
  const { m } = setup();
  const p = m.create({ name: "Skill", kind: "web" });
  const pr = m.config.propor(p.id, { tipo: "skill", agente: "t", bancada: "api", args: { nome: "Commits", descricao: "Curtos.", conteudo: "# Commits\n\nUse o imperativo SEMPRE.", motivo: "x" } });
  const card = m.view(p.id).messages.find((x: any) => x.ask?.ref === pr.id) as any;
  assert.match(card.t, /Use o imperativo SEMPRE/);
});

// ---------------------------------------------------------------- M8: segredos em comando/args

test("M8: comando e MCP com segredo nos argumentos são recusados com mensagem clara", () => {
  const casos: string[][] = [
    ["git", "clone", "https://usuario:senha@github.com/x/y"],
    ["curl", "-H", "Authorization: Bearer abcdef123456"],
    ["gh", "--token=ghp_abcdefghijklmnop1234"],
    ["tool", "sk-abcdefghijklmnop"],
    ["tool", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc"],
    ["tool", "--api-key", "qualquer"],
  ];
  for (const c of casos) {
    const r = validarCampos("comando", { comando: c });
    assert.ok(r.problemas.some((x) => /segredo/.test(x)), JSON.stringify(c));
    const r2 = validarCampos("mcp", { comando: c, ferramentas: ["a"] });
    assert.ok(r2.problemas.some((x) => /segredo/.test(x)), JSON.stringify(c));
  }
  assert.ok(validarCampos("mcp", { comando: ["node", "x.js"], env: { URL: "postgres://u:p@h/db" }, ferramentas: ["a"] }).problemas.some((x) => /segredo/.test(x)));
  assert.deepEqual(validarCampos("comando", { comando: ["npm", "test", "--", "--grep", "sk"] }).problemas, []);
});

// ---------------------------------------------------------------- I1: escopo das propostas

test("I1: escopo projeto vale só naquele projeto (outro projeto com a mesma definição não recebe); escopo bancada mostra N projetos e sobe a versão", () => {
  const { m, aj } = setup();
  const a = m.create({ name: "Projeto A", kind: "web" });
  const b = m.create({ name: "Projeto B", kind: "web" });
  const def = () => (m as any).lib.bancadas.find((x: any) => x.id === "api");
  const v0 = def().versao;
  const tools = (pid: string) => m.config.ferramentasDaBancada(pid, "api", def(), m.dirOf(m.view(pid) as any), { propor: false }).map((t) => t.tool.name);

  const pr = m.config.propor(a.id, { tipo: "comando", agente: "t", args: { id: "so-em-a", nome: "Só A", descricao: "node -v", comando: ["node", "-v"], escopo: "projeto", motivo: "x" } });
  assert.equal(pr.escopo, "projeto");
  m.config.aprovarProposta(a.id, pr.id);
  assert.deepEqual(tools(a.id), ["rodar_comando"], "A recebe o comando");
  assert.deepEqual(tools(b.id), [], "B (mesma definição) não recebe");
  assert.equal((def().tecnicas ?? []).includes("so-em-a"), false, "a definição compartilhada não mudou");
  assert.equal(def().versao, v0);

  const sk = m.config.propor(a.id, { tipo: "skill", agente: "t", args: { nome: "Skill só A", descricao: "x", conteudo: "# A", escopo: "projeto", motivo: "x" } });
  m.config.aprovarProposta(a.id, sk.id);
  const principal = def().agentes.find((x: any) => x.principal);
  assert.ok(m.config.ajusteDe(def(), principal, a.id)!.skills!.includes(sk.resultado!));
  assert.equal(m.config.ajusteDe(def(), principal, b.id)!.skills!.includes(sk.resultado!), false);

  // escopo bancada: edita a definição (vale para os dois), o cartão diz quantos projetos e a versão sobe
  const pb = m.config.propor(a.id, { tipo: "comando", agente: "t", bancada: "api", args: { id: "na-def", nome: "Na def", descricao: "node -v", comando: ["node", "-v"], motivo: "x" } });
  const card = m.view(a.id).messages.find((x: any) => x.ask?.ref === pb.id) as any;
  assert.match(card.t, /usada por 2 projetos/);
  m.config.aprovarProposta(a.id, pb.id);
  assert.ok(def().tecnicas.includes("na-def"));
  assert.equal(def().versao, v0 + 1, "a versão sobe como no editor");
  assert.ok(tools(b.id).includes("rodar_comando"));
  assert.ok(aj.registry.get("na-def"));
});

// ---------------------------------------------------------------- I2: restaurar

test("I2: depois de restaurar, files, estado e progresso refletem o disco", async () => {
  const { m } = setup();
  const p = m.create({ name: "Disco", kind: "web" });
  const dir = m.dirOf(p as any);
  const done = waitBench(m, p.id, "api", (b) => b.state === "done");
  await m.startBench(p.id, "api", "grave notas.md");
  await done;
  const b = benchOf(m, p.id, "api");
  assert.ok(b.files.length >= 1);
  assert.equal(b.progress.done, b.progress.total);
  const antes = b.snapshots.find((s: any) => s.label.startsWith("antes"))!.id;
  await m.restoreBench(p.id, "api", antes);
  const r = benchOf(m, p.id, "api");
  for (const f of r.files) assert.ok(existsSync(join(dir, f)), f);
  assert.deepEqual(r.files, b.files.filter((f: string) => existsSync(join(dir, f))));
  assert.equal(r.files.length, 0, "o arquivo gravado pela bancada sumiu com a restauração");
  assert.equal(r.state, "idle");
  assert.equal(r.progress.done, 0);
  assert.equal(r.restaurado.id, antes);
});

// ---------------------------------------------------------------- I3: concluída sem alterações

test("I3: bancada que termina sem gravar nada fica 'concluída sem alterações' (aviso no chat)", async () => {
  const { m } = setup({ driver: ["Li o pedido e não precisei mudar nada."] });
  m.config.criarBancada({ id: "sem-fases", nome: "Sem fases" });
  const p = m.create({ name: "Nada", kind: "web" });
  m.addBench(p.id, { id: "sem-fases" });
  const done = waitBench(m, p.id, "sem-fases", (b) => b.state === "done");
  await m.startBench(p.id, "sem-fases");
  await done;
  await new Promise((ok) => setTimeout(ok, 300));
  const b = benchOf(m, p.id, "sem-fases");
  assert.equal(b.semAlteracoes, true);
  assert.equal(b.lastRun.reason, "concluída sem alterações");
  assert.ok(m.view(p.id).messages.some((x: any) => /concluída sem alterações/.test(x.t)));
});

test("(f) e I3: o resumo do demo não inventa 'modelo barato' nem 'código entregue' sem gravação", () => {
  const t = demoReply("Commander", "x", { agents: [{ name: "A", model: "opus", cost: "US$ 1.000" }], total: "US$ 1.000", outcome: "concluída sem alterações (nenhum arquivo gravado)" } as any);
  assert.doesNotMatch(t, /modelo barato/);
  assert.match(t, /sem alterações/);
});

// ---------------------------------------------------------------- menores

test("(a): bancada em branco do editor serve a todos os tipos e pode ser anexada", () => {
  assert.deepEqual(bancadaEmBranco("x", "X").tipos, ["web", "mobile", "hardware"]);
  const { m } = setup();
  m.config.criarBancada({ id: "docs-verif", nome: "Docs" });
  const p = m.create({ name: "Anexa", kind: "hardware" });
  assert.equal(m.addBench(p.id, { id: "docs-verif" }).ok, true);
});

test("(b): reiniciar zera o progresso; 'aplicar a todos' atualiza etapas e versão da bancada concluída", async () => {
  const { m } = setup();
  const p = m.create({ name: "Obsoleto", kind: "web" });
  const done = waitBench(m, p.id, "api", (b) => b.state === "done");
  await m.startBench(p.id, "api");
  await done;
  const again = m.startBench(p.id, "api");
  m.stop(p.id);
  await again.catch(() => {});
  const b = benchOf(m, p.id, "api");
  assert.equal(b.state, "done", "o início cancelado devolve o estado anterior");
  const g = m.config.getBancada("api");
  const nova = { ...g.bancada, etapas: ["Uma", "Duas"] };
  m.config.salvarBancada("api", { bancada: nova, aplicar: "todos" });
  const b2 = benchOf(m, p.id, "api");
  assert.deepEqual(b2.steps.map((s: any) => s.t), ["Uma", "Duas"]);
  assert.equal(b2.versao, m.config.getBancada("api").versao);
});

test("(c): o menu inicial fecha no primeiro uso do chat", async () => {
  const { m } = setup();
  const p = m.create({ name: "Menu", kind: "web" });
  assert.ok(m.resumo(p.id).pendencias.some((x) => x.tipo === "menu"));
  m.send(p.id, "oi");
  assert.equal(m.resumo(p.id).pendencias.some((x) => x.tipo === "menu"), false);
  m.stop(p.id);
});

test("(d): retomada mostra um nome amigável, não o prompt interno da bancada", () => {
  const prompt = "Registre o plano e o andamento em `src/PLANO-api.md`.\n\nBancada API do projeto “X” (um aplicativo web).\n\nPedido: execute as etapas da bancada, na ordem.";
  assert.equal(taskLabel(prompt), "bancada API");
  assert.equal(taskLabel(prompt.replace("execute as etapas da bancada, na ordem.", "crie a rota /login")), "bancada API: crie a rota /login");
  assert.equal(taskLabel("faça um hello world"), "faça um hello world");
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

test("(k): Testar com junção dentro do projeto não dá 500 nem copia o conteúdo de fora", { skip: process.platform !== "win32" }, async () => {
  const { m } = setup();
  const p = m.create({ name: "Junção", kind: "web" });
  const fora = tmp();
  writeFileSync(join(fora, "segredo.txt"), "S");
  symlinkSync(fora, join(m.dirOf(p as any), "j"), "junction");
  const r = await m.config.testar(p.id, "api", "Escreva um arquivo");
  assert.equal(r.status, "done");
  assert.equal(readFileSync(join(fora, "segredo.txt"), "utf8"), "S");
  rmSync(fora, { recursive: true, force: true });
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

test("servidor (sem token): Host inválido 403 (DNS rebinding), /api inexistente 404 JSON, content-type exato, /api/sessions sem caminho", async () => {
  const dir = tmp();
  const uiDir = join(dir, "ui");
  mkdirSync(uiDir);
  writeFileSync(join(uiDir, "index.html"), "<html>app</html>");
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", uiDir, project: join(dir, "projeto"), projectsDir: join(dir, "projetos") });
  try {
    const port = srv.port;
    assert.equal((await raw(port, "GET", "/api/health", { host: "evil.example:" + port })).status, 403);
    assert.equal((await raw(port, "GET", "/api/health", { host: `localhost:${port}` })).status, 200);
    assert.equal((await raw(port, "GET", "/api/health", { host: `localhost:${port}`, origin: `http://evil.example:${port}` })).status, 403);
    const nada = await raw(port, "GET", "/api/nada");
    assert.equal(nada.status, 404);
    assert.match(nada.ct, /application\/json/);
    assert.equal((await raw(port, "GET", "/qualquer-pagina")).status, 200, "a UI continua servindo as páginas do app");
    const bad = await raw(port, "POST", "/api/projects", { "content-type": "application/jsonXX" }, JSON.stringify({ name: "x", kind: "web" }));
    assert.equal(bad.status, 415);
    const okp = await raw(port, "POST", "/api/projects", { "content-type": "application/json; charset=utf-8" }, JSON.stringify({ name: "x", kind: "web" }));
    assert.equal(okp.status, 201);
    await raw(port, "POST", "/api/message", { "content-type": "application/json" }, JSON.stringify({ text: "oi" }));
    for (let i = 0; i < 300 && srv.session.isBusy; i++) await new Promise((ok) => setTimeout(ok, 20));
    const ses = await raw(port, "GET", "/api/sessions");
    assert.ok(JSON.parse(ses.body).length >= 1);
    assert.doesNotMatch(ses.body, /"project":/);
    assert.ok(!ses.body.includes(dir.replace(/\\/g, "\\\\")), "sem caminho absoluto");
  } finally {
    await srv.close();
  }
});

test("M3: com token, chaves de provedor herdadas do ambiente são ignoradas (hasKey coerente com o modo)", async () => {
  const env = providerEnv({ OPENROUTER_API_KEY: "sk-or-x", TAVILY_API_KEY: "t", ARMES_OPENROUTER_KEY: "y", PATH: "p" });
  assert.deepEqual(env, { PATH: "p" });
  const dir = tmp();
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), mode: "demo", uiDir: join(dir, "ui"), project: join(dir, "projeto"), projectsDir: join(dir, "projetos"), coreToken: "tok-123" });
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
  const srv = await startServer({ port: 0, dbPath: db, mode: "demo", uiDir: join(dir, "ui"), project: join(dir, "projeto"), projectsDir: join(dir, "projetos") });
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


test("projeto: escolher as bancadas ao criar e tirar uma bancada parada (a que roda não sai)", async () => {
  const { m } = setup();
  const so = m.create({ name: "So API", kind: "web", benches: ["api"] });
  assert.deepEqual(so.benches.map((b: any) => b.id), ["api"]);
  assert.throws(() => m.create({ name: "Errada", kind: "web", benches: ["nao-existe"] }), /não está na biblioteca/);
  assert.throws(() => m.create({ name: "Errada 2", kind: "web", benches: "api" }), /lista de ids/);
  const vazio = m.create({ name: "Sem bancadas", kind: "web", benches: [] });
  assert.equal(vazio.benches.length, 0);
  const p = m.create({ name: "Tira", kind: "web" });
  const antes = p.benches.map((b: any) => b.id);
  assert.ok(antes.includes("banco-de-dados"));
  const r = m.removeBench(p.id, "banco-de-dados");
  assert.equal(r.removed, "banco-de-dados");
  assert.deepEqual(m.view(p.id).benches.map((b: any) => b.id), antes.filter((x: string) => x !== "banco-de-dados"));
  assert.throws(() => m.removeBench(p.id, "banco-de-dados"), /não encontrada/);
  assert.equal(m.addBench(p.id, { id: "banco-de-dados" }).ok, true);
});
