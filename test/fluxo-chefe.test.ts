/**
 * Testes de fluxo do chefe pela porta pública (`send`, `decide`, `startBench`, eventos) — ECON-17a.
 * Usa snapshot falso em memória para rodar rápido sem git, mais um único teste com git real.
 * Cobre os defeitos da Onda 0A: INC-01, INC-04, INC-05, INC-06, INC-13, INC-14, INC-20 e INC-21.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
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
import { ProjectManager, type SnapshotOps } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";

const BANCADAS = resolve(ROOT, "bancadas");
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function ate<T>(f: () => T | undefined | null | false, oque: string, ms = 15_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(15)) {
    const v = f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

export function fakeSnapshots(): SnapshotOps {
  let seq = 0;
  return {
    create: async (_dir, label) => ({ ok: true, id: `snap-${++seq}`, label, date: new Date().toISOString() }),
    restore: async () => ({ ok: true, restored: 1, removed: 0 }),
    sameTree: async () => false,
  };
}

interface SetupOpts {
  /** resposta do chefe (Commander-router), fixa ou função do prompt */
  chefe?: string | ((prompt: string) => string);
  /** modo de permissão */
  permissionMode?: "autonomous" | "acceptEdits" | "default";
  /** ajustar cfg antes de criar o manager */
  editCfg?: (cfg: ReturnType<typeof loadConfig>) => void;
  /** usar git real em vez do snapshot falso */
  realGit?: boolean;
  /** preço alto por milhão de tokens no driver roteirizado (para forçar parada por usd) */
  price?: { input: number; output: number };
}

function setup(opts: SetupOpts = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), "armes-fluxo-"));
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 200, maxSeconds: 900 };
  opts.editCfg?.(cfg);
  const ajustes = new Ajustes({ cfg, dataDir, dbPath: ":memory:", repoTecnicasDir: resolve(ROOT, "tecnicas"), eccDir: join(BANCADAS, "ecc") });
  const roteiros: ((ctx: Context, n: number) => unknown)[] = [];
  const pedidos: { agent: string; prompt: string }[] = [];
  const chefePrompts: string[] = [];

  const toolDriver = (spec: { agent: string }) => {
    const fn = roteiros.shift() ?? (() => "nada a fazer");
    const turns: ((ctx: Context, n: number) => unknown)[] = [];
    // permite registrar roteiro multi-turno quando o handler retorna um array de passos, ou single-turn por padrão
    const res = fn as ((ctx: Context, n: number) => unknown) & { multi?: ((ctx: Context, n: number) => unknown)[] };
    const list = res.multi ?? [res];
    for (const step of list) {
      turns.push((ctx: Context, n: number) => {
        if (n === 0) pedidos.push({ agent: spec.agent, prompt: String((ctx.messages[0] as any).content) });
        return step(ctx, n);
      });
    }
    return scriptDriver(turns as any, {
      tokensPerSecond: 0,
      model: spec.agent.includes("verificador") ? "openai/gpt-5.4-mini" : "anthropic/claude-sonnet-5.5",
      ...(opts.price ? { price: opts.price } : {}),
    });
  };

  const store = new Store(":memory:");
  const projects = new ProjectStore(":memory:");
  const makeLlm = (c?: ReturnType<typeof loadConfig>) => {
    const llm = new Llm(c ?? cfg, "demo");
    const run = llm.run.bind(llm);
    llm.run = async (call) => {
      if (call.agent !== "Commander-router") return run(call);
      chefePrompts.push(call.prompt);
      if (opts.chefe !== undefined) {
        const reply = typeof opts.chefe === "function" ? opts.chefe(call.prompt) : opts.chefe;
        call.onDelta?.(reply);
        return { text: reply, model: "roteiro", usage: { input: 10, output: 10, costUsd: 0 } };
      }
      return run(call);
    };
    return llm;
  };

  const m = new ProjectManager({
    cfg,
    store,
    projects,
    makeLlm,
    projectsDir: join(dataDir, "projetos"),
    bancadasDir: BANCADAS,
    userBancadasDir: join(dataDir, "bancadas"),
    propostasFile: join(dataDir, "propostas.json"),
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
    ajustes,
    defaultPermissionMode: opts.permissionMode ?? "autonomous",
    toolDriver: toolDriver as never,
    ...(opts.realGit ? {} : { snapshot: fakeSnapshots() }),
  });

  const multi = (...steps: ((ctx: Context, n: number) => unknown)[]) => {
    const fn = Object.assign(() => "", { multi: steps });
    roteiros.push(fn);
  };

  return { m, store, projects, ajustes, roteiros, multi, pedidos, chefePrompts, dataDir, cfg };
}

