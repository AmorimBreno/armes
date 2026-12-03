import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadConfig, loadWorkflow } from "../src/core/config.js";
import { Llm, type LlmCall } from "../src/core/llm.js";
import { Session } from "../src/core/session.js";
import { Store } from "../src/core/store.js";

const FINAL = ["done", "stopped", "interrupted", "rejected", "error"];

/** Sessão com o workflow demo-parallel no modo demo (sem rede, sem custo real). */
function setup(opts: { store?: Store; autoApprove?: boolean; wrap?: (c: LlmCall, run: (c: LlmCall) => Promise<any>) => Promise<any> } = {}) {
  const cfg = loadConfig();
  cfg.workflow = "workflows/demo-parallel.yaml";
  const llm = new Llm(cfg, "demo");
  const calls: LlmCall[] = [];
  const run = llm.run.bind(llm);
  llm.run = (c) => (calls.push(c), opts.wrap ? opts.wrap(c, run) : run(c));
  const store = opts.store ?? new Store(":memory:");
  const session = new Session(cfg, loadWorkflow(cfg), llm, store);
  const events: any[] = [];
  const finished = new Promise<any>((ok) =>
    session.subscribe((e: any) => {
      events.push(e);
      if (e.type === "run" && FINAL.includes(e.run.status)) ok(e.run);
      if (opts.autoApprove !== false && e.type === "approval" && e.status === "pending") queueMicrotask(() => session.decide({ kind: "approve" }));
    }),
  );
  return { cfg, session, store, events, finished, calls };
}

const lastAgent = (events: any[], name: string) => events.filter((e) => e.type === "agent" && e.agent.name === name).pop()?.agent;

