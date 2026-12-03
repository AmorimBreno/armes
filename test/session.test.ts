import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig, loadWorkflow } from "../src/core/config.js";
import { StopGuard } from "../src/core/guard.js";
import { Llm } from "../src/core/llm.js";
import { Session } from "../src/core/session.js";
import { Store } from "../src/core/store.js";
import type { ArmesConfig } from "../src/core/types.js";

function setup(patch: Partial<ArmesConfig["stop"]> = {}) {
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, ...patch };
  const session = new Session(cfg, loadWorkflow(cfg), new Llm(cfg, "demo"), new Store(":memory:"));
  const events: any[] = [];
  const finished = new Promise<any>((ok) =>
    session.subscribe((e: any) => {
      events.push(e);
      if (e.type === "run" && ["done", "stopped", "rejected", "error"].includes(e.run.status)) ok(e.run);
    }),
  );
  return { session, events, finished };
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
  session.send("criar uma CLI");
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
  session.send("criar uma CLI");
  const run = await finished;
  assert.equal(run.status, "done");
  assert.ok(events.some((e) => e.type === "agent" && e.agent.name === "Planner #2"));
});

test("limite de iterações para a execução", async () => {
  const { session, finished } = setup({ maxIterations: 1 });
  approveWhenAsked(session);
  session.send("criar uma CLI");
  const run = await finished;
  assert.equal(run.status, "stopped");
  assert.match(run.stopReason, /iterações/);
});

test("rejeitar o plano encerra sem implementar", async () => {
  const { session, events, finished } = setup();
  approveWhenAsked(session, { kind: "reject" });
  session.send("criar uma CLI");
  const run = await finished;
  assert.equal(run.status, "rejected");
  assert.ok(!events.some((e) => e.type === "agent" && e.agent.name === "Implementer"));
});

test("eventos ficam gravados no SQLite para reconexão", async () => {
  const { session, finished } = setup();
  approveWhenAsked(session);
  session.send("criar uma CLI");
  await finished;
  const stored = session.history();
  assert.ok(stored.length > 5);
  assert.ok(stored.every((e) => e.type !== "delta"));
  assert.deepEqual(stored.map((e) => e.seq), [...stored.map((e) => e.seq)].sort((a, b) => a - b));
});