// ---------------------------------------------------------------- INC-01: repasse do chefe pela porta pública

async function casoInc01(kind: "phase" | "question", falaDoUsuario: string, bloco: object) {
  const fala = `Certo.\n\n\`\`\`bancada\n${JSON.stringify(bloco)}\n\`\`\``;
  const { m, projects, multi, pedidos } = setup({ chefe: fala });
  if (kind === "phase") {
    multi(
      () => fauxToolCall("write_file", { path: "plano/front-end.md", content: "# Plano\n\n## Referências\n- Direção editorial sóbria com contraste alto.\n" }),
      () => fauxToolCall("concluir_fase", { resumo: "Direção sóbria." }),
    );
  } else {
    multi(() => fauxToolCall("perguntar", { pergunta: "Qual nível de animação?", opcoes: ["Pouco", "Moderado", "Bastante"], recomendada: "Pouco" }));
  }
  multi(() => fauxToolCall("concluir_fase", { resumo: "Segunda execução." }));
  const p = m.create({ name: "PDF", kind: "web", summary: "Leitor de PDF.", benches: ["front-end"] });
  await m.startBench(p.id, "front-end");
  const card = await ate(() => projects.messages(p.id).find((x) => x.ask && !x.ask.picked && x.ask.bench && x.ask.kind === kind), `cartão ${kind}`);
  await ate(() => projects.benches(p.id).some((b) => b.state === "waiting"), "bancada esperando");
  m.send(p.id, falaDoUsuario);
  const fim = await ate(() => {
    const ask = projects.getMessage(p.id, card.id)!.ask!;
    const erro = projects.messages(p.id).find((x) => /Não consegui iniciar/.test(x.t))?.t;
    return (ask.picked || erro) && { escolha: ask.picked, texto: ask.texto, erro };
  }, "desfecho do cartão");
  const segundo = fim.escolha ? await ate(() => pedidos[1]?.prompt, "segunda execução") : "";
  return { ...fim, faseSeguinte: /Fase atual: ([^.]+)\./.exec(segundo)?.[1] };
}

test("INC-01 controle: ajuste repassado pelo chefe chega ao cartão", async () => {
  const r = await casoInc01("phase", "aumenta o título", { bench: "front-end", pedido: "título maior" });
  assert.deepEqual([r.escolha, r.texto, r.faseSeguinte], ["Pedir ajuste", "título maior", "Referências"]);
});

test("INC-01: aprovar com comentário aprova a fase pelo chat", async () => {
  const r = await casoInc01("phase", "pode seguir", { bench: "front-end", aprovar: true, pedido: "pode seguir" });
  assert.deepEqual([r.escolha, r.faseSeguinte], ["Aprovar e seguir", "Design system"]);
});

test("INC-01: aprovar sem comentário aprova a fase pelo chat", async () => {
  const r = await casoInc01("phase", "pode seguir", { bench: "front-end", aprovar: true });
  assert.equal(r.erro, undefined);
  assert.deepEqual([r.escolha, r.faseSeguinte], ["Aprovar e seguir", "Design system"]);
});

test("INC-01: resposta com opção e detalhe guarda os dois", async () => {
  const r = await casoInc01("question", "a recomendada, o mais leve possível", { bench: "front-end", resposta: "Pouco", pedido: "o mais leve possível" });
  assert.deepEqual([r.escolha, r.texto], ["Pouco", "o mais leve possível"]);
});

test("INC-01: resposta só com a opção responde a pergunta", async () => {
  const r = await casoInc01("question", "a recomendada", { bench: "front-end", resposta: "Pouco" });
  assert.equal(r.erro, undefined);
  assert.equal(r.escolha, "Pouco");
});

// ---------------------------------------------------------------- INC-04: check esgotado não aprova nem avisa chefe