test("demo-parallel: aprovação, dois ramos em paralelo e junção no modo demo", async () => {
  const { session, events, finished, calls, store } = setup();
  session.startTask("criar uma CLI de tarefas");
  const run = await finished;
  assert.equal(run.status, "done", run.stopReason);
  assert.equal(run.iterations, 5); // planner + 2 ramos + integrador + resumo

  // os dois ramos estavam rodando ao mesmo tempo
  const running = events.filter((e) => e.type === "agent" && ["Implementer", "Tester"].includes(e.agent.name));
  const firstDone = running.findIndex((e) => e.agent.status === "done");
  assert.ok(running.slice(0, firstDone).some((e) => e.agent.name === "Implementer" && e.agent.status === "running"));
  assert.ok(running.slice(0, firstDone).some((e) => e.agent.name === "Tester" && e.agent.status === "running"));

  // papel, ramo e custo/tokens por agente (métricas de 4.6)
  const want: Record<string, [string, string | undefined]> = {
    Commander: ["orquestrador", undefined],
    Planner: ["orquestrador", undefined],
    Implementer: ["executor", "split/codigo"],
    Tester: ["executor", "split/testes"],
    Integrador: ["junção", undefined],
  };
  for (const [name, [papel, ramo]] of Object.entries(want)) {
    const a = lastAgent(events, name);
    assert.ok(a, `${name} ausente`);
    assert.equal(a.papel, papel, name);
    assert.equal(a.ramo, ramo, name);
    assert.ok(a.usage.costUsd > 0 && a.usage.input > 0 && a.usage.output > 0, `${name} sem custo/tokens`);
  }

  // contexto isolado: cada ramo vê o plano, não o que o irmão escreveu; o integrador vê os dois
  const impl = calls.find((c) => c.agent === "Implementer")!;
  const tester = calls.find((c) => c.agent === "Tester")!;
  assert.match(impl.prompt, /Plano aprovado:\n## Plano/);
  assert.ok(!tester.prompt.includes("Implementação seguindo"));
  const integ = calls.find((c) => c.agent === "Integrador")!;
  assert.match(integ.prompt, /ramo codigo[\s\S]*Implementação seguindo[\s\S]*ramo testes[\s\S]*Testes escritos/);

  // eventos de nó do grafo e colunas papel/ramo no SQLite
  assert.ok(events.some((e) => e.type === "node" && e.nodeId === "split" && e.status === "done"));
  assert.ok(events.some((e) => e.type === "node" && e.nodeId === "merge" && e.status === "done"));
  const rows = store.stepsOf(run.id);
  assert.equal(rows.find((r) => r.step_id === "write-tests").ramo, "split/testes");
  assert.equal(rows.find((r) => r.step_id === "merge").papel, "junção");
  assert.ok(store.loadCheckpoint<any>(run.id).root.status === "done");

  const info = session.info();
  assert.deepEqual(info.steps.map((s) => s.id), ["plan", "approve", "implement", "write-tests", "merge"]);
  assert.equal(info.graph.nodes.find((n: any) => n.id === "split")!.next.length, 3);
});

test("demo-parallel: reabrir o app parado na aprovação retoma sem refazer o plano", async () => {
  const db = join(mkdtempSync(join(tmpdir(), "armes-")), "armes.db");
  const a = setup({ store: new Store(db), autoApprove: false });
  const pending = new Promise<void>((ok) => a.session.subscribe((e: any) => e.type === "approval" && e.status === "pending" && ok()));
  a.session.startTask("criar uma CLI");
  await pending;
  a.store.close();

  const b = setup({ store: new Store(db) });
  b.session.recover();
  assert.equal(b.session.info().busy, true);
  const run = await b.finished;
  assert.equal(run.status, "done", run.stopReason);
  assert.equal(run.iterations, 5);
  assert.ok(!b.calls.some((c) => c.agent === "Planner"), "o Planner não roda de novo");
});

test("demo-parallel: queda no meio do paralelo pede para retomar e só refaz o ramo pendente", async () => {
  const db = join(mkdtempSync(join(tmpdir(), "armes-")), "armes.db");
  // o Tester "trava" (o app cai enquanto ele roda); o Implementer termina
  const a = setup({ store: new Store(db), wrap: (c, run) => (c.agent === "Tester" ? new Promise(() => {}) : run(c)) });
  const implDone = new Promise<void>((ok) => a.session.subscribe((e: any) => e.type === "agent" && e.agent.name === "Implementer" && e.agent.status === "done" && ok()));
  a.session.startTask("criar uma CLI");
  await implDone;
  await new Promise((r) => setTimeout(r, 30));
  const gasto = a.store.openRuns()[0].totalUsd;
  a.store.close();

  const b = setup({ store: new Store(db) });
  b.session.recover();
  assert.ok(b.session.history().some((e: any) => e.type === "message" && /fechado no meio/.test(e.text)));
  assert.ok(b.events.some((e) => e.type === "approval" && e.stepId === "$retomar" && e.status === "pending"));
  const run = await b.finished;
  assert.equal(run.status, "done", run.stopReason);
  assert.deepEqual(b.calls.map((c) => c.agent), ["Tester", "Integrador", "Commander"]);
  assert.match(b.calls[1].prompt, /Implementação seguindo/, "o integrador recebe o código do ramo que terminou antes da queda");
  assert.ok(run.totalUsd > gasto);
  // o Tester refeito ganha outro nome; o que caiu ficou como interrompido
  assert.ok(b.events.some((e) => e.type === "agent" && e.agent.id === "write-tests-1" && e.agent.status === "stopped"));
  assert.ok(b.events.some((e) => e.type === "agent" && e.agent.id === "write-tests-2" && e.agent.status === "done"));
});

test("demo-parallel: recusar a retomada encerra como interrompida", async () => {
  const db = join(mkdtempSync(join(tmpdir(), "armes-")), "armes.db");
  const a = setup({ store: new Store(db), wrap: (c, run) => (c.agent === "Tester" ? new Promise(() => {}) : run(c)) });
  const implDone = new Promise<void>((ok) => a.session.subscribe((e: any) => e.type === "agent" && e.agent.name === "Implementer" && e.agent.status === "done" && ok()));
  a.session.startTask("criar uma CLI");
  await implDone;
  await new Promise((r) => setTimeout(r, 30));
  a.store.close();

  const b = setup({ store: new Store(db), autoApprove: false });
  b.session.recover();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(b.session.decide({ kind: "reject" }), true);
  const run = await b.finished;
  assert.equal(run.status, "interrupted");
  assert.equal(b.calls.length, 0, "nada é gasto");
  assert.equal(b.store.openRuns().length, 0);
});

test("demo-parallel: falha de um ramo com fail-fast para o irmão e encerra com o motivo", async () => {
  const { session, finished, events } = setup({
    wrap: (c, run) => (c.agent === "Tester" ? Promise.reject(new Error("HTTP 500")) : run(c)),
  });
  session.startTask("criar uma CLI");
  const run = await finished;
  assert.equal(run.status, "error");
  assert.match(run.stopReason, /ramo testes falhou: Tester falhou: HTTP 500/);
  assert.ok(["stopped", "done"].includes(lastAgent(events, "Implementer").status));
  assert.ok(!events.some((e) => e.type === "agent" && e.agent.name === "Integrador"));
});
