/**
 * Limite do mês no fluxo das bancadas (T2.6 de docs/PLANO-IMPLEMENTACAO-NIVEIS.md). Quem recusa a chamada paga é o `Llm`;
 * quase sempre aqui um motorista ou um `Llm` de mentira lança o mesmo erro, e um teste usa a conta de verdade no modo demo.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import { fauxToolCall } from "@earendil-works/pi-ai";
import type { TurnDriver } from "../src/agent/loop.js";
import { AuditLog } from "../src/agent/permissions.js";
import { scriptDriver, type ScriptReply } from "../src/core/agent-driver.js";
import { loadConfig, loadWorkflow, ROOT } from "../src/core/config.js";
import { LimiteMensalError, type ContaDoMes } from "../src/core/conta-mes.js";
import { normalizeGraph } from "../src/core/graph/index.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm, type LlmCall } from "../src/core/llm.js";
import type { Verifier } from "../src/core/loop/verifier.js";
import { Session, type SessionOptions } from "../src/core/session.js";
import { Store } from "../src/core/store.js";
import type { CoreEvent, RunInfo, StopRules } from "../src/core/types.js";
import { motivoParadaLegivel, OPC_CONTINUAR, OPC_PARAR_AQUI, OPC_PEDIR_CORRECAO, podeRetomarAutomaticamente } from "../src/projects/cartoes.js";
import { ProjectManager } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { LimiteMensal } from "../src/tecnicas/limite-mensal.js";

const FRASE = "Limite do mês: o que resta não cobre o próximo passo.";
const semSaldo = () => new LimiteMensalError(FRASE);
const FINAL = ["done", "stopped", "interrupted", "rejected", "error"];

const pastas: string[] = [];
const pasta = () => {
  const d = mkdtempSync(join(tmpdir(), "armes-limite-bancada-"));
  pastas.push(d);
  return d;
};
after(() => {
  for (const d of pastas) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

async function ate<T>(f: () => T | undefined | null | false, oque: string, ms = 20_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((ok) => setTimeout(ok, 15))) {
    const v = f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

const grava = (path = "src/a.ts") => fauxToolCall("write_file", { path, content: "export const ok = 1;\n" });

/** Motorista com roteiro que fica sem saldo depois de `turnos` turnos; `tentativas` conta também as recusadas. */
function motorista(passos: ScriptReply[], turnos: number) {
  const base = scriptDriver(passos, { tokensPerSecond: 0 });
  const d: TurnDriver & { tentativas: number } = {
    model: base.model,
    tentativas: 0,
    async turn(ctx, o) {
      if (d.tentativas++ >= turnos) throw semSaldo();
      return base.turn(ctx, o);
    },
  };
  return d;
}

// ---------------------------------------------------------------- pela porta do app: bancada, cartão e chat

/** Com `comTeste`, o `npm test` do projeto deixa uma marca na pasta: é assim que se sabe quantas vezes ele rodou. */
function projeto(o: { comTeste?: boolean; motoristas?: TurnDriver[]; chat?: () => Promise<never>; mes?: ContaDoMes } = {}) {
  const dataDir = pasta();
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 200, maxSeconds: 900 };
  const projects = new ProjectStore(":memory:");
  const fila = [...(o.motoristas ?? [])];
  const m = new ProjectManager({
    cfg,
    store: new Store(":memory:"),
    projects,
    makeLlm: (c) => {
      const llm = new Llm(c ?? cfg, "demo");
      if (o.chat) llm.run = o.chat;
      return llm;
    },
    projectsDir: join(dataDir, "projetos"),
    bancadasDir: resolve(ROOT, "bancadas"),
    userBancadasDir: join(dataDir, "bancadas"),
    propostasFile: join(dataDir, "propostas.json"),
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
    defaultPermissionMode: "autonomous",
    toolDriver: () => fila.shift() ?? scriptDriver(["nada a fazer"]),
    ...(o.mes ? { mes: o.mes } : {}),
  });
  const p = m.create({ name: "Loja", kind: "web", summary: "Loja", benches: ["api"] });
  const dir = m.dirOf(projects.getProject(p.id)!);
  if (o.comTeste) {
    writeFileSync(join(dir, "marca.cjs"), 'require("node:fs").appendFileSync("rodou.txt", "x");\n');
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "loja", scripts: { test: "node marca.cjs" } }));
  }
  const bench = () => projects.benches(p.id).find((b) => b.id === "api")!;
  const b = bench();
  b.fase = { atual: "implementacao", aprovadas: ["d1-contexto", "d2-contrato-tarefas"], tarefas: [{ id: "t1", fase: "implementacao", titulo: "Tarefa t1", foco: "fazer", feita: false }] };
  projects.saveBench(p.id, 0, b);
  return {
    m,
    projects,
    pid: p.id,
    bench,
    mensagens: () => projects.messages(p.id),
    vezesQueTestou: () => (existsSync(join(dir, "rodou.txt")) ? readFileSync(join(dir, "rodou.txt"), "utf8").length : 0),
    parada: () => ate(() => projects.messages(p.id).find((x) => x.ask?.kind === "parada" && !x.ask.picked), "cartão de parada"),
  };
}

