/**
 * Testes unitários e de integração determinísticos (US$ 0) das portas da Onda 0:
 * INC-07(a), INC-05, INC-52, INC-57, CHEF-21, ECON-22, INC-36, INC-53, ECON-05a, ECON-10 e INC-27.
 */
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fauxToolCall } from "@earendil-works/pi-ai";
import { AuditLog } from "../src/agent/permissions.js";
import { Ajustes } from "../src/ajustes/index.js";
import { scriptDriver } from "../src/core/agent-driver.js";
import { limitesDaBancada, limitesDoChat, loadConfig, ROOT } from "../src/core/config.js";
import { demoBancadaReply } from "../src/core/demo.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { classificarComando } from "../src/core/loop/comando.js";
import { Store } from "../src/core/store.js";
import { montarCartaoConferencia, montarCartaoParada, podeRetomarAutomaticamente, validarCartao } from "../src/projects/cartoes.js";
import { lerParecer, validarPergunta } from "../src/projects/fases.js";
import { ensureGitignore, ProjectManager, type SnapshotOps } from "../src/projects/manager.js";
import { extrairBancadas } from "../src/projects/orquestracao.js";
import { ProjectStore } from "../src/projects/store.js";

const BANCADAS = resolve(ROOT, "bancadas");
const fakeSnap = (): SnapshotOps => {
  let n = 0;
  return {
    create: async (_d, l) => ({ ok: true, id: `s-${++n}`, label: l, date: new Date().toISOString() }),
    restore: async () => ({ ok: true, restored: 0, removed: 0 }),
    sameTree: async () => false,
  };
};

// ---------------------------------------------------------------- INC-07(a): classificarComando

test("INC-07(a): classificarComando distingue verificação, recusa, tempo, 0 failed e console.error em cat", () => {
  const recusa = classificarComando("bash", { command: "npm test" }, "erro: permissão negada pelo usuário");
  assert.equal(recusa.verificacao, true);
  assert.equal(recusa.resultado, "recusado");

  const tempo = classificarComando("bash", { command: "npm test" }, "rodando...\n[exit null]");
  assert.equal(tempo.resultado, "tempo");

  const zeroFailed = classificarComando("bash", { command: "npm test" }, "12 passed, 0 failed\n[exit 0]");
  assert.equal(zeroFailed.verificacao, true);
  assert.equal(zeroFailed.resultado, "passou");

  const catConsoleErr = classificarComando("bash", { command: "cat src/app.ts" }, "console.error: falha\n[exit 0]");
  assert.equal(catConsoleErr.verificacao, false);
  assert.equal(catConsoleErr.resultado, "passou");

  const falhou = classificarComando("bash", { command: "node --test test/a.test.ts" }, "ℹ fail 2\n[exit 1]");
  assert.equal(falhou.verificacao, true);
  assert.equal(falhou.resultado, "falhou");
});

// ---------------------------------------------------------------- INC-05: lerParecer fail-closed

test("INC-05: lerParecer recusa texto vazio e prosa sem VEREDITO, e gera aviso em nota baixa/SLOP junto de aprovado", () => {
  const vazio = lerParecer("");
  assert.equal(vazio.veredito, "inconclusivo");
  assert.equal(vazio.aprovado, false);

  const prosa = lerParecer("A hierarquia visual está confusa e faltam estados de erro.");
  assert.equal(prosa.veredito, "inconclusivo");
  assert.equal(prosa.aprovado, false);

  const contraditorio = lerParecer("VEREDITO: aprovado\nNOTAS: contraste 2/5, hierarquia 5/5\nSLOP: gradiente roxo genérico");
  assert.equal(contraditorio.veredito, "aprovado");
  assert.ok(contraditorio.avisos.length >= 2);
});

// ---------------------------------------------------------------- INC-52: validarPergunta (2 a 4 opções + recomendada obrigatória)

test("INC-52: validarPergunta exige 2 a 4 opções e recomendada obrigatória", () => {
  assert.equal(typeof validarPergunta({ pergunta: "Qual?", opcoes: ["Só uma"], recomendada: "Só uma" }), "string");
  assert.equal(typeof validarPergunta({ pergunta: "Qual?", opcoes: ["A", "B", "C", "D", "E"], recomendada: "A" }), "string");
  assert.equal(typeof validarPergunta({ pergunta: "Qual?", opcoes: ["A", "B"] }), "string");
  const ok = validarPergunta({ pergunta: "Qual tema?", opcoes: ["Claro", "Escuro"], recomendada: "Claro" });
  assert.equal(typeof ok, "object");
  if (typeof ok === "object") assert.equal(ok.recomendada, "Claro");
});