test("INC-04: check esgotado falhando abre cartão de conferência e não marca bancada concluída", async () => {
  const { m, projects, ajustes, multi, chefePrompts } = setup();
  ajustes.registry.criarTecnica({
    id: "check-falha",
    tipo: "verificador",
    versao: 1,
    nome: "Check que falha",
    descricao: "Teste INC-04",
    regra: "Rode a conferência automática.",
    comando: 'node -e "process.exit(1)"',
    maxTentativas: 2,
  });
  m.config.ligarTecnica("api", "check-falha", true);
  const p = m.create({ name: "API Test", kind: "web", summary: "API", benches: ["api"] });

  multi(
    () => fauxToolCall("write_file", { path: "src/index.ts", content: "export const ok = 1;\n" }),
    () => "tentei 1",
    () => "tentei 2",
    () => "tentei 3",
  );
  await m.startBench(p.id, "api", "Implemente a rota", { peloChefe: true });
  const card = await ate(
    () => projects.messages(p.id).find((x) => x.ask && !x.ask.picked && x.ask.kind === "conferencia"),
    "cartão de conferência reprovada",
  );
  const bench = projects.benches(p.id).find((b) => b.id === "api")!;
  assert.notEqual(bench.state, "done", "bancada com check falho não pode virar done");
  assert.equal(bench.lastRun?.stopKind, "check-fail");
  assert.equal(chefePrompts.length, 0, "chefe não deve ser avisado como concluído com check falho");
  assert.equal(card.ask!.opts[0], "Pedir correção");
});

// ---------------------------------------------------------------- INC-05: parecer ilegível não aprova

test("INC-05: parecer do verificador sem VEREDITO não aprova (vira inconclusivo)", async () => {
  const { m, projects, multi } = setup();
  const p = m.create({ name: "Design", kind: "web", summary: "App", benches: ["front-end"] });
  // fase 1 (referencias, sem verificar) -> escreve seção exigida, conclui e aprova para chegar em design-system (verificar: true)
  multi(
    () => fauxToolCall("write_file", { path: "plano/front-end.md", content: "# Plano\n\n## Referências\n- Direção limpa e objetiva.\n" }),
    () => fauxToolCall("concluir_fase", { resumo: "Ref ok" }),
  );
  await m.startBench(p.id, "front-end");
  const c1 = await ate(() => projects.messages(p.id).find((x) => x.ask?.kind === "phase" && !x.ask.picked), "cartão referencias");
  // fase 2 (design-system): autor entrega seção exigida; verificador devolve prosa crítica sem VEREDITO mesmo após cobrança
  multi(
    () => fauxToolCall("write_file", { path: "plano/front-end.md", content: "# Plano\n\n## Referências\n- Direção limpa e objetiva.\n\n## Design system\n- Paleta neutra com acento azul e tipografia legível.\n" }),
    () => fauxToolCall("concluir_fase", { resumo: "Design system pronto" }),
  );
  multi(
    () => "O contraste do botão principal está fraco e o layout parece um template genérico.",
    () => "Ainda acho que precisa melhorar o contraste e a hierarquia.",
  );
  m.decide(p.id, { messageId: c1.id, answer: "Aprovar e seguir" });
  const c2 = await ate(() => projects.messages(p.id).find((x) => x.ask?.kind === "phase" && x.id !== c1.id && !x.ask.picked), "cartão design-system");
  assert.doesNotMatch(c2.t, /aprovou/i, "parecer sem VEREDITO nunca pode aparecer como aprovou");
  assert.match(c2.t, /não deu parecer|inconclusivo/i);
});

// ---------------------------------------------------------------- INC-06: tarefa reprovada no teto não vira feita

test("INC-06: tarefa reprovada no teto de rodadas fica reprovada no checkpoint da fase", async () => {
  const { m, projects, multi } = setup();
  const p = m.create({ name: "Tasks", kind: "web", summary: "App", benches: ["front-end"] });
  // posiciona direto na fase layout (implementacao com verificar: true) com 2 tarefas
  const b = projects.benches(p.id).find((x) => x.id === "front-end")!;
  b.fase = {
    atual: "layout",
    aprovadas: ["referencias", "design-system", "animacoes", "fluxo", "infra", "resumo"],
    tarefas: [
      { id: "t1", fase: "layout", titulo: "Tela inicial", foco: "Montar grade", feita: false },
      { id: "t2", fase: "layout", titulo: "Tela detalhe", foco: "Montar detalhe", feita: false },
    ],
  };
  projects.saveBench(p.id, 0, b);

  // t1: autor 0, verif reprova, autor 1, verif reprova, autor 2, verif reprova (teto MAX_RODADAS = 2)
  const reprova = () => "VEREDITO: corrigir\nNOTAS: qualidade 2/5\nCORRIGIR:\n- [header] quebrado\nSLOP: nenhum";
  const aprova = () => "VEREDITO: aprovado\nNOTAS: qualidade 5/5\nSLOP: nenhum";
  multi(() => fauxToolCall("write_file", { path: "src/home.ts", content: "export const a = 1;\n" }), () => "feito");
  multi(reprova);
  multi(() => fauxToolCall("write_file", { path: "src/home.ts", content: "export const a = 2;\n" }), () => "corrigido 1");
  multi(reprova);
  multi(() => fauxToolCall("write_file", { path: "src/home.ts", content: "export const a = 3;\n" }), () => "corrigido 2");
  multi(reprova);
  // t2 (independente): autor + verif aprova
  multi(() => fauxToolCall("write_file", { path: "src/det.ts", content: "export const b = 1;\n" }), () => "feito t2");
  multi(aprova);

  await m.startBench(p.id, "front-end");
  const card = await ate(() => projects.messages(p.id).find((x) => x.ask?.kind === "phase" && !x.ask.picked), "checkpoint layout");
  const bFim = projects.benches(p.id).find((x) => x.id === "front-end")!;
  const t1 = bFim.fase!.tarefas!.find((t) => t.id === "t1")!;
  const t2 = bFim.fase!.tarefas!.find((t) => t.id === "t2")!;
  assert.equal(t1.estado, "reprovada");
  assert.equal(t1.feita, false);
  assert.equal(t2.estado, "aprovada");
  assert.equal(t2.feita, true);
  assert.match(card.ask!.resumo ?? "", /reprovad/i);
  assert.equal(card.ask!.opts[0], "Pedir ajuste");
});