test("bancada: limite no segundo turno de quem gravou roda os testes uma vez e abre o cartão com o resultado", async () => {
  const d = motorista([grava()], 1);
  const t = projeto({ motoristas: [d], comTeste: true });
  await t.m.startBench(t.pid, "api");
  const c = await t.parada();
  assert.ok(c.t.includes(`${FRASE} O que foi gravado continua na pasta; \`npm test\` passou.`), c.t);
  assert.doesNotMatch(c.t, /erro|falhou/i);
  assert.equal(t.vezesQueTestou(), 1);
  assert.equal(c.ask!.stopKind, "mes");
  assert.equal(c.ask!.recomendada, OPC_CONTINUAR);
  assert.equal(d.tentativas, 2, "o turno recusado não se repete e nenhum outro vem depois dele");
  const { lastRun, state } = t.bench();
  assert.equal(lastRun!.status, "stopped");
  assert.equal(lastRun!.stopKind, "mes");
  assert.equal(lastRun!.verificacao?.veredito, "pass");
  assert.equal(state, "waiting");
  assert.ok(!t.mensagens().some((x) => /Continuando de onde parou/.test(x.t)), "não retoma sozinha");
});

test("bancada: limite sem nada gravado não roda comando nenhum", async () => {
  const t = projeto({ motoristas: [motorista([fauxToolCall("list_dir", { path: "." })], 1)], comTeste: true });
  await t.m.startBench(t.pid, "api");
  const c = await t.parada();
  assert.ok(c.t.includes(FRASE), c.t);
  assert.doesNotMatch(c.t, /continua na pasta|npm test/);
  assert.equal(t.vezesQueTestou(), 0);
  assert.equal(t.bench().lastRun!.verificacao, undefined);
});

test("bancada: com saldo de novo, Continuar segue o mesmo passo", async () => {
  const t = projeto({ motoristas: [motorista([grava()], 1), scriptDriver([grava("src/b.ts"), fauxToolCall("concluir_tarefa", { resumo: "Tarefa entregue" })])] });
  await t.m.startBench(t.pid, "api");
  const primeira = await t.parada();
  const antes = t.bench().lastRun!.id;
  t.m.decide(t.pid, { messageId: primeira.id, answer: OPC_CONTINUAR });
  await ate(() => t.bench().lastRun!.id !== antes && t.bench().lastRun!.status === "done", "a continuação termina");
  assert.ok(t.bench().files.includes("src/b.ts"));
});

