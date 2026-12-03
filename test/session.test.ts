import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadConfig, loadWorkflow } from "../src/core/config.js";
import { StopGuard } from "../src/core/guard.js";
import { Llm } from "../src/core/llm.js";
import { Session } from "../src/core/session.js";
import { Store } from "../src/core/store.js";
import type { ArmesConfig } from "../src/core/types.js";

const FINAL = ["done", "stopped", "interrupted", "rejected", "error"];

function setup(patch: Partial<ArmesConfig["stop"]> = {}, opts: { store?: Store; now?: () => number } = {}) {
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, ...patch };
  const store = opts.store ?? new Store(":memory:");
  const llm = new Llm(cfg, "demo");
  const calls: any[] = [];
  const run = llm.run.bind(llm);
  llm.run = (c) => (calls.push(c), run(c));
  const session = new Session(cfg, loadWorkflow(cfg), llm, store, { now: opts.now });
  const events: any[] = [];
  const finished = new Promise<any>((ok) =>
    session.subscribe((e: any) => {
      events.push(e);
      if (e.type === "run" && FINAL.includes(e.run.status)) ok(e.run);
    }),
  );
  return { cfg, session, store, events, finished, calls };
}

const approveWhenAsked = (s: Session, d: any = { kind: "approve" }) =>
  s.subscribe((e: any) => e.type === "approval" && e.status === "pending" && queueMicrotask(() => s.decide(d)));

test("StopGuard: iterações, dólares e repetição", () => {
  const g = new StopGuard({ maxIterations: 2, maxUsd: 1, maxSeconds: 60, repeatWindow: 3 });
  assert.equal(g.check(), null);
  g.record("a", 0.1);
  g.record("b", 0.1);
  assert.match(g.check()!, /iterações/);
  const r = new StopGuard({ maxIterations: 9, maxUsd: 1, maxSeconds: 60, repeatWindow: 3 });
  assert.equal(r.record("x", 0), null);
  assert.equal(r.record("x", 0), null);
  assert.match(r.record("x", 0)!, /idênticas/);
  const m = new StopGuard({ maxIterations: 9, maxUsd: 0.05, maxSeconds: 60, repeatWindow: 3 });
  m.record("a", 0.06);
  assert.match(m.check()!, /orçamento/);
});

test("workflow completo: plano, aprovação, implementação e resumo", async () => {
  const { session, events, finished } = setup();
  approveWhenAsked(session);
  session.startTask("criar uma CLI");
  const run = await finished;
  assert.equal(run.status, "done");
  assert.equal(run.iterations, 3); // planner + implementer + resumo do commander
  const agents = events.filter((e) => e.type === "agent" && e.agent.status === "done").map((e) => e.agent.name);
  assert.deepEqual(agents.filter((n) => n !== "Commander"), ["Planner", "Implementer"]);
  assert.ok(events.some((e) => e.type === "message" && e.role === "commander" && e.text.startsWith("Concluí")));
});

test("ajustes no plano refazem o Planner (loop) e contam iterações", async () => {
  const { session, events, finished } = setup();
  let first = true;
  session.subscribe((e: any) => {
    if (e.type === "approval" && e.status === "pending")
      queueMicrotask(() => session.decide(first ? ((first = false), { kind: "revise", feedback: "menos passos" }) : { kind: "approve" }));
  });
  session.startTask("criar uma CLI");
  const run = await finished;
  assert.equal(run.status, "done");
  assert.ok(events.some((e) => e.type === "agent" && e.agent.name === "Planner #2"));
});

test("limite de iterações para a execução", async () => {
  const { session, finished } = setup({ maxIterations: 1 });
  approveWhenAsked(session);
  session.startTask("criar uma CLI");
  const run = await finished;
  assert.equal(run.status, "stopped");
  assert.match(run.stopReason, /iterações/);
});

test("rejeitar o plano encerra sem implementar", async () => {
  const { session, events, finished } = setup();
  approveWhenAsked(session, { kind: "reject" });
  session.startTask("criar uma CLI");
  const run = await finished;
  assert.equal(run.status, "rejected");
  assert.ok(!events.some((e) => e.type === "agent" && e.agent.name === "Implementer"));
});

test("eventos ficam gravados no SQLite para reconexão", async () => {
  const { session, finished } = setup();
  approveWhenAsked(session);
  session.startTask("criar uma CLI");
  await finished;
  const stored = session.history();
  assert.ok(stored.length > 5);
  assert.ok(stored.every((e) => e.type !== "delta"));
  assert.deepEqual(stored.map((e) => e.seq), [...stored.map((e) => e.seq)].sort((a, b) => a - b));
});