// ---------------------------------------------------------------- INC-57 + demoBancadaReply

test("INC-57: bloco bancada duplicado entra em erros", () => {
  const txt = '```bancada\n{"bench":"api","pedido":"um"}\n```\n```bancada\n{"bench":"api","pedido":"dois"}\n```';
  const ex = extrairBancadas(txt);
  assert.equal(ex.pedidos.length, 1);
  assert.equal(ex.erros.length, 1);
  assert.match(ex.erros[0], /duplicado/i);
});

test("INC-01 demo: demoBancadaReply emite aprovar:true e resposta quando há cartão aberto no contexto", () => {
  const ctxApr = "Bancadas: Front-end (esperando o usuário).\nIds das bancadas: Front-end = front-end.\nAprovação aberta: a bancada Front-end (front-end) espera o usuário aprovar a fase “Referências”.";
  const rApr = demoBancadaReply("pode seguir", ctxApr)!;
  const exApr = extrairBancadas(rApr);
  assert.equal(exApr.pedidos[0]?.aprovar, true);

  const ctxPerg = "Bancadas: Front-end (esperando o usuário).\nIds das bancadas: Front-end = front-end.\nPergunta aberta: a bancada Front-end (front-end) espera a resposta do usuário a “Qual nível?”. Opções: Pouco; Moderado (recomendada: Pouco); aceita resposta livre.";
  const rPerg = demoBancadaReply("a recomendada", ctxPerg)!;
  const exPerg = extrairBancadas(rPerg);
  assert.equal(exPerg.pedidos[0]?.resposta, "Pouco");
});

// ---------------------------------------------------------------- ECON-22 + limitesDoChat

test("ECON-22: trava por tier (0,50 / 1,50 / 3,00) e limite do usuário vence", () => {
  const cfg = loadConfig();
  assert.equal(limitesDaBancada(cfg.stop, "light").maxUsd, 0.5);
  assert.equal(limitesDaBancada(cfg.stop, "medium").maxUsd, 1.5);
  assert.equal(limitesDaBancada(cfg.stop, "heavy").maxUsd, 3.0);
  // limite manual do usuário vence todos
  assert.equal(limitesDaBancada(cfg.stop, "heavy", 0.9).maxUsd, 0.9);
  assert.ok(limitesDoChat(cfg.stop).maxIterations >= 22);
});

// ---------------------------------------------------------------- CHEF-21 + INC-21: motor de cartões e reconciliação pós-reinício

test("CHEF-21: cartões pós-execução validam recomendada e sobrevivem ao reinício em bancada sem fases", () => {
  const cParada = montarCartaoParada({ id: "p1", benchId: "api", benchName: "API", stopKind: "usd", custo: "US$ 1.50", arquivos: ["src/a.ts"] });
  assert.equal(validarCartao(cParada.ask), null);
  const cConf = montarCartaoConferencia({ id: "c1", benchId: "api", benchName: "API", verificacao: { veredito: "fail", comando: "npm test", saida: "fail 1" } });
  assert.equal(validarCartao(cConf.ask), null);
  assert.equal(podeRetomarAutomaticamente("maxTurns", 0), true);
  assert.equal(podeRetomarAutomaticamente("time", 0), true);
  assert.equal(podeRetomarAutomaticamente("provider", 0), true);
  assert.equal(podeRetomarAutomaticamente("usd", 0), false);
  assert.equal(podeRetomarAutomaticamente("repeat", 0), false);
  assert.equal(podeRetomarAutomaticamente("maxTurns", 1), false);

  // persistência e reconcile com banco real em disco (sem fases!)
  const dataDir = mkdtempSync(join(tmpdir(), "armes-reconcile-"));
  const dbPath = join(dataDir, "armes.db");
  const cfg = loadConfig();
  const makeMgr = () =>
    new ProjectManager({
      cfg,
      store: new Store(dbPath),
      projects: new ProjectStore(dbPath),
      makeLlm: (c) => new Llm(c ?? cfg, "demo"),
      projectsDir: join(dataDir, "projetos"),
      bancadasDir: BANCADAS,
      chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
      audit: new AuditLog(),
      snapshot: fakeSnap(),
    });
  const m1 = makeMgr();
  const p = m1.create({ name: "Reconcile", kind: "web", benches: ["api"] });
  // grava cartão de parada aberto numa bancada SEM fases
  const ps1 = new ProjectStore(dbPath);
  ps1.saveMessage(p.id, { id: "parada-1", from: "ai", bench: "api", ts: Date.now(), t: cParada.texto, ask: { ...cParada.ask, ref: "parada-1" } });
  // simula reinício do app (nova instância do ProjectManager lê o mesmo banco e roda reconcile)
  const m2 = makeMgr();
  const v = m2.view(p.id);
  const api = v.benches.find((b) => b.id === "api")!;
  assert.equal(api.state, "waiting", "bancada sem fases com cartão pós-execução aberto deve voltar em waiting");
  assert.equal(api.pending?.kind, "parada");
  const resp = m2.decide(p.id, { messageId: "parada-1", answer: "Parar aqui" });
  assert.equal(resp.ok, true);
});