// ---------------------------------------------------------------- INC-13: TAREFA no chat não para no teto de 8 chamadas

test("INC-13: TAREFA no chat do projeto suporta mais de 8 chamadas ao modelo", async () => {
  const { m, projects, multi } = setup({
    chefe: "TAREFA: criar módulos auxiliares",
    editCfg: (cfg) => {
      cfg.stop = { ...cfg.stop, maxIterations: 8, maxSeconds: 300, maxUsd: 0.5 };
    },
  });
  const p = m.create({ name: "TarefaLonga", kind: "web", summary: "App", benches: [] });
  // Planner: 2 turnos
  multi(() => fauxToolCall("list_dir", { path: "." }), () => "Plano: criar 8 arquivos.");
  // Implementer: 9 turnos (total 11 chamadas > 8!)
  multi(
    () => fauxToolCall("write_file", { path: "a1.txt", content: "1" }),
    () => fauxToolCall("write_file", { path: "a2.txt", content: "2" }),
    () => fauxToolCall("write_file", { path: "a3.txt", content: "3" }),
    () => fauxToolCall("write_file", { path: "a4.txt", content: "4" }),
    () => fauxToolCall("write_file", { path: "a5.txt", content: "5" }),
    () => fauxToolCall("write_file", { path: "a6.txt", content: "6" }),
    () => fauxToolCall("write_file", { path: "a7.txt", content: "7" }),
    () => fauxToolCall("bash", { command: "node -e \"console.log('ok')\"" }),
    () => "Todos os 7 arquivos criados e conferidos.",
  );

  m.send(p.id, "crie 7 arquivos de texto");
  const apr = await ate(() => projects.messages(p.id).find((x) => x.ask?.kind === "approval" && !x.ask.picked), "aprovação do plano");
  m.decide(p.id, { messageId: apr.id, answer: apr.ask!.opts[0] });
  await ate(() => {
    const msgs = projects.messages(p.id);
    return msgs.some((x) => /Concluí a execução|Todos os 7 arquivos/i.test(x.t)) || msgs.some((x) => /limite de 8/i.test(x.t));
  }, "fim da tarefa");
  const falhou8 = projects.messages(p.id).some((x) => /limite de 8/i.test(x.t));
  assert.equal(falhou8, false, "TAREFA não pode parar no limite de 8 iterações");
});

// ---------------------------------------------------------------- INC-14: chefe lembra a conversa após recriar sessão

test("INC-14: conversa do chefe sobrevive à recriação da sessão (ex.: troca de instruções/config)", async () => {
  const { m, chefePrompts } = setup({
    chefe: (prompt) => (prompt.includes("cor verde") ? "Lembrei da cor verde." : "Anotado."),
  });
  const p = m.create({ name: "Memoria", kind: "web", summary: "App", benches: ["front-end"] });
  m.send(p.id, "Quero usar a cor verde esmeralda como principal");
  await ate(() => chefePrompts.length >= 1, "primeira resposta do chefe");
  await sleep(50);
  // força recriação da sessão do chefe alterando o nome do projeto (chama renewChat)
  m.update(p.id, { name: "Memoria v2" });
  m.send(p.id, "Qual cor eu escolhi?");
  await ate(() => chefePrompts.length >= 2, "segunda resposta do chefe");
  assert.match(chefePrompts[1], /cor verde esmeralda/, "histórico do chat deve ser restaurado na nova sessão");
});

