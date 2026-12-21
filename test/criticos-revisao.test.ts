/**
 * Os oito defeitos críticos da revisão da implementação (docs/REVISAO-IMPLEMENTACAO-FLUXO.md, C1 a C8).
 * Cada teste entra pela porta que o app usa (create, startBench, decide, rota HTTP) e usa roteiros (US$ 0).
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fauxToolCall, type Context } from "@earendil-works/pi-ai";
import { AuditLog } from "../src/agent/permissions.js";
import { Ajustes } from "../src/ajustes/index.js";
import { scriptDriver } from "../src/core/agent-driver.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { estadoDaTarefa } from "../src/projects/fases.js";
import { ProjectManager } from "../src/projects/manager.js";
import { ProjectStore, type BenchRow } from "../src/projects/store.js";
import { startServer } from "../src/server/server.js";

const BANCADAS = resolve(ROOT, "bancadas");
type Passo = (ctx: Context, n: number) => unknown;

async function ate<T>(f: () => T | undefined | null | false, oque: string, ms = 25_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((ok) => setTimeout(ok, 15))) {
    const v = f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

function setup(opts: { editCfg?: (c: ReturnType<typeof loadConfig>) => void } = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), "armes-criticos-"));
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 200, maxSeconds: 900 };
  opts.editCfg?.(cfg);
  const fila: Passo[][] = [];
  const pedidos: string[] = [];
  const projects = new ProjectStore(":memory:");
  const store = new Store(":memory:");
  const ajustes = new Ajustes({ cfg, dataDir, dbPath: ":memory:", repoTecnicasDir: resolve(ROOT, "tecnicas"), eccDir: join(BANCADAS, "ecc") });
  const mk = () =>
    new ProjectManager({
      cfg,
      store,
      projects,
      makeLlm: (c) => new Llm(c ?? cfg, "demo"),
      projectsDir: join(dataDir, "projetos"),
      bancadasDir: BANCADAS,
      userBancadasDir: join(dataDir, "bancadas"),
      propostasFile: join(dataDir, "propostas.json"),
      chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
      audit: new AuditLog(),
      ajustes,
      defaultPermissionMode: "autonomous",
      toolDriver: ((spec: { agent: string }) => {
        const passos = fila.shift() ?? [() => "nada a fazer"];
        return scriptDriver(
          passos.map((p, i) => (ctx: Context, n: number) => {
            if (i === 0) pedidos.push(`${spec.agent}\n${String((ctx.messages[0] as any).content)}`);
            return p(ctx, n);
          }) as any,
          { tokensPerSecond: 0, model: spec.agent.includes("verificador") ? "openai/gpt-5.4-mini" : "anthropic/claude-sonnet-5.5" },
        );
      }) as never,
    });
  const m = mk();
  const bench = (pid: string, bid: string) => projects.benches(pid).find((b) => b.id === bid)!;
  return {
    m,
    mk,
    projects,
    pedidos,
    bench,
    /** roteiro da próxima execução de agente */
    agente: (...passos: Passo[]) => void fila.push(passos),
    cartao: (pid: string, kind: string) =>
      ate(() => projects.messages(pid).find((x) => x.ask?.kind === kind && !x.ask.picked), `cartão ${kind}`).catch((e) => {
        const falas = projects.messages(pid).map((x) => `${x.t}${x.ask ? ` [${x.ask.kind}: ${x.ask.picked}]` : ""}`);
        throw new Error(`${e.message}\n${falas.join("\n")}\n${JSON.stringify(projects.benches(pid).map((b) => [b.id, b.state, b.fase?.atual, b.fase?.passo, b.lastRun]))}`);
      }),
    cartaoAberto: (pid: string, kind: string) => projects.messages(pid).some((x) => x.ask?.kind === kind && !x.ask.picked),
    /** põe a bancada numa fase, como se o resto já tivesse passado */
    naFase: (pid: string, bid: string, fase: NonNullable<BenchRow["fase"]>) => {
      const b = bench(pid, bid);
      b.fase = fase;
      projects.saveBench(pid, projects.benches(pid).findIndex((x) => x.id === bid), b);
    },
  };
}