test("o tempo de leitura e aprovação do plano não conta no limite de tempo ativo", async () => {
  let t = 1_000_000;
  const { session, finished } = setup({ maxSeconds: 300 }, { now: () => t });
  session.subscribe((e: any) => {
    // o humano leva 1 hora para ler o plano
    if (e.type === "approval" && e.status === "pending")
      queueMicrotask(() => {
        t += 3_600_000;
        session.decide({ kind: "approve" });
      });
  });
  session.startTask("criar uma CLI");
  const run = await finished;
  assert.equal(run.status, "done", run.stopReason);
  assert.ok(run.activeMs < 300_000, `tempo ativo deveria ignorar a espera, veio ${run.activeMs}ms`);
});

test("StopGuard: pausa congela o relógio e o limite vale só para o tempo ativo", () => {
  let t = 0;
  const g = new StopGuard({ maxIterations: 9, maxUsd: 1, maxSeconds: 300, repeatWindow: 3 }, () => t);
  t += 200_000;
  g.pause();
  t += 10 * 3_600_000; // 10 h esperando aprovação
  assert.equal(g.check(), null);
  assert.equal(g.activeMs, 200_000);
  g.resume();
  t += 99_000;
  assert.equal(g.check(), null);
  t += 2_000;
  assert.match(g.check()!, /tempo ativo/);
});

test("parar no meio contabiliza o custo da chamada interrompida (estimado) e mostra interrompido", async () => {
  const { session, store, events, finished } = setup();
  approveWhenAsked(session);
  let stopped = false;
  session.subscribe((e: any) => {
    if (e.type === "delta" && e.target === "agent" && e.id.startsWith("implement") && !stopped) {
      stopped = true;
      session.stop();
    }
  });
  session.startTask("criar uma CLI");
  const run = await finished;
  assert.equal(run.status, "interrupted");
  assert.equal(run.stopReason, "interrompido pelo usuário");
  const impl = events.filter((e) => e.type === "agent" && e.agent.stepId === "implement").pop().agent;
  assert.equal(impl.status, "stopped");
  assert.ok(impl.usage.costUsd > 0, "a chamada interrompida precisa ter custo");
  assert.ok(impl.usage.input > 0 && impl.usage.output > 0);
  const plan = events.filter((e) => e.type === "agent" && e.agent.stepId === "plan" && e.agent.status === "done").pop().agent;
  assert.ok(Math.abs(run.totalUsd - (plan.usage.costUsd + impl.usage.costUsd)) < 1e-9);
  const rows = store.stepsOf(run.id);
  assert.equal(rows.find((r) => r.step_id === "implement").status, "stopped");
  assert.ok(events.some((e) => e.type === "message" && /interrompeu/.test(e.text)));
});

test("a tabela steps guarda também os passos do Commander", async () => {
  const { session, store, finished } = setup();
  approveWhenAsked(session);
  session.startTask("criar uma CLI");
  const run = await finished;
  const rows = store.stepsOf(run.id);
  const cmd = rows.find((r) => r.step_id === "commander");
  assert.ok(cmd, "linha do Commander ausente");
  assert.equal(cmd.agent, "Commander");
  assert.equal(cmd.status, "done");
  assert.ok(cmd.cost_usd > 0 && cmd.input_tokens > 0);
  assert.deepEqual(rows.map((r) => r.step_id).sort(), ["commander", "implement", "plan"]);
});

test("o resumo do Commander recebe modelos e custos reais dos agentes", async () => {
  const { session, cfg, calls, events, finished } = setup();
  approveWhenAsked(session);
  session.startTask("criar uma CLI");
  await finished;
  const call = calls.find((c) => c.agent === "Commander");
  assert.ok(call.prompt.includes(cfg.tiers.heavy.model), "modelo do Planner no prompt");
  assert.ok(call.prompt.includes(cfg.tiers.light.model), "modelo do Implementer no prompt");
  assert.match(call.prompt, /US\$ \d/);
  assert.ok(call.demoFacts.agents.length === 2 && call.demoFacts.total);
  const msg = events.find((e) => e.type === "message" && e.role === "commander" && e.text.startsWith("Concluí"));
  assert.ok(msg.text.includes(cfg.tiers.heavy.model) && msg.text.includes("US$"));
});