test("bancada: sem saldo, Continuar e Pedir correção dão 409 e o cartão continua aberto; Parar aqui e o saldo de volta funcionam", async () => {
  let limite = 10;
  const mes = new LimiteMensal(":memory:", { limite: () => limite, simulado: () => true });
  const t = projeto({ motoristas: [motorista([grava()], 1), scriptDriver([grava("src/b.ts"), fauxToolCall("concluir_tarefa", { resumo: "Tarefa entregue" })])], mes });
  await t.m.startBench(t.pid, "api");
  const parada = await t.parada();
  mes.registrar({ usd: 10, agente: "teste", modelo: "x" });
  const recusa = { status: 409, codigo: "limite-mensal" };
  assert.throws(() => t.m.decide(t.pid, { messageId: parada.id, answer: OPC_CONTINUAR }), recusa);
  const aberta = t.mensagens().find((x) => x.id === parada.id)!;
  assert.equal(aberta.ask!.picked, null);
  assert.equal(t.bench().state, "waiting");
  assert.ok(!t.bench().aprovacoes?.some((a) => a.a === OPC_CONTINUAR), "a resposta recusada não fica registrada");
  await assert.rejects(t.m.startBench(t.pid, "api"), { status: 409 });

  const antes = t.bench().lastRun!.id;
  limite = 100;
  t.m.decide(t.pid, { messageId: parada.id, answer: OPC_CONTINUAR });
  await ate(() => t.bench().lastRun!.id !== antes && t.bench().lastRun!.status === "done", "a continuação termina");

  // o cartão de conferência, do mesmo jeito; o que não gasta passa mesmo sem saldo
  limite = 1;
  const conferencia = { ...parada, id: "conf", ask: { ...parada.ask!, kind: "conferencia" as const, opts: [OPC_PEDIR_CORRECAO, "Aceitar assim"], ref: "conf", picked: null } };
  t.projects.saveMessage(t.pid, conferencia);
  assert.throws(() => t.m.decide(t.pid, { messageId: "conf", answer: OPC_PEDIR_CORRECAO }), recusa);
  assert.equal(t.mensagens().find((x) => x.id === "conf")!.ask!.picked, null);
  t.projects.saveMessage(t.pid, { ...parada, id: "outra", ask: { ...parada.ask!, ref: "outra", picked: null } });
  t.m.decide(t.pid, { messageId: "outra", answer: OPC_PARAR_AQUI });
  assert.equal(t.mensagens().find((x) => x.id === "outra")!.ask!.picked, OPC_PARAR_AQUI);
});

test("chat do projeto: limite na chamada do chefe das bancadas vira mensagem legível", async () => {
  const t = projeto({ chat: async () => Promise.reject(semSaldo()) });
  t.m.send(t.pid, "oi, como está o projeto?");
  const msg = await ate(() => t.mensagens().find((x) => x.falha), "mensagem com a falha");
  assert.match(msg.t, /^Chegou ao limite do mês\. .*o que resta não cobre o próximo passo\. .*Configurações/i);
  assert.equal(msg.falha!.tipo, "orcamento");
  assert.ok(!t.mensagens().some((x) => /Não consegui falar com o modelo/.test(x.t)));
});

// ---------------------------------------------------------------- na sessão: cada lugar que chama modelo

/** Sem `mes`, o modelo responde na hora e só as chamadas de `recusa` ficam sem saldo; com `mes`, é o `Llm` de verdade no modo demo. */
function sessao(o: { workflow?: string; ferramentas?: boolean; recusa?: string; mes?: ContaDoMes; stop?: Partial<StopRules> } & SessionOptions) {
  const { workflow, ferramentas, recusa, mes, stop, ...opts } = o;
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 50, maxSeconds: 600, ...stop };
  if (workflow) cfg.workflow = workflow;
  const llm = new Llm(cfg, "demo", { ...(mes ? { mes } : {}) });
  const chamadas: string[] = [];
  if (!mes)
    llm.run = async (c: LlmCall) => {
      chamadas.push(c.agent);
      if (c.agent === recusa) throw semSaldo();
      return { text: c.agent === "Verifier" ? '{"accept":true,"reason":"ok"}' : `resposta de ${c.agent}`, model: "demo", usage: { input: 10, output: 5, costUsd: 0.0001 } };
    };
  const wf = ferramentas
    ? normalizeGraph({ name: "um-no", state: { out: { type: "text" } }, nodes: [{ id: "work", type: "task", agent: "Implementer", tier: "light", tools: true, system: "Você implementa.", prompt: "{{task}}", writes: "out" }] })
    : loadWorkflow(cfg);
  const s = new Session(cfg, wf, llm, new Store(":memory:"), { project: pasta(), permissionMode: "autonomous", ...opts });
  const eventos: CoreEvent[] = [];
  const fim = new Promise<RunInfo>((ok) =>
    s.subscribe((e: CoreEvent) => {
      eventos.push(e);
      if (e.type === "run" && FINAL.includes(e.run.status)) ok(e.run);
      if (e.type === "approval" && e.status === "pending") queueMicrotask(() => s.decide({ kind: "approve" }));
    }),
  );
  const falas = () => eventos.flatMap((e) => (e.type === "message" ? [e.text] : []));
  const agente = (nome: string) => eventos.flatMap((e) => (e.type === "agent" && e.agent.name.startsWith(nome) ? [e.agent] : [])).pop();
  return { s, fim, chamadas, falas, agente };
}

