import assert from "node:assert/strict";
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { fauxText, fauxToolCall, type Context } from "@earendil-works/pi-ai";
import { AuditLog } from "../src/agent/permissions.js";
import { Ajustes } from "../src/ajustes/index.js";
import { scriptDriver } from "../src/core/agent-driver.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { depoisDoPasso, decidirFase, estadoInicial, fabricanteDe, lerParecer, OPC_APROVAR, OPC_PULAR, passoInicial, passosDaBancada, validarPergunta } from "../src/projects/fases.js";
import { opcoesDaResposta, ProjectManager } from "../src/projects/manager.js";
import { extrairBancadas, MAX_AVISOS_SEGUIDOS, semBancadaAoVivo } from "../src/projects/orquestracao.js";
import { ProjectStore, type ProjectMessage } from "../src/projects/store.js";
import { loadBancadas } from "../src/workbench/bancada.js";

/**
 * Descoberta em fases da bancada Front-end (src/projects/fases.ts e o ProjectManager): perguntar e concluir_fase
 * encerram a execução, a resposta (com texto livre) começa o passo seguinte, o verificador de design roda em outro
 * provedor e devolve correções ao autor, as tarefas de implementação rodam uma por execução, e perguntas abertas
 * sobrevivem ao reinício. Tudo com roteiro (nenhuma chamada paga).
 */

const BANCADAS = resolve(ROOT, "bancadas");
const FE = loadBancadas(BANCADAS).bancadas.find((b) => b.id === "front-end")!;
const tmp = (p = "armes-fases-") => mkdtempSync(join(tmpdir(), p));

type Roteiro = (ctx: Context, turn: number) => any;
/** Roteiros por agente: cada execução de um agente pega o próximo roteiro da fila dele (e guarda o pedido recebido). */
function elenco() {
  const filas = new Map<string, Roteiro[][]>();
  const pedidos: { agente: string; prompt: string }[] = [];
  const add = (agente: string, ...turnos: Roteiro[]) => filas.set(agente, [...(filas.get(agente) ?? []), turnos]);
  const driver = (spec: { agent: string }) => {
    const agente = spec.agent.split("·").pop()!.trim();
    const fila = filas.get(agente) ?? [];
    const turnos = fila.shift() ?? [() => "nada a fazer"];
    return scriptDriver(
      turnos.map((t, i) => (ctx: Context, n: number) => {
        if (i === 0 && n === 0) pedidos.push({ agente, prompt: String((ctx.messages[0] as any).content) });
        return t(ctx, n);
      }),
    );
  };
  return { add, driver, pedidos, resta: (a: string) => filas.get(a)?.length ?? 0 };
}

function setup(dbPath = ":memory:", demo = false) {
  const dataDir = tmp();
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 200, maxSeconds: 900 };
  const aj = new Ajustes({ cfg, dataDir, dbPath: ":memory:", repoTecnicasDir: resolve(ROOT, "tecnicas"), eccDir: join(BANCADAS, "ecc") });
  const el = elenco();
  const projects = new ProjectStore(dbPath);
  const mk = () =>
    new ProjectManager({
      cfg,
      store: new Store(dbPath),
      projects,
      makeLlm: (c) => new Llm(c ?? cfg, "demo"),
      projectsDir: join(dataDir, "projetos"),
      bancadasDir: BANCADAS,
      userBancadasDir: join(dataDir, "bancadas"),
      propostasFile: join(dataDir, "propostas.json"),
      chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
      audit: new AuditLog(),
      ajustes: aj,
      ...(demo ? {} : { toolDriver: el.driver as never }),
    });
  return { m: mk(), mk, projects, el, dataDir };
}

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Espera um cartão aberto (pergunta, fase ou modelo) da bancada aparecer no chat. */
async function cartao(projects: ProjectStore, pid: string, pred: (m: ProjectMessage) => boolean = () => true, ms = 60_000): Promise<ProjectMessage> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(30)) {
    const m = projects.messages(pid).find((x) => x.ask && !x.ask.picked && x.ask.bench && pred(x));
    if (m) return m;
  }
  throw new Error("o cartão não apareceu");
}
const bancada = (projects: ProjectStore, pid: string) => projects.benches(pid).find((b) => b.id === "front-end")!;
async function estado(projects: ProjectStore, pid: string, st: string, ms = 60_000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(30)) if (bancada(projects, pid).state === st) return bancada(projects, pid);
  throw new Error(`a bancada não chegou a ${st} (está ${bancada(projects, pid).state})`);
}

// ---------------------------------------------------------------- partes puras

