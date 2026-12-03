import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig, loadWorkflow } from "../src/core/config.js";
import { Llm } from "../src/core/llm.js";
import { Session } from "../src/core/session.js";
import { Store } from "../src/core/store.js";

const FINAL = ["done", "stopped", "interrupted", "rejected", "error"];

function setup(rejects: number, varied: boolean, stop: Partial<ReturnType<typeof loadConfig>["stop"]> = {}) {
  const cfg = loadConfig();
  cfg.workflow = "workflows/plan-implement-cascade.yaml";
  cfg.stop = { ...cfg.stop, maxIterations: 12, ...stop };
  const llm = new Llm(cfg, "demo");
  const run = llm.run.bind(llm);
  const calls: { agent: string; tier: string; prompt: string }[] = [];
  let verdicts = 0;
  llm.run = (c) => {
    calls.push({ agent: c.agent, tier: c.tier, prompt: c.prompt });
    if (c.agent === "Verifier") {
      const reject = verdicts++ < rejects;
      return run({ ...c, demoFacts: { verdict: reject ? '{"accept":false,"reason":"falha X com a entrada ' + (varied ? verdicts : 3) + '"}' : undefined } });
    }
    return run(c);
  };
  const session = new Session(cfg, loadWorkflow(cfg), llm, new Store(":memory:"));
  const events: any[] = [];
  const finished = new Promise<any>((ok) =>
    session.subscribe((e: any) => {
      events.push(e);
      if (e.type === "run" && FINAL.includes(e.run.status)) ok(e.run);
      if (e.type === "approval" && e.status === "pending") queueMicrotask(() => session.decide({ kind: "approve" }));
    }),
  );
  return { session, finished, calls, events };
}

test("cascata no workflow: aprovada de primeira fica no nível leve", async () => {
  const { session, finished, calls } = setup(0, false);
  session.startTask("criar uma CLI de tarefas");
  const run = await finished;
  assert.equal(run.status, "done");
  assert.deepEqual(calls.filter((c) => c.agent === "Implementer").map((c) => c.tier), ["light"]);
  assert.equal(calls.filter((c) => c.agent === "Verifier").length, 1);
});

test("cascata no workflow: reprovação sobe light -> medium e repassa o que falhou", async () => {
  const { session, finished, calls } = setup(1, false);
  session.startTask("criar uma CLI de tarefas");
  const run = await finished;
  assert.equal(run.status, "done");
  const impl = calls.filter((c) => c.agent === "Implementer");
  assert.deepEqual(impl.map((c) => c.tier), ["light", "medium"]);
  assert.match(impl[1].prompt, /Tentativas anteriores/);
  assert.match(impl[1].prompt, /falha X com a entrada 3/);
});

test("cascata no workflow: esgota os 3 níveis e entrega a última com aviso", async () => {
  const { session, finished, calls, events } = setup(99, true);
  session.startTask("criar uma CLI de tarefas");
  const run = await finished;
  assert.equal(run.status, "done");
  assert.deepEqual(calls.filter((c) => c.agent === "Implementer").map((c) => c.tier), ["light", "medium", "heavy"]);
  assert.ok(events.some((e) => e.type === "message" && /não aprovou nenhuma tentativa/.test(e.text)));
});

test("cascata no workflow: orçamento de iterações para a cascata sem passar do teto", async () => {
  // plano(1) + impl(1) + juiz(1) + impl(1) = 4 chamadas e o teto é 4
  const { session, finished, calls } = setup(99, true, { maxIterations: 4 });
  session.startTask("criar uma CLI de tarefas");
  const run = await finished;
  assert.equal(run.status, "stopped");
  assert.match(run.stopReason, /iterações/);
  assert.ok(calls.length <= 4);
});

test("cascata no workflow: o mesmo motivo de reprovação duas vezes para por repetição", async () => {
  const { session, finished, calls, events } = setup(99, false);
  session.startTask("criar uma CLI de tarefas");
  await finished;
  assert.equal(calls.filter((c) => c.agent === "Implementer").length, 2); // repeatWindow=2 corta antes do heavy
  assert.ok(events.some((e) => e.type === "message" && /repetition/.test(e.text)));
});