// ---------------------------------------------------------------- INC-20: concluir_fase não fura verifyBeforeStop quando dirty

test("INC-20: implementador que grava e chama concluir_fase sem rodar comando recebe cutucada antes de encerrar", async () => {
  const { m, projects, multi } = setup();
  const p = m.create({ name: "StopRule", kind: "web", summary: "App", benches: ["front-end"] });
  const b = projects.benches(p.id).find((x) => x.id === "front-end")!;
  b.fase = {
    atual: "layout",
    aprovadas: ["referencias", "design-system", "animacoes", "fluxo", "infra", "resumo"],
    tarefas: [{ id: "t1", fase: "layout", titulo: "Tela 1", foco: "Criar tela", feita: false }],
  };
  projects.saveBench(p.id, 0, b);

  let viuCutucada = false;
  multi(
    () => fauxToolCall("write_file", { path: "src/tela.ts", content: "export const x = 1;\n" }),
    () => fauxToolCall("concluir_fase", { resumo: "Terminei sem testar" }),
    (ctx) => {
      const ult = JSON.stringify(ctx.messages.at(-1));
      if (/verificação|testes|antes de encerrar|comando/i.test(ult)) viuCutucada = true;
      return fauxToolCall("bash", { command: "node -e \"console.log('ok')\"" });
    },
    () => fauxToolCall("concluir_fase", { resumo: "Agora testei" }),
  );
  // verificador aprova
  multi(() => "VEREDITO: aprovado\nNOTAS: qualidade 5/5\nSLOP: nenhum");

  await m.startBench(p.id, "front-end");
  await ate(() => projects.messages(p.id).find((x) => x.ask?.kind === "phase" && !x.ask.picked), "checkpoint layout");
  assert.equal(viuCutucada, true, "implementador dirty que chama concluir_fase sem rodar comando precisa receber cutucada");
});

// ---------------------------------------------------------------- INC-21: parada por orçamento/repetição gera stopKind e cartão

test("INC-21: parada por orçamento em bancada sem fases grava stopKind e abre cartão de parada", async () => {
  const { m, projects, multi } = setup({
    editCfg: (cfg) => {
      cfg.stop = { ...cfg.stop, maxUsd: 0.05, bancada: { maxIterations: 60, maxSeconds: 1800, maxUsd: { light: 0.05, medium: 0.05, heavy: 0.05 } } as any };
    },
    price: { input: 500, output: 500 },
  });
  const p = m.create({ name: "ParadaUsd", kind: "web", summary: "App", benches: ["api"] });
  multi(
    () => fauxToolCall("list_dir", { path: "." }),
    () => fauxToolCall("write_file", { path: "src/a.ts", content: "export const a = 1;\n" }),
    () => "fim",
  );
  await m.startBench(p.id, "api", "Crie a API");
  const card = await ate(() => projects.messages(p.id).find((x) => x.ask?.kind === "parada" && !x.ask.picked), "cartão de parada");
  const b = projects.benches(p.id).find((x) => x.id === "api")!;
  assert.equal(b.lastRun?.stopKind, "usd");
  assert.equal(b.state, "waiting");
  assert.equal(card.ask!.opts[0], "Continuar de onde parou");
  assert.equal(card.ask!.opts[1], "Parar aqui");
});

// ---------------------------------------------------------------- Teste único com git real (ECON-17a)

test("snapshot git real: ProjectManager sem snapshot injetado grava snapshot real", async () => {
  const { m, projects, multi } = setup({ realGit: true });
  const p = m.create({ name: "GitReal", kind: "web", summary: "App", benches: ["api"] });
  const b0 = projects.benches(p.id).find((x) => x.id === "api")!;
  b0.fase = { atual: "implementacao", aprovadas: ["d1-contexto", "d2-contrato-tarefas"] };
  projects.saveBench(p.id, 0, b0);
  multi(() => fauxToolCall("write_file", { path: "src/ok.ts", content: "export const ok = true;\n" }), () => "feito");
  multi(() => "VEREDITO: aprovado");
  await m.startBench(p.id, "api", "Crie src/ok.ts");
  const b = await ate(() => {
    const cur = projects.benches(p.id).find((x) => x.id === "api");
    return cur?.state === "done" ? cur : undefined;
  }, "api concluída com git real");
  assert.ok(b.snapshots.length >= 2, "deve gravar snapshots antes e depois");
});