test("fases: passos, parecer, decisões do cartão e fabricante do modelo", () => {
  const e = estadoInicial(FE);
  assert.equal(e.atual, "referencias");
  assert.deepEqual(passoInicial(FE, e), { tipo: "autor", fase: "referencias", agente: "designer", rodada: 0 });
  assert.equal(passosDaBancada(FE, e).length, FE.fases!.length);
  // pergunta: valida e limpa
  assert.match(String(validarPergunta({ pergunta: "", opcoes: ["a"] })), /pergunta/);
  assert.match(String(validarPergunta({ pergunta: "x", opcoes: ["a", "b"], recomendada: "c" })), /recomendada/);
  assert.deepEqual(validarPergunta({ pergunta: " Tem  referências? ", opcoes: ["Sim", "Não"], recomendada: "Sim", anexos: true }), { pergunta: "Tem referências?", opcoes: ["Sim", "Não"], recomendada: "Sim", livre: true, anexos: true });
  // parecer
  assert.equal(lerParecer("VEREDITO: aprovado\nNOTAS: ...").aprovado, true);
  assert.equal(lerParecer("VEREDITO: **corrigir**\n- [botão] x").aprovado, false);
  // fase com verificador: o autor entrega → verificar; corrigir → autor rodada 1; esgotou → cartão
  e.atual = "design-system";
  const d1 = depoisDoPasso(FE, e, { tipo: "autor", fase: "design-system", agente: "designer", rodada: 0, concluiu: "pronto" }, "done", "");
  assert.equal(d1.acao, "rodar");
  assert.equal((d1 as any).passo.tipo, "verificar");
  const d2 = depoisDoPasso(FE, e, (d1 as any).passo, "done", "VEREDITO: corrigir\n- [cor] x");
  assert.deepEqual([d2.acao, (d2 as any).passo.tipo, (d2 as any).passo.rodada], ["rodar", "autor", 1]);
  const d3 = depoisDoPasso(FE, e, { tipo: "verificar", fase: "design-system", agente: "verificador-design", rodada: 2 }, "done", "VEREDITO: corrigir");
  assert.equal(d3.acao, "cartao");
  // pular a descoberta vai direto para a primeira fase de implementação
  const r = decidirFase(FE, e, "design-system", OPC_PULAR);
  assert.equal(e.atual, "layout");
  assert.equal(r.passo?.agente, "implementador");
  assert.equal(decidirFase(FE, e, "layout", OPC_APROVAR).passo?.fase, "elementos");
  // fabricante
  assert.equal(fabricanteDe("anthropic/claude-opus-5.5"), "anthropic");
  assert.equal(fabricanteDe("claude-sonnet-5-5"), "anthropic");
  assert.equal(fabricanteDe("openai/gpt-5.5"), "openai");
  assert.equal(fabricanteDe("gpt-5"), "openai");
  assert.equal(fabricanteDe("openrouter/google/gemini-3-pro"), "google");
});

// ---------------------------------------------------------------- fluxo pelo ProjectManager

test("descoberta: perguntar encerra e espera; resposta livre continua; concluir_fase vira cartão; aprovar avança", async () => {
  const { m, projects, el } = setup();
  // referências: pergunta (encerra a execução), depois conclui a fase com a resposta
  el.add("designer", () => [fauxText("Começo pelas referências."), fauxToolCall("perguntar", { pergunta: "Tem referências de interface?", opcoes: ["Tenho imagens", "Descrevo em palavras", "Não tenho"], recomendada: "Tenho imagens", anexos: true })], () => "não devia chegar aqui");
  el.add("designer", (ctx) => {
    assert.match(String((ctx.messages[0] as any).content), /Resposta do usuário à pergunta “Tem referências de interface\?”: Descrevo em palavras — tipo o Notion, sóbrio/);
    return [fauxToolCall("write_file", { path: "plano/front-end.md", content: "# Plano\n## 1. Referências\n- Direção sóbria, editorial, inspirada no Notion.\n" })];
  }, () => fauxToolCall("concluir_fase", { resumo: "Direção: sóbrio, editorial, como o Notion." }));
  const p = m.create({ name: "PDF", kind: "web", summary: "Visualizador de PDF minimalista com anotações, post-its e caneta.", benches: ["front-end"] });
  const st = await m.startBench(p.id, "front-end");
  assert.equal(st.agent, "designer");
  const q = await cartao(projects, p.id, (x) => x.ask!.kind === "question");
  assert.deepEqual(q.ask!.opts, ["Tenho imagens", "Descrevo em palavras", "Não tenho"]);
  assert.equal(q.ask!.recomendada, "Tenho imagens");
  assert.equal(q.ask!.livre, true);
  assert.equal(q.ask!.anexos, true);
  const b1 = await estado(projects, p.id, "waiting");
  assert.equal(b1.fase!.passo!.perguntou, true);
  assert.equal(b1.fase!.atual, "referencias");
  assert.match(el.pedidos[0].prompt, /O plano ainda não existe: crie-o agora/);
  assert.match(el.pedidos[0].prompt, /Modelo do plano/);
  // projeto web: o pedido diz a plataforma, e os artefatos ficam só no tamanho de computador
  assert.match(el.pedidos[0].prompt, /Plataforma: WEB, para a tela de computador\. .*só em desktop\. Não faça versão, amostra nem captura de celular/);
  // iniciar de novo enquanto espera: recusa com a mensagem certa
  await assert.rejects(m.startBench(p.id, "front-end"), /esperando a sua resposta/);
  // resposta fora das opções e texto livre
  assert.throws(() => m.decide(p.id, { messageId: q.id, answer: "Talvez" }), /fora das opções/);
  m.decide(p.id, { messageId: q.id, answer: "Descrevo em palavras", texto: "tipo o Notion, sóbrio" });
  const f = await cartao(projects, p.id, (x) => x.ask!.kind === "phase");
  assert.equal(f.ask!.fase, "referencias");
  assert.deepEqual(f.ask!.opts, ["Aprovar e seguir", "Pedir ajuste"]);
  assert.match(f.ask!.resumo!, /sóbrio, editorial/);
  assert.ok(existsSync(join(m.dirOf(projects.getProject(p.id)!), "plano/front-end.md")));
  const b2 = await estado(projects, p.id, "waiting");
  assert.ok(b2.decisions.some((d) => /tipo o Notion/.test(d.a)));
  // aprovar: a fase fica feita e a próxima (design system) começa
  el.add("designer", () => fauxToolCall("perguntar", { pergunta: "Paleta clara ou escura?", opcoes: ["Clara", "Escura"], recomendada: "Clara" }));
  m.decide(p.id, { messageId: f.id, answer: "Aprovar e seguir" });
  await cartao(projects, p.id, (x) => x.ask!.q === "Paleta clara ou escura?");
  const b3 = bancada(projects, p.id);
  assert.deepEqual(b3.fase!.aprovadas, ["referencias"]);
  assert.equal(b3.fase!.atual, "design-system");
  assert.equal(b3.steps[0].done, true);
  assert.equal(b3.steps[1].done, false);
  assert.match(el.pedidos.at(-1)!.prompt, /Fase atual: Design system/);
  assert.match(el.pedidos.at(-1)!.prompt, /Leia o plano antes de tudo/);
});