const porta = (verify: Verifier["verify"], cost: Verifier["cost"] = "free"): Verifier => ({ name: "porta", cost, verify });
const aprova = async () => ({ ok: true, feedback: "ok", costUsd: 0 });

test("nó de texto: a execução para como limite do mês, não como erro, e o próximo nó não começa", async () => {
  const t = sessao({ workflow: "workflows/plan-and-implement.yaml", recusa: "Planner" });
  t.s.startTask("criar uma CLI");
  const run = await t.fim;
  assert.deepEqual([run.status, run.stopKind, run.stopReason], ["stopped", "mes", FRASE]);
  assert.deepEqual(t.chamadas, ["Planner"]);
  assert.equal(t.agente("Planner")!.status, "stopped");
  assert.ok(t.falas().some((x) => /Execução encerrada: Chegou ao limite do mês/.test(x)));
});

test("cascata: limite no executor e limite no juiz param sem tentar o nível de cima", async () => {
  for (const quem of ["Implementer", "Verifier"]) {
    const t = sessao({ workflow: "workflows/plan-implement-cascade.yaml", recusa: quem });
    t.s.startTask("criar uma CLI");
    const run = await t.fim;
    assert.deepEqual([run.status, run.stopKind], ["stopped", "mes"], quem);
    assert.equal(t.chamadas.filter((a) => a === "Implementer").length, 1, quem);
    assert.equal(t.chamadas.at(-1), quem);
  }
});

test("resumo: o trabalho acabou, a execução para no limite e o balão do resumo não fica aberto", async () => {
  const t = sessao({ workflow: "workflows/plan-and-implement.yaml", recusa: "Commander" });
  t.s.startTask("criar uma CLI");
  const run = await t.fim;
  assert.deepEqual([run.status, run.stopKind], ["stopped", "mes"]);
  assert.equal(t.agente("Implementer")!.status, "done");
  assert.ok(t.falas().includes("O trabalho terminou, mas o resumo ficou por escrever."));
  assert.ok(!t.falas().some((x) => /Erro no Commander/.test(x)));
});

test("motorista: recusa ao criar o agente com ferramentas também para no limite", async () => {
  const t = sessao({
    ferramentas: true,
    toolDriver: () => {
      throw semSaldo();
    },
  });
  t.s.startTask("faça");
  const run = await t.fim;
  assert.deepEqual([run.status, run.stopKind], ["stopped", "mes"]);
  assert.equal(t.agente("Implementer")!.status, "stopped");
});

test("conferência depois da parada: roda uma vez, sem o verificador que chama modelo", async () => {
  let gratis = 0;
  let caro = 0;
  const t = sessao({
    ferramentas: true,
    toolDriver: () => motorista([grava()], 1),
    gates: () => [
      porta(async () => (gratis++, aprova())),
      porta(async () => (caro++, aprova()), "expensive"),
    ],
  });
  t.s.startTask("faça");
  const run = await t.fim;
  assert.deepEqual([gratis, caro], [1, 0]);
  assert.equal(run.stopReason, `${FRASE} O que foi gravado continua na pasta; nenhum teste rodou.`);
});