const grava = (path: string, content = "export const ok = 1;\n"): Passo => () => fauxToolCall("write_file", { path, content });
// o texto muda a cada vez: três respostas iguais seguidas param a execução por repetição
const conclui: Passo = (ctx) => fauxToolCall("concluir_tarefa", { resumo: `Tarefa entregue (${ctx.messages.length})` });
const PASSA = "node -e \"process.exit(0)\"";
const FALHA = "node -e \"console.error('quebrou');process.exit(1)\"";
const tarefa = (id: string, comando?: string) => ({
  id,
  fase: "implementacao",
  titulo: `Tarefa ${id}`,
  foco: "fazer",
  feita: false,
  ...(comando ? { arquivos: [`src/${id}.ts`], verificacao: { tipo: "comando" as const, valor: comando } } : {}),
});
const implementando = (...tarefas: ReturnType<typeof tarefa>[]) => ({ atual: "implementacao", aprovadas: ["d1-contexto", "d2-contrato-tarefas"], tarefas });

const PLANO_PRODUTO = [
  "# Produto: Loja",
  "## Capacidades",
  "- Registrar pedido com itens e valor",
  "## Regras, estados, dados e papéis",
  "- Estados: rascunho, pago, cancelado. Papel: titular.",
  "## Critérios de aceite",
  "### AC-001 [P0] Registrar pedido válido",
  "- Cenário: usuário autenticado na tela principal",
  "- Ação: escolhe um item e clica Salvar",
  "- Esperado: pedido aparece no topo da lista",
  "- Não pode: duplicar no duplo clique",
  "- Verificação: teste de integração da rota POST /pedidos",
  "## Contratos externos",
  "- Sem integrações externas na v1",
].join("\n\n");