test("artefato da fase vai junto do cartão de aprovação", async () => {
  const { m, projects, el } = setup();
  el.add(
    "designer",
    () => [
      fauxToolCall("write_file", { path: "plano/front-end.md", content: "# Plano\n## 1. Referências\n- Direção visual limpa e editorial.\n" }),
      fauxToolCall("write_file", { path: "artefatos/direcao/index.html", content: "<!doctype html><title>Direção</title><h1>Direção</h1>" }),
    ],
    () => [fauxText("Vou apresentar a direção."), fauxToolCall("apresentar_artefato", { caminho: "artefatos/direcao/index.html", titulo: "Direção visual" })],
    () => fauxToolCall("concluir_fase", { resumo: "Direção apresentada no artefato." }),
  );
  const p = m.create({ name: "PDF", kind: "web", summary: "Visualizador de PDF.", benches: ["front-end"] });
  await m.startBench(p.id, "front-end");
  const f = await cartao(projects, p.id, (x) => x.ask!.kind === "phase");
  assert.equal(f.artefato?.id, "direcao");
  assert.equal(f.artefato?.titulo, "Direção visual");
  assert.equal(f.artefato?.versao, 1);
  // com a aprovação aberta, o chefe sabe da fase, do artefato e dos modelos (para responder perguntas)
  const ctxChefe = (m as any).contextText(p.id) as string;
  assert.match(ctxChefe, /Aprovação aberta: a bancada Front-end \(front-end\) espera o usuário aprovar a fase “Referências”/);
  assert.match(ctxChefe, /Artefato da fase: “Direção visual” \(versão 1, artefatos\/direcao\/index\.html\), feito pelo designer em /);
  assert.match(ctxChefe, /Modelos dos agentes da bancada: .*verificador-design/);
  // o que o usuário escreve vai para o chefe, não direto para a bancada: o cartão continua aberto
  m.send(p.id, "qual o modelo que fez o artefato?");
  assert.equal(projects.getMessage(p.id, f.id)!.ask!.picked, null);
  await sleep(1500);
  assert.equal(projects.getMessage(p.id, f.id)!.ask!.picked, null, "pergunta não vira ajuste");
  // o ajuste repassado pelo chefe pela porta pública está coberto em test/fluxo-chefe.test.ts (INC-01);
  // aqui testamos o fluxo de ajuste pelo botão/decisão da fase sobre o artefato
  el.add("designer", (ctx) => {
    const pr = String((ctx.messages[0] as any).content);
    assert.match(pr, /Ajuste pedido pelo usuário na fase “Referências”: título maior/);
    assert.match(pr, /artefato “Direção visual” \(artefatos\/direcao\/index\.html\)/);
    return fauxToolCall("concluir_fase", { resumo: "Título maior." });
  });
  m.decide(p.id, { messageId: f.id, answer: "Pedir ajuste", texto: "título maior" });
  const resp = projects.getMessage(p.id, f.id)!;
  assert.equal(resp.ask!.picked, "Pedir ajuste");
  assert.equal(resp.ask!.texto, "título maior");
  const f2 = await cartao(projects, p.id, (x) => x.ask!.kind === "phase" && x.id !== f.id);
  assert.match(f2.ask!.resumo!, /Título maior/);
  // aprovação repassada pelo chefe
  assert.deepEqual(extrairBancadas('```bancada\n{"bench":"front-end","aprovar":true}\n```').pedidos, [{ bench: "front-end", pedido: "", aprovar: true }]);
});