// ---------------------------------------------------------------- INC-58 + INC-53 + INC-36 + ECON-10 + ECON-05a

test("INC-58: ensureGitignore adiciona .armes/ e .scratch/", () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-gi-"));
  ensureGitignore(dir);
  ensureGitignore(dir);
  const txt = import("node:fs").then((fs) => fs.readFileSync(join(dir, ".gitignore"), "utf8"));
  return txt.then((s) => {
    assert.match(s, /^\.armes\/$/m);
    assert.match(s, /^\.scratch\/$/m);
  });
});

test("INC-53 + INC-36 + ECON-10 + ECON-05a: consulta sem BANCADA_HELP, read_file cortado em 30k e bancada sem summarize LLM", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "armes-o0-"));
  const cfg = loadConfig();
  let llmNonToolCalls = 0;
  const projects = new ProjectStore(":memory:");
  let readOutLen = 0;
  const m = new ProjectManager({
    cfg,
    store: new Store(":memory:"),
    projects,
    makeLlm: (c) => {
      const llm = new Llm(c ?? cfg, "demo");
      const run = llm.run.bind(llm);
      llm.run = async (call) => {
        llmNonToolCalls++;
        return run(call);
      };
      return llm;
    },
    projectsDir: join(dataDir, "projetos"),
    bancadasDir: BANCADAS,
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
    ajustes: new Ajustes({ cfg, dataDir, dbPath: ":memory:", repoTecnicasDir: resolve(ROOT, "tecnicas"), eccDir: join(BANCADAS, "ecc") }),
    defaultPermissionMode: "autonomous",
    snapshot: fakeSnap(),
    toolDriver: () =>
      scriptDriver([
        () => fauxToolCall("read_file", { path: "grande.txt" }),
        (ctx) => {
          const last = ctx.messages.at(-1) as any;
          readOutLen = String(last.content[0].text).length;
          return fauxToolCall("write_file", { path: "src/ok.ts", content: "export const ok = 1;\n" });
        },
        () => fauxToolCall("bash", { command: "node -e \"console.log(1)\"" }),
        () => "concluído",
      ]),
  });

  const p = m.create({ name: "App", kind: "web", summary: "Resumo importante do projeto.", benches: ["api"] });
  // INC-53: contexto em modo consulta não leva BANCADA_HELP
  const ctxConsulta = (m as any).contextText(p.id, { consulta: true }) as string;
  assert.doesNotMatch(ctxConsulta, /BANCADA_HELP|Você ORQUESTRA as bancadas/);
  assert.match(ctxConsulta, /Resumo importante do projeto/);

  // ECON-10: arquivo de 100k caracteres cortado para ~30k no read_file da bancada
  const dir = join(dataDir, "projetos", p.slug);
  writeFileSync(join(dir, "grande.txt"), "linha de teste\n".repeat(7000));
  await m.startBench(p.id, "api", "Leia grande.txt e crie src/ok.ts");
  for (let i = 0; i < 200; i++) {
    if (projects.benches(p.id).find((b) => b.id === "api")?.state === "done") break;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.ok(readOutLen > 0 && readOutLen <= 31_000, `read_file deve respeitar teto ~30k (veio ${readOutLen})`);
  // ECON-05a: passo de bancada sem chamada extra (summarize) nem "Entendi como uma tarefa"
  assert.equal(llmNonToolCalls, 0, "passo de bancada não deve chamar summarize LLM");
  assert.equal(projects.messages(p.id).some((x) => /Entendi como uma tarefa/i.test(x.t)), false);

  // INC-27: "Pedir ajuste" no cartão approval do TAREFA envia a próxima mensagem do chat direto como revise
  const chatRes = await (async () => {
    let plannerCalls = 0;
    let segundoPromptPlanner = "";
    const d2 = mkdtempSync(join(tmpdir(), "armes-inc27-"));
    const ps2 = new ProjectStore(":memory:");
    const m2 = new ProjectManager({
      cfg,
      store: new Store(":memory:"),
      projects: ps2,
      makeLlm: (c) => {
        const llm = new Llm(c ?? cfg, "demo");
        const run = llm.run.bind(llm);
        llm.run = async (call) => {
          if (call.agent === "Commander-router") {
            const reply = "TAREFA: criar módulo de ajuda";
            call.onDelta?.(reply);
            return { text: reply, model: "roteiro", usage: { input: 5, output: 5, costUsd: 0 } };
          }
          return run(call);
        };
        return llm;
      },
      projectsDir: join(d2, "projetos"),
      bancadasDir: BANCADAS,
      chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
      audit: new AuditLog(),
      ajustes: new Ajustes({ cfg, dataDir: d2, dbPath: ":memory:", repoTecnicasDir: resolve(ROOT, "tecnicas"), eccDir: join(BANCADAS, "ecc") }),
      defaultPermissionMode: "autonomous",
      snapshot: fakeSnap(),
      toolDriver: (spec) =>
        scriptDriver([
          (ctx) => {
            if (spec.agent === "Planner") {
              plannerCalls++;
              if (plannerCalls === 2) segundoPromptPlanner = String((ctx.messages[0] as any).content);
              return `Plano v${plannerCalls}`;
            }
            return "Implementado.";
          },
        ]),
    });
    const pr = m2.create({ name: "AjusteTarefa", kind: "web", summary: "App", benches: [] });
    m2.send(pr.id, "crie um módulo de ajuda");
    let ap1: any;
    for (let i = 0; i < 200 && !ap1; i++) {
      ap1 = ps2.messages(pr.id).find((x) => x.ask?.kind === "approval" && !x.ask.picked);
      await new Promise((r) => setTimeout(r, 15));
    }
    assert.ok(ap1, "cartão de aprovação do TAREFA deve abrir");
    assert.deepEqual(ap1.ask.opts, ["Aprovar", "Pedir ajuste"]);
    // clica Pedir ajuste -> próxima fala do chat vai direto como feedback literal do Planner
    const dRes = m2.decide(pr.id, { messageId: ap1.id, answer: "Pedir ajuste" });
    assert.equal(dRes.ok, true);
    m2.send(pr.id, "inclua também exemplos de erro");
    for (let i = 0; i < 200 && plannerCalls < 2; i++) await new Promise((r) => setTimeout(r, 15));
    return { plannerCalls, segundoPromptPlanner };
  })();
  assert.equal(chatRes.plannerCalls, 2, "Planner deve rodar segunda vez após Pedir ajuste + fala no chat");
  assert.match(chatRes.segundoPromptPlanner, /inclua também exemplos de erro/);
});