test("C1: todo pacote que o núcleo importa está em dependencies (o instalador não leva devDependencies)", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const usados = new Set<string>();
  for (const f of readdirSync(join(ROOT, "src"), { recursive: true, encoding: "utf8" })) {
    if (!f.endsWith(".ts")) continue;
    const txt = readFileSync(join(ROOT, "src", f), "utf8");
    for (const [, tipo, nome] of txt.matchAll(/^\s*(?:import|export)\s+(type\s+)?[^;'"]*?from\s+["']([^."'][^"']*)["']/gm)) if (!tipo) usados.add(nome);
    for (const [, nome] of txt.matchAll(/\bimport\(\s*["']([^."'][^"']*)["']\s*\)/g)) usados.add(nome);
  }
  const pacotes = [...usados].filter((n) => !n.startsWith("node:") && !builtinModules.includes(n)).map((n) => n.split("/").slice(0, n.startsWith("@") ? 2 : 1).join("/"));
  assert.ok(pacotes.includes("typescript"));
  assert.deepEqual([...new Set(pacotes)].filter((n) => !pkg.dependencies[n]), []);
});

test("C2: projeto com Produto começa por ele mesmo quando a tela manda as bancadas em ordem alfabética", () => {
  const t = setup();
  const p = t.m.create({ name: "Loja", kind: "web", summary: "Loja", benches: ["api", "banco-de-dados", "front-end", "produto"] });
  assert.equal(t.projects.benches(p.id)[0].id, "produto");
  const menu = t.projects.messages(p.id).find((x) => x.ask?.kind === "menu")!;
  assert.equal(menu.ask!.recomendada, "Começar pela descoberta do Produto");
});

test("C2: API sem o Produto abre um cartão que inicia o Produto, e a API começa sozinha depois", async () => {
  const t = setup();
  const p = t.m.create({ name: "Loja", kind: "web", summary: "Loja", benches: ["api", "produto"] });
  await t.m.startBench(p.id, "api", "Rota de pedidos");
  assert.equal(t.bench(p.id, "api").state, "idle", "não fica como se estivesse trabalhando");
  const c = await t.cartao(p.id, "portao");
  assert.equal(c.ask!.recomendada, "Começar por Produto");
  t.naFase(p.id, "produto", { atual: "capacidades", aprovadas: ["intencao", "escopo"], checagemFeita: "capacidades" });
  t.agente(grava("plano/produto.md", PLANO_PRODUTO), () => fauxToolCall("concluir_fase", { resumo: "Produto definido." }));
  t.m.decide(p.id, { messageId: c.id, answer: "Começar por Produto" });
  const fase = await t.cartao(p.id, "phase");
  t.m.decide(p.id, { messageId: fase.id, answer: "Aprovar e seguir" });
  await ate(() => t.pedidos.some((x) => /API/.test(x.split("\n")[0]) && x.includes("Rota de pedidos")), "API começa com o pedido original");
});

test("C2: bancada que chega numa fase sem o contrato não fica presa em 'trabalhando'", async () => {
  const t = setup();
  const p = t.m.create({ name: "Loja", kind: "web", summary: "Loja", benches: ["front-end", "api"] });
  t.naFase(p.id, "front-end", { atual: "layout", aprovadas: ["referencias", "design-system", "animacoes", "fluxo", "resumo"] });
  t.agente(grava("public/index.html", "<main></main>\n"), () => fauxToolCall("concluir_fase", { resumo: "Layout pronto." }));
  t.agente(() => "VEREDITO: aprovado");
  await t.m.startBench(p.id, "front-end");
  const fase = await t.cartao(p.id, "phase");
  const verificador = t.pedidos.find((x) => /verificador/i.test(x.split("\n")[0]))!;
  assert.match(verificador, /Arquivos alterados[^\n]*public\/index\.html/, "o verificador recebe o que o autor mudou");
  t.m.decide(p.id, { messageId: fase.id, answer: "Aprovar e seguir" });
  const c = await t.cartao(p.id, "portao");
  assert.equal(c.ask!.recomendada, "Começar por API");
  assert.equal(t.bench(p.id, "front-end").state, "idle");
});

test("C3: tarefa cuja verificação falha não é aprovada nem marcada no plano", async () => {
  const t = setup();
  const p = t.m.create({ name: "Loja", kind: "web", summary: "Loja", benches: ["api"] });
  mkdirSync(join(t.m.dirOf(t.projects.getProject(p.id)!), "plano"), { recursive: true });
  writeFileSync(join(t.m.dirOf(t.projects.getProject(p.id)!), "plano", "api.md"), "# Plano\n\n- [ ] t1: Tarefa t1\n");
  t.naFase(p.id, "api", implementando(tarefa("t1", FALHA)));
  t.agente(grava("src/t1.ts"), ...Array.from({ length: 12 }, () => conclui));
  await t.m.startBench(p.id, "api");
  const c = await t.cartao(p.id, "conferencia");
  assert.match(String(c.ask!.detalhe), /quebrou/);
  assert.notEqual(estadoDaTarefa(t.bench(p.id, "api").fase!.tarefas![0]), "aprovada");
  assert.match(readFileSync(join(t.m.dirOf(t.projects.getProject(p.id)!), "plano", "api.md"), "utf8"), /- \[ \] t1/);
});

test("C3: tarefa cuja verificação passa é aprovada, com a prova anotada", async () => {
  const t = setup();
  const p = t.m.create({ name: "Loja", kind: "web", summary: "Loja", benches: ["api"] });
  t.naFase(p.id, "api", implementando(tarefa("t1", PASSA)));
  t.agente(grava("src/t1.ts"), conclui, conclui);
  t.agente(() => "VEREDITO: aprovado");
  await t.m.startBench(p.id, "api");
  await ate(() => t.bench(p.id, "api").state === "done", "API concluída");
  const [t1] = t.bench(p.id, "api").fase!.tarefas!;
  assert.equal(estadoDaTarefa(t1), "aprovada");
  assert.notEqual(t1.evidencia, "sem prova executável");
});

test("C3: dizer 'Pronto' sem gravar nada abre o cartão de parada, nunca aprova", async () => {
  const t = setup();
  const p = t.m.create({ name: "Loja", kind: "web", summary: "Loja", benches: ["api"] });
  t.naFase(p.id, "api", implementando(tarefa("t1", PASSA)));
  t.agente(...Array.from({ length: 5 }, () => () => "Pronto, tudo feito."));
  await t.m.startBench(p.id, "api");
  const c = await t.cartao(p.id, "parada");
  assert.match(c.t, /nenhum arquivo foi alterado/);
  assert.equal(estadoDaTarefa(t.bench(p.id, "api").fase!.tarefas![0]), "aberta");
});

test("C3: segredo reprovado não passa na segunda tentativa depois de 'Pedir correção'", async () => {
  const t = setup();
  const p = t.m.create({ name: "Loja", kind: "web", summary: "Loja", benches: ["api"] });
  t.naFase(p.id, "api", implementando(tarefa("t1", PASSA)));
  t.agente(grava("src/t1.ts", 'export const k = "sk_live_9aB8cD7eF6gH5iJ4kL3";\n'), ...Array.from({ length: 12 }, () => conclui));
  await t.m.startBench(p.id, "api");
  const c = await t.cartao(p.id, "conferencia");
  t.agente(grava("src/outro.ts"), ...Array.from({ length: 12 }, () => conclui));
  t.m.decide(p.id, { messageId: c.id, answer: "Pedir correção" });
  await ate(() => t.projects.messages(p.id).some((x) => x.id !== c.id && x.ask?.kind === "conferencia" && !x.ask.picked), "conferência reprova de novo");
  assert.notEqual(estadoDaTarefa(t.bench(p.id, "api").fase!.tarefas![0]), "aprovada");
});

test("C4: a entrega roda o build do projeto e não diz 'Tudo conferido' quando ele quebra", async () => {
  const srv = await startServer({ port: 0, dbPath: ":memory:", mode: "demo", projectsDir: mkdtempSync(join(tmpdir(), "armes-c4-")) } as never);
  const base = `http://127.0.0.1:${srv.port}`;
  const post = async (url: string, body: unknown) => (await fetch(base + url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json() as Promise<any>;
  try {
    const created = await post("/api/projects", { name: "Entrega C4", kind: "web", summary: "x", benches: ["api"] });
    const r = await post(`/api/projects/${created.id ?? created.project.id}/entrega`, { abrirCartao: true });
    assert.equal(r.gate.pronto, false);
    assert.match(r.gate.bloqueios.join("\n"), /Ainda não terminaram: API/, "bancada aberta barra a entrega");
  } finally {
    await srv.close();
  }

  const t = setup();
  const { pid, dir } = projetoPronto(t);
  const pacote = (build: string) => writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "x", scripts: { build } }));
  pacote("node -e \"console.error('faltou o modulo');process.exit(1)\"");
  const ruim = await t.m.avaliarEntrega(pid, { abrirCartao: true });
  assert.equal(ruim.gate.pronto, false);
  assert.match(ruim.gate.bloqueios.join("\n"), /npm run build.* falhou \(exit 1\): faltou o modulo/);

  pacote("node -e \"process.exit(0)\"");
  const bom = await t.m.avaliarEntrega(pid, { abrirCartao: true });
  assert.equal(bom.gate.pronto, true, bom.gate.bloqueios.join("\n"));
  assert.notEqual(bom.cardId, ruim.cardId, "o cartão antigo não é reaproveitado com outro resultado");
  assert.equal(t.projects.messages(pid).filter((x) => x.ask?.entrega && !x.ask.picked).length, 1);

  // o código muda com o cartão aberto: a entrega confere de novo em vez de marcar como entregue
  pacote("node -e \"process.exit(2)\"");
  t.m.decide(pid, { messageId: bom.cardId!, answer: "Gerar versão" });
  assert.equal(t.projects.getProject(pid)!.entregueEm, undefined);
  const novo = await ate(() => t.projects.messages(pid).find((x) => x.ask?.entrega && !x.ask.picked), "nova conferência");
  assert.equal(novo.ask!.recomendada, "Resolver pendências");
});

test("C4: segredo e teste focado barram a entrega; sem testes, o cartão pede o teste da pessoa", async () => {
  const t = setup();
  const { pid, dir } = projetoPronto(t);
  const limpo = await t.m.avaliarEntrega(pid, { abrirCartao: true });
  assert.equal(limpo.gate.pronto, true, limpo.gate.bloqueios.join("\n"));
  assert.doesNotMatch(t.projects.getMessage(pid, limpo.cardId!)!.ask!.q, /Tudo conferido/);
  writeFileSync(join(dir, "src", "a.test.ts"), 'test.only("a", () => {});\n');
  writeFileSync(join(dir, "src", "k.ts"), 'export const k = "sk_live_9aB8cD7eF6gH5iJ4kL3";\n');
  const r = await t.m.avaliarEntrega(pid, {});
  assert.match(r.gate.itens.find((i) => i.id === "qualidade")!.detalhe, /a\.test\.ts[\s\S]*k\.ts/);
});

test("C5: tarefa gravada como 'pendente' continua por fazer depois de reabrir o app", async () => {
  const t = setup();
  const p = t.m.create({ name: "Loja", kind: "web", summary: "Loja", benches: ["api"] });
  t.naFase(p.id, "api", implementando({ ...tarefa("t1"), estado: "pendente" } as never, { ...tarefa("t2"), feita: true, estado: "aprovada" } as never));
  const m2 = t.mk();
  assert.deepEqual(t.bench(p.id, "api").fase!.tarefas!.map(estadoDaTarefa), ["aberta", "aprovada"]);
  t.agente(grava("src/t1.ts"), conclui, conclui);
  t.agente(() => "VEREDITO: aprovado");
  await m2.startBench(p.id, "api");
  await ate(() => t.bench(p.id, "api").state === "done", "API concluída");
  assert.ok(t.pedidos.some((x) => x.includes("Tarefa t1")), "a tarefa que faltava foi executada");
});

test("C6: 'Aceitar assim' aceita só a tarefa do cartão; a próxima ainda roda", async () => {
  const t = setup();
  const p = t.m.create({ name: "Loja", kind: "web", summary: "Loja", benches: ["api"] });
  t.naFase(p.id, "api", implementando(tarefa("t1", FALHA), tarefa("t2", PASSA)));
  t.agente(grava("src/t1.ts"), ...Array.from({ length: 12 }, () => conclui));
  await t.m.startBench(p.id, "api");
  const c = await t.cartao(p.id, "conferencia");
  t.agente(grava("src/t2.ts"), conclui, conclui);
  t.agente(() => "VEREDITO: aprovado");
  t.m.decide(p.id, { messageId: c.id, answer: "Aceitar assim" });
  await ate(() => t.bench(p.id, "api").state === "done", "API concluída");
  assert.deepEqual(t.bench(p.id, "api").fase!.tarefas!.map(estadoDaTarefa), ["aceita-com-pendencias", "aprovada"]);
});

test("C7: projeto antigo parado na fase 'infra' segue na próxima fase que existe", async () => {
  const t = setup();
  const p = t.m.create({ name: "Antigo", kind: "web", summary: "x", benches: ["front-end"] });
  const aprovadas = ["referencias", "design-system", "animacoes", "fluxo"];
  t.naFase(p.id, "front-end", { atual: "infra", aprovadas, passo: { tipo: "autor", fase: "infra", agente: "infra-front", rodada: 0 } });
  const b = t.bench(p.id, "front-end");
  b.state = "waiting";
  b.pending = { kind: "phase", ref: "velho" } as never;
  t.projects.saveBench(p.id, 0, b);
  t.projects.saveMessage(p.id, {
    id: "velho",
    from: "ai",
    bench: "front-end",
    t: "Infraestrutura pronta para a sua aprovação.",
    ts: Date.now(),
    ask: { q: "Aprovar a fase “Infraestrutura”?", opts: ["Aprovar e seguir", "Pedir ajuste"], picked: null, kind: "phase", bench: "front-end", fase: "infra", livre: true, pending: true },
  });
  const m2 = t.mk();
  m2.decide(p.id, { messageId: "velho", answer: "Aprovar e seguir" });
  await ate(() => t.pedidos.some((x) => /Resumo e tarefas/.test(x)), "a fase seguinte roda");
});

test("C8: bancada sem fases que bate num limite continua sozinha, sem ficar presa em 'trabalhando'", async () => {
  const t = setup({ editCfg: (c) => void (c.stop = { ...c.stop, bancada: { maxIterations: 60, maxSeconds: 0.001 } } as never) });
  t.m.config.criarBancada({ id: "livre", nome: "Livre" });
  const p = t.m.create({ name: "Preso", kind: "web", summary: "x", benches: ["api"] });
  t.m.addBench(p.id, { id: "livre" });
  for (let i = 0; i < 5; i++) t.agente(grava(`src/a${i}.ts`), () => "fim");
  await t.m.startBench(p.id, "livre", "faça");
  await ate(() => t.projects.messages(p.id).some((x) => /Continuando de onde parou/.test(x.t)), "retomada automática");
  await ate(() => t.bench(p.id, "livre").state !== "running", "a bancada sai de 'trabalhando'");
  assert.ok(t.bench(p.id, "livre").snapshots.length >= 4, "a continuação rodou de verdade (antes e depois das duas execuções)");
  assert.ok(t.cartaoAberto(p.id, "parada") || t.bench(p.id, "livre").state === "done");
});

function projetoPronto(t: ReturnType<typeof setup>) {
  const p = t.m.create({ name: "Pronto", kind: "web", summary: "x", benches: ["front-end"] });
  const b = t.bench(p.id, "front-end");
  b.state = "done";
  t.projects.saveBench(p.id, 0, b);
  const dir = t.m.dirOf(t.projects.getProject(p.id)!);
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src", "index.ts"), "export const ok = true;\n");
  writeFileSync(join(dir, "README.md"), "# Pronto\n\n## Como rodar\n\nExecute `npm install` e depois `npm start`.\n");
  return { pid: p.id, dir };
}