test("referências anexadas: a imagem vai para referencias/, a resposta só com imagens vale e o designer olha com ver_imagem", async () => {
  const { m, projects, el } = setup();
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  el.add("designer", () => fauxToolCall("perguntar", { pergunta: "Tem referências de interface?", opcoes: ["Tenho imagens", "Não tenho"], recomendada: "Tenho imagens", anexos: true }));
  el.add(
    "designer",
    (ctx) => {
      assert.match(String((ctx.messages[0] as any).content), /imagens: referencias\/notion\.png/);
      return fauxToolCall("ver_imagem", { caminho: "referencias/notion.png" });
    },
    (ctx) => {
      const r = ctx.messages.at(-1) as any;
      assert.equal(r.role, "toolResult");
      assert.deepEqual(r.content.find((c: any) => c.type === "image"), { type: "image", data: PNG, mimeType: "image/png" });
      return fauxToolCall("write_file", { path: "plano/front-end.md", content: "# Plano\n## 1. Referências\n- notion.png: tipografia\n" });
    },
    () => {
      return fauxToolCall("concluir_fase", { resumo: "Do Notion: tipografia e espaço em branco." });
    },
  );
  const p = m.create({ name: "PDF", kind: "web", summary: "Visualizador de PDF.", benches: ["front-end"] });
  await m.startBench(p.id, "front-end");
  const q = await cartao(projects, p.id, (x) => x.ask!.kind === "question");
  const up = m.salvarReferencia(p.id, { nome: "notion.png", dados: PNG });
  assert.equal(up.caminho, "referencias/notion.png");
  assert.throws(() => m.decide(p.id, { messageId: q.id, answer: "", anexos: ["src/x.png"] }), /referencias\//);
  m.decide(p.id, { messageId: q.id, answer: "", anexos: [up.caminho] });
  const respondida = projects.getMessage(p.id, q.id)!;
  assert.equal(respondida.ask!.picked, "Imagens anexadas");
  assert.deepEqual(respondida.ask!.anexados, ["referencias/notion.png"]);
  const f = await cartao(projects, p.id, (x) => x.ask!.kind === "phase");
  assert.match(f.ask!.resumo!, /Notion/);
});

test("verificador de design: escolhe sozinho um modelo de outro provedor, pede correção ao autor e o cartão da fase leva o parecer", async () => {
  const { m, projects, el } = setup();
  const p = m.create({ name: "PDF", kind: "web", summary: "Visualizador de PDF.", benches: ["front-end"] });
  // começa direto no design system
  const b0 = bancada(projects, p.id);
  b0.fase = { atual: "design-system", aprovadas: ["referencias"] };
  projects.saveBench(p.id, 0, b0);
  el.add(
    "designer",
    () => fauxToolCall("write_file", { path: "plano/front-end.md", content: "# Plano\n## 2. Design system\n- Paleta editorial neutra com contraste AA.\n" }),
    () => fauxToolCall("concluir_fase", { resumo: "Design system v1." }),
  );
  el.add("verificador-design", () => "VEREDITO: corrigir\nNOTAS: hierarquia 3/5\nCORRIGIR:\n- [botão primário] dois primários na mesma tela → deixe um\nSLOP: nenhum");
  el.add("designer", (ctx) => {
    const pr = String((ctx.messages[0] as any).content);
    assert.match(pr, /Rodada de correção 1 de 2/);
    assert.match(pr, /dois primários na mesma tela/);
    return fauxToolCall("concluir_fase", { resumo: "Design system v2: um primário por tela." });
  });
  el.add("verificador-design", () => "VEREDITO: aprovado\nNOTAS: hierarquia 5/5\nCORRIGIR:\nSLOP: nenhum");
  // o verificador cairia no mesmo provedor (anthropic): a bancada escolhe um de outro fabricante, avisa e segue sem perguntar
  await m.startBench(p.id, "front-end");
  const f = await cartao(projects, p.id, (x) => x.ask!.kind === "phase");
  assert.equal(f.ask!.fase, "design-system");
  assert.match(f.ask!.resumo!, /v2/);
  assert.match(f.ask!.parecer!, /VEREDITO: aprovado/);
  const escolhido = bancada(projects, p.id).fase!.modelos!["verificador-design"];
  assert.ok(escolhido && fabricanteDe(escolhido) !== "anthropic", escolhido);
  assert.ok(!projects.messages(p.id).some((x) => x.ask?.modeloPara), "não pergunta o modelo");
  assert.ok(projects.messages(p.id).some((x) => x.t.includes(escolhido) && /outro olhar/.test(x.t)));
  const verif = el.pedidos.filter((x) => x.agente === "verificador-design");
  assert.equal(verif.length, 2);
  assert.match(verif[0].prompt, /Responda SOMENTE com o parecer/);
  assert.match(verif[0].prompt, /AI slop/);
  // o chat mostra os pareceres
  assert.ok(projects.messages(p.id).some((x) => /Verificador de design .*pediu correções/.test(x.t)));
  assert.ok(projects.messages(p.id).some((x) => /Verificador de design .*aprovou/.test(x.t)));
});

test("implementação: definir_tarefas vira etapas; uma tarefa por execução com o verificador; checkpoint no fim da fase", async () => {
  const { m, projects, el } = setup();
  const p = m.create({ name: "PDF", kind: "web", summary: "Visualizador de PDF.", benches: ["front-end"] });
  const b0 = bancada(projects, p.id);
  b0.fase = { atual: "resumo", aprovadas: ["referencias", "design-system", "animacoes", "fluxo", "infra"], modelos: { "verificador-design": "openai/gpt-5.5" } };
  projects.saveBench(p.id, 0, b0);
  el.add(
    "designer",
    () => fauxToolCall("definir_tarefas", { fase: "layout", tarefas: [{ id: "estrutura", titulo: "Estrutura e rotas", foco: "só a grade e a navegação" }, { titulo: "Tela do leitor", foco: "só o mockup do leitor" }] }),
    () => fauxToolCall("definir_tarefas", { fase: "nao-existe", tarefas: [{ titulo: "x", foco: "y" }] }),
    (ctx) => {
      const last = ctx.messages[ctx.messages.length - 1] as any;
      assert.match(last.content[0].text, /fase de implementação desconhecida/);
      return fauxToolCall("concluir_fase", { resumo: "Plano fechado, 2 tarefas de layout." });
    },
  );
  await m.startBench(p.id, "front-end");
  const f = await cartao(projects, p.id, (x) => x.ask!.fase === "resumo");
  const b1 = bancada(projects, p.id);
  assert.deepEqual(b1.fase!.tarefas!.map((t) => t.id), ["estrutura", "layout-2"]);
  assert.ok(b1.steps.some((s) => s.t === "Layout em mockup: Estrutura e rotas"));
  // aprovar o resumo: tarefa 1 (implementador) → verificador → tarefa 2 → verificador → checkpoint da fase layout
  el.add("implementador", (ctx) => (assert.match(String((ctx.messages[0] as any).content), /Tarefa: Estrutura e rotas\nFoco: só a grade e a navegação/), fauxToolCall("write_file", { path: "public/estrutura.html", content: "<main></main>\n" })), () => "estrutura feita");
  el.add("verificador-design", () => "VEREDITO: aprovado");
  el.add("implementador", (ctx) => (assert.match(String((ctx.messages[0] as any).content), /Tarefa: Tela do leitor/), fauxToolCall("write_file", { path: "public/leitor.html", content: "<main></main>\n" })), () => "leitor feito");
  el.add("verificador-design", () => "VEREDITO: aprovado");
  m.decide(p.id, { messageId: f.id, answer: "Aprovar e seguir" });
  const ck = await cartao(projects, p.id, (x) => x.ask!.fase === "layout");
  assert.deepEqual(ck.ask!.opts, ["Aprovar e seguir", "Pedir ajuste"]);
  assert.match(ck.ask!.resumo!, /Estrutura e rotas/);
  const b2 = bancada(projects, p.id);
  assert.ok(b2.fase!.tarefas!.every((t) => t.feita));
  assert.equal(el.pedidos.filter((x) => x.agente === "implementador").length, 2);
  assert.equal(el.resta("implementador"), 0);
  // pedir ajuste na fase de implementação: o implementador refaz a fase com o pedido e volta ao cartão
  el.add("implementador", (ctx) => (assert.match(String((ctx.messages[0] as any).content), /Ajuste pedido pelo usuário na fase “Layout em mockup”: sidebar à esquerda/), fauxToolCall("write_file", { path: "public/leitor.html", content: "<aside></aside>\n" })), () => "ajustado");
  el.add("verificador-design", () => "VEREDITO: aprovado");
  m.decide(p.id, { messageId: ck.id, answer: "Pedir ajuste", texto: "sidebar à esquerda" });
  await cartao(projects, p.id, (x) => x.ask!.fase === "layout" && x.id !== ck.id);
});

test("reinício: a pergunta aberta continua respondível e a bancada volta a esperar", async () => {
  const db = join(tmp(), "armes.db");
  const { m, mk, projects, el } = setup(db);
  el.add("designer", () => fauxToolCall("perguntar", { pergunta: "Tem referências?", opcoes: ["Sim", "Não"], recomendada: "Sim" }));
  const p = m.create({ name: "PDF", kind: "web", summary: "Visualizador.", benches: ["front-end"] });
  await m.startBench(p.id, "front-end");
  const q = await cartao(projects, p.id);
  await estado(projects, p.id, "waiting");
  m.close();
  const m2 = mk();
  const b = bancada(projects, p.id);
  assert.equal(b.state, "waiting");
  assert.equal(b.pending?.ref, q.id);
  assert.equal(projects.getMessage(p.id, q.id)!.ask!.picked, null);
  el.add(
    "designer",
    () => fauxToolCall("write_file", { path: "plano/front-end.md", content: "# Plano\n## 1. Referências\n- Sem referências; direção sóbria.\n" }),
    () => fauxToolCall("concluir_fase", { resumo: "Sem referências; direção sóbria." }),
  );
  m2.decide(p.id, { messageId: q.id, answer: "Não" });
  await cartao(projects, p.id, (x) => x.ask!.kind === "phase");
  m2.close();
  assert.ok(readFileSync(db).length > 0);
});

// ---------------------------------------------------------------- chefe do projeto inicia bancadas

test("bloco bancada: extrai pedidos, recusa inválidos e some do texto ao vivo", () => {
  const ok = extrairBancadas('Vou começar.\n\n```bancada\n{"bench":"front-end","pedido":"Descoberta"}\n```\n```bancada\n{"bench":"front-end"}\n```');
  assert.deepEqual(ok.pedidos, [{ bench: "front-end", pedido: "Descoberta" }]);
  assert.equal(ok.text, "Vou começar.");
  assert.deepEqual(extrairBancadas("```bancada\n{quebrado}\n```").erros, ["o JSON do bloco bancada está quebrado"]);
  assert.deepEqual(extrairBancadas('```bancada\n{"pedido":"x"}\n```').erros, ["bloco bancada sem o id da bancada (bench)"]);
  assert.match(extrairBancadas('Ok\n```bancada\n{"bench":"a"').erros[0]!, /fechamento/);
  assert.equal(semBancadaAoVivo('Vou iniciar.\n```banc'), "Vou iniciar.\n");
  assert.equal(semBancadaAoVivo('Vou iniciar.\n```bancada\n{"bench":'), "Vou iniciar.\n");
});

test("chefe inicia bancadas: o cartão inicial começa a descoberta sem clicar em Iniciar; pedido de construir também", async () => {
  const { m, projects, el } = setup();
  el.add("designer", () => [fauxText("Começo pelas referências."), fauxToolCall("perguntar", { pergunta: "Tem referências de interface?", opcoes: ["Tenho imagens", "Não tenho"], recomendada: "Tenho imagens" })]);
  const p = m.create({ name: "PDF", kind: "web", summary: "Visualizador de PDF minimalista.", benches: ["front-end"] });
  const menu = projects.messages(p.id).find((x) => x.ask?.kind === "menu")!;
  assert.equal(menu.ask!.opts[0], "Começar pela descoberta do Front-end");
  assert.equal(menu.ask!.recomendada, "Começar pela descoberta do Front-end");
  m.decide(p.id, { messageId: menu.id, answer: menu.ask!.opts[0] });
  const q = await cartao(projects, p.id, (x) => x.ask!.kind === "question");
  assert.equal(q.ask!.q, "Tem referências de interface?");
  assert.equal(el.pedidos[0]?.agente, "designer");
  // a resposta do chefe não mostra o bloco; diz o que vai acontecer
  const fala = projects.messages(p.id).find((x) => x.from === "ai" && /vou iniciar a bancada Front-end/i.test(x.t))!;
  assert.ok(fala, "o chefe avisa que vai iniciar");
  assert.doesNotMatch(fala.t, /```/);

  // outro projeto: o usuário pede para construir o app; o chefe inicia a descoberta em vez de escrever código
  el.add("designer", () => [fauxToolCall("perguntar", { pergunta: "Qual o público?", opcoes: ["Só eu", "Equipe"], recomendada: "Só eu" })]);
  const p2 = m.create({ name: "PDF 2", kind: "web", summary: "Visualizador de PDF.", benches: ["front-end"] });
  m.send(p2.id, "Crie o aplicativo visualizador de PDF com anotações");
  const q2 = await cartao(projects, p2.id, (x) => x.ask!.kind === "question");
  assert.equal(q2.ask!.q, "Qual o público?");
  assert.ok(!projects.messages(p2.id).some((x) => x.ask?.kind === "approval"), "não abriu o plano do chefe (Planner/Implementer)");

});

test("chefe segue sozinho: quando uma bancada termina, ele inicia a próxima; no fim avisa que acabou", async () => {
  const { m, projects } = setup(":memory:", true);
  const p = m.create({ name: "Loja", kind: "web", summary: "Loja simples.", benches: ["banco-de-dados", "api"] });
  m.send(p.id, "Inicie a bancada Banco de dados");
  const st = (id: string) => projects.benches(p.id).find((b) => b.id === id)!.state;
  for (const t0 = Date.now(); Date.now() - t0 < 60_000 && st("api") !== "done"; ) await sleep(30);
  assert.equal(st("banco-de-dados"), "done");
  assert.equal(st("api"), "done", "o chefe iniciou a API depois do banco, sem o usuário pedir");
  for (const t0 = Date.now(); Date.now() - t0 < 30_000 && !projects.messages(p.id).some((x) => /chegou ao fim/.test(x.t)); ) await sleep(30);
  const msgs = projects.messages(p.id);
  assert.ok(msgs.some((x) => x.system && /^Banco de dados terminou\..*O chefe do projeto vai decidir/.test(x.t)), "o aviso aparece como nota do sistema");
  assert.ok(!msgs.some((x) => x.from === "me" && x.t.startsWith("Aviso do Armes")), "o aviso não aparece como fala do usuário");
  assert.ok(msgs.some((x) => /Sigo para a bancada API/.test(x.t)));
  assert.ok(msgs.some((x) => /chegou ao fim/.test(x.t)), "no fim o chefe avisa que tudo terminou");
  // limite de avisos seguidos (CHEF-13: teto de segurança 12): sem o usuário falar, o chefe para de encadear
  (m as any).live(p.id).avisos = MAX_AVISOS_SEGUIDOS;
  (m as any).avisarChefe(p.id, "api");
  assert.ok(projects.messages(p.id).some((x) => x.system && new RegExp(`seguiu sozinho ${MAX_AVISOS_SEGUIDOS} vezes`).test(x.t)));
});

test("excluir projeto: pede o nome exato, para o que roda, apaga a pasta e tudo do banco", async () => {
  const { m, mk, projects } = setup();
  const p = m.create({ name: "Apagar", kind: "web", summary: "Teste.", benches: ["banco-de-dados", "api"] });
  const keep = m.create({ name: "Fica", kind: "web", summary: "Teste.", benches: ["api"] });
  m.send(p.id, "Inicie a bancada Banco de dados");
  const dir = m.dirOf(projects.getProject(p.id)!);
  for (const t0 = Date.now(); Date.now() - t0 < 30_000 && !projects.benches(p.id).some((b) => b.lastRun); ) await sleep(30);
  assert.ok(existsSync(dir));
  const store = (m as any).o.store;
  assert.ok(store.listSessions().some((s: any) => s.id.startsWith(`projeto:${p.id}:`)));
  // arquivo somente leitura (o git grava os objetos dos snapshots assim) e um arquivo aberto, que segura a pasta no Windows
  mkdirSync(join(dir, ".armes", "ro"), { recursive: true });
  writeFileSync(join(dir, ".armes", "ro", "obj"), "x");
  chmodSync(join(dir, ".armes", "ro", "obj"), 0o444);
  if (process.platform === "win32") {
    const fd = openSync(join(dir, "README.md"), "r");
    await assert.rejects(m.excluir(p.id, "Apagar"), (e: any) => e.status === 409 && /aberta em outro programa/.test(e.message) && /nada foi apagado/.test(e.message));
    closeSync(fd);
    assert.ok(projects.getProject(p.id) && existsSync(join(dir, "README.md")), "o projeto fica inteiro");
  }
  await assert.rejects(m.excluir(p.id, "apagar"), /nome exato/);
  await assert.rejects(m.excluir(p.id, undefined), /nome exato/);
  const r = await m.excluir(p.id, "Apagar");
  assert.deepEqual(r, { ok: true, excluido: p.id, nome: "Apagar" });
  assert.ok(!existsSync(dir), "a pasta sumiu");
  assert.equal(projects.getProject(p.id), undefined);
  assert.equal(projects.messages(p.id).length, 0);
  assert.equal(projects.benches(p.id).length, 0);
  assert.ok(!store.listSessions().some((s: any) => s.id.startsWith(`projeto:${p.id}:`)), "as sessões do projeto saíram");
  assert.ok(projects.getProject(keep.id), "o outro projeto continua");
  assert.ok(existsSync(m.dirOf(projects.getProject(keep.id)!)));
  assert.throws(() => m.view(p.id), (e: any) => e.status === 404);
  assert.deepEqual(readdirSync(join(dir, "..")).filter((x) => x.startsWith(".excluindo-")), [], "a pasta renomeada também saiu");
  // sobra de uma exclusão que não terminou: a próxima abertura apaga
  const sobra = join(dir, "..", ".excluindo-velho-1");
  mkdirSync(join(sobra, "a"), { recursive: true });
  writeFileSync(join(sobra, "a", "b"), "x");
  chmodSync(join(sobra, "a", "b"), 0o444);
  mk();
  assert.ok(!existsSync(sobra));
});

test("limite de turnos: o designer recebe o aviso perto do fim; ao bater no limite, o app continua sozinho uma vez, de onde parou", async () => {
  const { m, projects, el } = setup();
  const avisos: boolean[] = [];
  const longos = Array.from({ length: 60 }, (_, i) => (ctx: Context) => {
    if (i === 59) avisos.push(ctx.messages.some((x: any) => typeof x.content === "string" && /\[turnos\] Restam 5 turnos de 60/.test(x.content)));
    return fauxToolCall("write_file", { path: `artefatos/animacoes/parte-${i}.css`, content: `/* ${i} */` });
  });
  el.add("designer", ...longos);
  el.add("designer", () => fauxToolCall("perguntar", { pergunta: "Animação: pouco ou normal?", opcoes: ["Pouco", "Normal"], recomendada: "Pouco" }));
  const p = m.create({ name: "Turnos", kind: "web", benches: ["front-end"] });
  await m.startBench(p.id, "front-end");
  await cartao(projects, p.id, (x) => x.ask!.q === "Animação: pouco ou normal?", 120_000);
  assert.deepEqual(avisos, [true], "no turno 55 o agente soube que faltavam 5");
  assert.equal(el.pedidos.length, 2);
  assert.match(el.pedidos[1].prompt, /Continuação: a execução anterior deste passo parou antes de entregar \(.*limite de 60 turnos\)\. O que ela gravou continua na pasta/);
  assert.ok(projects.messages(p.id).some((x) => x.system && /chegou ao limite de turnos antes de entregar\. Continuando de onde parou/.test(x.t)));
  const b = bancada(projects, p.id);
  assert.equal(b.fase!.passo!.retomadas, 1);
  assert.ok(existsSync(join(m.dirOf(projects.getProject(p.id)!), "artefatos/animacoes/parte-59.css")), "o que a primeira execução gravou ficou");
});

test("pergunta da bancada respondida ao chefe: a resposta vai para a pergunta aberta, sem tentar iniciar a bancada de novo", async () => {
  const opts = ["Pouco", "Moderado", "Bastante"];
  assert.deepEqual(opcoesDaResposta(opts, false, undefined, "pouco, pode seguir"), ["Pouco"]);
  assert.deepEqual(opcoesDaResposta(opts, false, "moderado"), ["Moderado"]);
  assert.deepEqual(opcoesDaResposta(opts, false, undefined, "entre pouco e moderado"), [], "duas citadas numa pergunta de uma opção: nenhuma");
  assert.deepEqual(opcoesDaResposta(["Clara", "Escura"], true, undefined, "clara e escura"), ["Clara", "Escura"]);

  const { m, projects, el } = setup();
  el.add("designer", () => fauxToolCall("perguntar", { pergunta: "Qual nível de animação você quer para o leitor?", opcoes: opts, recomendada: "Pouco" }));
  const p = m.create({ name: "PDF", kind: "web", benches: ["front-end"] });
  await m.startBench(p.id, "front-end");
  const q = await cartao(projects, p.id, (x) => x.ask!.kind === "question");
  await estado(projects, p.id, "waiting");
  // o chefe vê a pergunta no contexto
  assert.match((m as any).contextText(p.id), /Pergunta aberta: a bancada Front-end \(front-end\) espera a resposta do usuário a “Qual nível de animação você quer para o leitor\?”\. Opções: Pouco; Moderado; Bastante \(recomendada: Pouco\)/);
  el.add(
    "designer",
    (ctx) => {
      assert.match(String((ctx.messages[0] as any).content), /Resposta do usuário à pergunta “Qual nível de animação você quer para o leitor\?”: Pouco/);
      return fauxToolCall("write_file", { path: "plano/front-end.md", content: "# Plano\n## 1. Referências\n- Animação pouco intensa e visual limpo.\n" });
    },
    () => fauxToolCall("concluir_fase", { resumo: "Animação: pouco." }),
  );
  // pela porta pública `send`: o demoBancadaReply repassa a resposta à pergunta aberta (INC-01)
  m.send(p.id, "pouco, pode seguir");
  for (const t0 = Date.now(); Date.now() - t0 < 15_000 && !projects.getMessage(p.id, q.id)!.ask!.picked; ) await sleep(20);
  assert.equal(projects.getMessage(p.id, q.id)!.ask!.picked, "Pouco");
  assert.ok(!projects.messages(p.id).some((x) => /Não consegui iniciar/.test(x.t)));
  await cartao(projects, p.id, (x) => x.ask!.kind === "phase");
  assert.deepEqual(extrairBancadas('```bancada\n{"bench":"front-end","resposta":"Pouco","pedido":"pode seguir"}\n```').pedidos, [{ bench: "front-end", pedido: "pode seguir", resposta: "Pouco" }]);
});