test("pedir ajustes no demo gera planos diferentes e não cai em saídas idênticas", async () => {
  const { session, events, finished } = setup();
  let n = 0;
  session.subscribe((e: any) => {
    if (e.type === "approval" && e.status === "pending")
      queueMicrotask(() => session.decide(n++ < 2 ? { kind: "revise", feedback: `ajuste ${n}` } : { kind: "approve" }));
  });
  session.startTask("criar uma CLI");
  const run = await finished;
  assert.equal(run.status, "done", run.stopReason);
  const plans = events.filter((e) => e.type === "agent" && e.agent.stepId === "plan" && e.agent.status === "done").map((e) => e.agent.output);
  assert.equal(plans.length, 3);
  assert.equal(new Set(plans).size, 3);
});

test("conversa simples não dispara o fluxo caro; tarefa dispara", async () => {
  const { session, events, store } = setup();
  const last = () => events.filter((e) => e.type === "message" && e.role === "commander" && !e.streaming).pop();
  session.send("oi, tudo bem?");
  await new Promise((r) => setTimeout(r, 1500));
  assert.ok(!events.some((e) => e.type === "run"), "não deveria abrir execução");
  assert.match(last().text, /Commander/);
  assert.ok(events.some((e) => e.type === "chat" && e.usage.costUsd > 0), "a conversa tem custo registrado");
  assert.equal(session.info().busy, false);

  const started = new Promise<void>((ok) => session.subscribe((e: any) => e.type === "run" && e.run.status === "running" && ok()));
  session.send("criar uma CLI de tarefas em TypeScript");
  await started;
  assert.ok(events.some((e) => e.type === "approval" || e.type === "agent"));
  session.stop();
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(store.openRuns().length === 0);
});

test("nova conversa limpa o chat e é recusada durante uma execução", async () => {
  const { session, events } = setup();
  assert.equal(session.newConversation(), true);
  assert.ok(events.some((e) => e.type === "conversation"));
  const started = new Promise<void>((ok) => session.subscribe((e: any) => e.type === "run" && ok()));
  session.startTask("criar uma CLI");
  await started;
  assert.equal(session.newConversation(), false);
  session.stop();
});

test("reabrir o app com plano pendente: a aprovação volta com botões ativos e a execução termina", async () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-"));
  const db = join(dir, "armes.db");
  const a = setup({}, { store: new Store(db) });
  const pending = new Promise<void>((ok) => a.session.subscribe((e: any) => e.type === "approval" && e.status === "pending" && ok()));
  a.session.startTask("criar uma CLI");
  await pending;
  const gasto = a.store.getRun(a.store.openRuns()[0].id)!.totalUsd;
  assert.ok(gasto > 0);
  a.store.close(); // o app é fechado aqui (a promessa da sessão antiga nunca resolve)

  const b = setup({}, { store: new Store(db) });
  b.session.recover();
  assert.equal(b.session.info().busy, true);
  assert.ok(b.session.history().some((e) => e.type === "message" && /Retomei/.test((e as any).text)));
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(b.session.decide({ kind: "approve" }), true, "Aprovar precisa responder (antes dava 409)");
  const run = await b.finished;
  assert.equal(run.status, "done", run.stopReason);
  assert.equal(run.iterations, 3); // o plano já pago entra na conta, sem refazer
  assert.ok(run.totalUsd > gasto);
  assert.equal(b.events.filter((e) => e.type === "agent" && e.agent.name === "Planner").length, 0, "o Planner não roda de novo");
  assert.equal(b.store.openRuns().length, 0);
});

test("reabrir o app com execução no meio de uma chamada: encerra como interrompida com aviso", () => {
  const store = new Store(":memory:");
  const run = { id: "r1", task: "criar X", workflow: "w", status: "running" as const, iterations: 1, totalUsd: 0.01, activeMs: 5000, startedAt: 1 };
  store.saveRun(run);
  const agent = { id: "plan-1", runId: "r1", name: "Planner", role: "plan", tier: "heavy" as const, model: "m", status: "running" as const, stepId: "plan", usage: { input: 0, output: 0, costUsd: 0 } };
  store.appendEvent("r1", { type: "agent", agent });
  const { session, events } = setup({}, { store });
  session.recover();
  assert.equal(store.getRun("r1")!.status, "interrupted");
  assert.equal(store.openRuns().length, 0);
  const h = session.history();
  assert.ok(h.some((e: any) => e.type === "agent" && e.agent.status === "stopped"));
  assert.ok(h.some((e: any) => e.type === "message" && /interrompida/.test(e.text)));
  assert.equal(session.info().busy, false);
});