test("conferência depois da parada: comando que falha aparece no motivo e não devolve turno ao agente", async () => {
  const FALHA = 'node -e "process.exit(1)"';
  const d = motorista([grava()], 1);
  const t = sessao({
    ferramentas: true,
    toolDriver: () => d,
    gates: ({ exec }) => [porta(async () => ({ ok: false, feedback: await exec(FALHA), costUsd: 0 }), "medium")],
  });
  t.s.startTask("faça");
  const run = await t.fim;
  assert.equal(run.stopReason, `${FRASE} O que foi gravado continua na pasta; \`${FALHA}\` falhou.`);
  assert.deepEqual([run.stopKind, run.verificacao?.veredito, d.tentativas], ["mes", "fail", 2]);
});

test("conferência depois da parada: portão que reprova sem comando diz o motivo; portão que quebra não vira erro", async () => {
  const casos: [Verifier["verify"], string][] = [
    [async () => ({ ok: false, feedback: "segredo detectado no diff (src/a.ts).\ndetalhe", costUsd: 0 }), "a conferência reprovou: segredo detectado no diff (src/a.ts)"],
    [async () => Promise.reject(new Error("bancada sumiu")), "a conferência não rodou"],
  ];
  for (const [verify, texto] of casos) {
    const t = sessao({ ferramentas: true, toolDriver: () => motorista([grava()], 1), gates: () => [porta(verify)] });
    t.s.startTask("faça");
    const run = await t.fim;
    assert.deepEqual([run.status, run.stopKind], ["stopped", "mes"]);
    assert.equal(run.stopReason, `${FRASE} O que foi gravado continua na pasta; ${texto}.`);
  }
});

test("Parar durante a conferência vale como Parar", async () => {
  const t = sessao({
    ferramentas: true,
    toolDriver: () => motorista([grava()], 1),
    gates: () => [porta(async () => (t.s.stop(), aprova()))],
  });
  t.s.startTask("faça");
  const run = await t.fim;
  assert.deepEqual([run.status, run.stopKind], ["interrupted", "user"]);
});

test("com a conta do mês de verdade: o saldo acaba depois da primeira gravação e a execução para no turno seguinte", async () => {
  let limite = 30;
  const mes = new LimiteMensal(":memory:", { limite: () => limite, simulado: () => true });
  let portoes = 0;
  const t = sessao({ ferramentas: true, mes, gates: () => [porta(async () => (portoes++, aprova()))] });
  let turnos: number | undefined;
  t.s.subscribe((e: CoreEvent) => {
    if (e.type !== "tool" || e.status !== "ok" || e.name !== "write_file" || turnos !== undefined) return;
    limite = mes.uso().gastoUsd;
    turnos = t.agente("Implementer")!.turns;
  });
  t.s.startTask("criar uma CLI");
  const run = await t.fim;
  assert.deepEqual([run.status, run.stopKind, portoes], ["stopped", "mes", 1]);
  assert.match(run.stopReason!, /^(O )?limite do mês .+\. O que foi gravado continua na pasta; nenhum teste rodou\.$/i);
  assert.equal(t.agente("Implementer")!.turns, turnos);
  assert.equal(mes.uso().reservadoUsd, 0);
  mes.close();
});

test("teto por execução continua como era: para em usd, sem conferência extra", async () => {
  let portoes = 0;
  const t = sessao({
    ferramentas: true,
    stop: { maxUsd: 0.000001 },
    toolDriver: () => scriptDriver([grava(), "fim"], { price: { input: 100, output: 100 } }),
    gates: () => [porta(async () => (portoes++, aprova()))],
  });
  t.s.startTask("faça");
  const run = await t.fim;
  assert.deepEqual([run.status, run.stopKind, portoes], ["stopped", "usd", 0]);
  assert.match(motivoParadaLegivel("usd", run.stopReason), /trava de segurança de gasto/);
});

test("frases do cartão: mês usa o motivo da sessão, tem frase própria sem ele, e nunca retoma sozinho", () => {
  assert.equal(motivoParadaLegivel("mes", FRASE), FRASE);
  assert.equal(motivoParadaLegivel("mes"), "O limite do mês acabou. O que foi gravado continua na pasta.");
  assert.equal(podeRetomarAutomaticamente("mes"), false);
});