test("INC-31: técnica ferramentas-app altera write_file no app (bancada e TAREFA) sem mudar AGENT_PROFILE_V17", async () => {
  const { PARITY_RICH_TOOLS } = await import("../src/agent/profile.js");
  const wfBench = PARITY_RICH_TOOLS.find((t) => t.name === "write_file")!.description;
  assert.match(wfBench, /Não grave nos arquivos de teste visíveis/, "bench v17 permanece intacto");

  const dataDir = mkdtempSync(join(tmpdir(), "armes-inc31-"));
  const cfg = loadConfig();
  const aj = new Ajustes({ cfg, dataDir, dbPath: ":memory:", repoTecnicasDir: resolve(ROOT, "tecnicas"), eccDir: join(BANCADAS, "ecc") });
  const m = new ProjectManager({
    cfg,
    store: new Store(":memory:"),
    projects: new ProjectStore(":memory:"),
    makeLlm: (c) => new Llm(c ?? cfg, "demo"),
    projectsDir: join(dataDir, "projetos"),
    bancadasDir: BANCADAS,
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
    ajustes: aj,
    snapshot: fakeSnap(),
  });
  // bancada: ajusteDe aplica ferramentas-app
  const defApi = (m as any).lib.bancadas.find((b: any) => b.id === "api");
  const principal = defApi.agentes.find((a: any) => a.principal);
  const ajusteApi = m.config.ajusteDe(defApi, principal);
  assert.ok(ajusteApi?.descricoes?.write_file, "bancada deve receber descrição de write_file do app");
  assert.doesNotMatch(ajusteApi!.descricoes!.write_file!, /Não grave nos arquivos de teste visíveis/);
  // TAREFA (chatFlow): nó de escrita recebe descricoes do app
  const chatWf = (m as any).chatFlow();
  const buildNode = chatWf.nodes.find((n: any) => n.id === "build");
  assert.ok(buildNode?.descricoes?.write_file, "TAREFA (build) deve receber descrição de write_file do app");
  assert.doesNotMatch(buildNode.descricoes.write_file, /Não grave nos arquivos de teste visíveis/);
});
