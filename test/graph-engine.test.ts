import assert from "node:assert/strict";
import { test } from "node:test";
import {
  compileGraph,
  GraphRun,
  type ApprovalDecision,
  type ApprovalRequest,
  type Checkpoint,
  type NodeEvent,
  type TaskRequest,
  type TaskResult,
} from "../src/core/graph/index.js";

const task = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: "task", agent: `Ag-${id}`, tier: "light", system: "s", prompt: `${id}: {{task}}`, writes: id, ...extra });
const st = (...keys: string[]) => Object.fromEntries(keys.map((k) => [k, { type: "text" }]));

function host(opts: { reply?: (r: TaskRequest) => TaskResult | Promise<TaskResult>; decide?: (r: ApprovalRequest) => ApprovalDecision } = {}) {
  const calls: TaskRequest[] = [];
  const cps: Checkpoint[] = [];
  const events: NodeEvent[] = [];
  const approvals: ApprovalRequest[] = [];
  return {
    calls,
    cps,
    events,
    approvals,
    h: {
      task: async (r: TaskRequest) => {
        calls.push(r);
        r.budget.charge(0.01);
        return opts.reply ? opts.reply(r) : { kind: "ok" as const, text: `saída de ${r.path}` };
      },
      approval: async (r: ApprovalRequest) => {
        approvals.push(r);
        return opts.decide ? opts.decide(r) : { kind: "approve" as const };
      },
      checkpoint: (cp: Checkpoint) => cps.push(cp),
      event: (e: NodeEvent) => events.push(e),
    },
  };
}

const run = (def: unknown, h: ReturnType<typeof host>, extra: { checkpoint?: Checkpoint; signal?: AbortSignal } = {}) =>
  new GraphRun(compileGraph(def), h.h, { task: "T", signal: extra.signal ?? new AbortController().signal, checkpoint: extra.checkpoint }).run();
const never = () => new Promise<TaskResult>(() => {});

/** a ‖ b → j */
const par = (patch: (d: any) => void = () => {}) => {
  const d: any = {
    name: "par",
    state: st("pre", "a", "b", "j", "pos"),
    nodes: [
      task("pre"),
      { id: "p", type: "parallel", join: "j", branches: [{ name: "x", start: "a" }, { name: "y", start: "b" }] },
      task("a", { next: "j", prompt: "a vê {{state.pre}}" }),
      task("b", { next: "j", prompt: "b vê {{state.pre}}" }),
      { id: "j", type: "join", policy: "all", writes: "j", next: "pos" },
      task("pos", { prompt: "pos vê {{state.a}} e {{state.b}}" }),
    ],
  };
  patch(d);
  return d;
};

test("motor: sequência linear grava checkpoint a cada nó e preenche o estado", async () => {
  const h = host();
  const out = await run({ name: "lin", state: st("a", "b"), nodes: [task("a"), task("b", { prompt: "usa {{steps.a.output}}" })] }, h);
  assert.equal(out.status, "done");
  assert.equal(out.state.b, "saída de b");
  assert.equal(h.calls[1].prompt, "usa saída de a");
  assert.deepEqual(h.calls.map((c) => c.papel), ["executor", "executor"]);
  assert.ok(h.cps.length >= 2);
  assert.deepEqual(h.cps.map((c) => c.seq), [...h.cps.map((c) => c.seq)].sort((x, y) => x - y));
  assert.equal(h.cps.at(-1)!.root.status, "done");
});

test("motor: rota é determinística sobre o estado (json tipado)", async () => {
  const def = {
    name: "rota",
    state: { rev: { type: "json" }, ok: { type: "text" }, fix: { type: "text" } },
    nodes: [
      task("rev", { writes: "rev" }),
      { id: "r", type: "route", cases: [{ when: "rev.accept == true", to: "ok" }], else: "fix" },
      task("ok", { next: null }),
      task("fix", { next: null }),
    ],
  };
  for (const [accept, expected] of [[true, "ok"], [false, "fix"]] as const) {
    const h = host({ reply: (r) => ({ kind: "ok", text: r.path === "rev" ? `\`\`\`json\n{"accept": ${accept}}\n\`\`\`` : "feito" }) });
    const out = await run(def, h);
    assert.equal(out.status, "done");
    assert.deepEqual(h.calls.map((c) => c.path), ["rev", expected]);
    assert.ok(h.events.some((e) => e.nodeId === "r" && e.detail === `→ ${expected}`));
  }
});

test("motor: loop para na condição de saída e respeita o limite", async () => {
  const def = (max: number) => ({
    name: "loop",
    state: { tentativa: { type: "text" }, nota: { type: "number" }, fim: { type: "text" } },
    nodes: [
      { id: "L", type: "loop", body: "tentativa", max, until: "nota >= 8", next: "fim" },
      task("tentativa"),
      task("nota", { writes: "nota", next: "L" }),
      { id: "fim", type: "route", cases: [{ when: "$loop.L >= 3", to: "esgotou" }], else: "fim2" },
      task("esgotou", { writes: "fim", next: null }),
      task("fim2", { writes: "fim", next: null }),
    ],
  });
  let notas = [5, 9];
  let h = host({ reply: (r) => ({ kind: "ok", text: r.path === "nota" ? String(notas.shift()) : "x" }) });
  let out = await run(def(5), h);
  assert.equal(h.calls.filter((c) => c.path === "tentativa").length, 2);
  assert.equal(out.state.nota, 9);
  assert.equal(h.calls.at(-1)!.path, "fim2");

  notas = [1, 1, 1, 1, 1];
  h = host({ reply: (r) => ({ kind: "ok", text: r.path === "nota" ? String(notas.shift()) : "x" }) });
  out = await run(def(3), h);
  assert.equal(h.calls.filter((c) => c.path === "tentativa").length, 3, "max=3 limita as iterações");
  assert.equal(h.calls.at(-1)!.path, "esgotou");
});

test("motor: paralelo roda os ramos ao mesmo tempo, com contexto isolado, e o join junta", async () => {
  const started: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const h = host({
    reply: async (r) => {
      started.push(r.path);
      if (r.path === "a" || r.path === "b") {
        if (started.includes("a") && started.includes("b")) release();
        await gate; // só termina quando os dois ramos já começaram
      }
      return { kind: "ok", text: `saída de ${r.path}` };
    },
  });
  const out = await run(par(), h);
  assert.equal(out.status, "done");
  const a = h.calls.find((c) => c.path === "a")!;
  assert.equal(a.ramo, "p/x");
  assert.equal(a.prompt, "a vê saída de pre");
  // enquanto os ramos rodam, o estado da raiz não tem o que eles escreveram
  const mid = h.cps.find((c) => c.root.par && c.root.par.branches.x.status === "done")!;
  assert.equal(mid.root.local.a, undefined);
  assert.equal(mid.root.par!.branches.x.local.a, "saída de a");
  assert.equal(out.state.j, "## x\nsaída de a\n\n## y\nsaída de b");
  assert.equal(h.calls.at(-1)!.prompt, "pos vê saída de a e saída de b");
});

test("motor: join best chama o juiz (papel junção) e fica só com o ramo escolhido", async () => {
  const h = host({ reply: (r) => ({ kind: "ok", text: r.path === "j" ? '{"best": 2, "reason": "mais completo"}' : `saída de ${r.path}` }) });
  const out = await run(
    par((d) => Object.assign(d.nodes[4], { policy: "best", agent: "Juiz", tier: "medium" })),
    h,
  );
  const judge = h.calls.find((c) => c.path === "j")!;
  assert.equal(judge.papel, "junção");
  assert.match(judge.prompt, /### 1\. ramo x[\s\S]*### 2\. ramo y/);
  assert.equal(out.state.j, "saída de b");
  assert.equal(out.state.b, "saída de b");
  assert.equal(out.state.a, undefined, "o perdedor não entra no estado");
});

test("motor: fail-fast cancela o ramo irmão e a execução falha com o motivo", async () => {
  let siblingSignal: AbortSignal | undefined;
  const h = host({
    reply: async (r) => {
      if (r.path === "a") return { kind: "failed", reason: "erro na API" };
      if (r.path === "b") {
        siblingSignal = r.signal;
        await new Promise((ok) => r.signal.addEventListener("abort", ok));
        return { kind: "aborted" };
      }
      return { kind: "ok", text: "ok" };
    },
  });
  const out = await run(par(), h);
  assert.equal(out.status, "failed");
  assert.match(out.reason!, /ramo x falhou: erro na API/);
  assert.equal(siblingSignal?.aborted, true);
  assert.ok(!h.calls.some((c) => c.path === "pos"));
});

test("motor: continue segue com os ramos bons e registra $falhas para uma rota", async () => {
  const h = host({ reply: (r) => (r.path === "a" ? { kind: "failed", reason: "quebrou" } : { kind: "ok", text: `saída de ${r.path}` }) });
  const out = await run(
    par((d) => {
      d.nodes[1].onFailure = "continue";
      d.nodes[4].next = "r";
      d.nodes[5].next = null;
      d.nodes.push(
        { id: "r", type: "route", cases: [{ when: "$falhas.j contains x", to: "refaz" }], else: "pos" },
        task("refaz", { writes: "pos", next: null }),
      );
    }),
    h,
  );
  assert.equal(out.status, "done");
  assert.equal(out.state.j, "## y\nsaída de b");
  assert.equal(h.calls.at(-1)!.path, "refaz");
});

test("motor: orçamento por ramo encerra só aquele ramo", async () => {
  const def = par((d) => {
    d.nodes[1].onFailure = "continue";
    d.nodes[1].branches[0].budget = { iterations: 1 };
    d.nodes[2] = task("a", { next: "a2", prompt: "a" });
    d.nodes.push(task("a2", { next: "j", prompt: "a2" }));
    d.state.a2 = { type: "text" };
    Object.assign(d.nodes[5], { prompt: "pos", next: null });
  });
  const h = host();
  const out = await run(def, h);
  assert.equal(out.status, "done");
  assert.ok(!h.calls.some((c) => c.path === "a2"), "a2 não roda: o ramo x já gastou sua chamada");
  assert.ok(h.events.some((e) => e.nodeId === "a2" && e.status === "failed" && /orçamento do ramo x/.test(e.detail ?? "")));
  assert.equal(h.cps.at(-1)!.root.failed.j?.[0], "x");
});

test("motor: aprovação refaz com ajustes, aprova, rejeita e respeita maxRevisions", async () => {
  const def = (maxRevisions = 5) => ({
    name: "ap",
    state: st("plan", "impl"),
    nodes: [task("plan", { prompt: "plano {{feedback}}" }), { id: "ap", type: "approval", message: "ok?", show: "plan", revise: "plan", maxRevisions }, task("impl")],
  });
  const seq: ApprovalDecision[] = [{ kind: "revise", feedback: "mais curto" }, { kind: "approve" }];
  let h = host({ decide: () => seq.shift()! });
  let out = await run(def(), h);
  assert.equal(out.status, "done");
  assert.deepEqual(h.calls.map((c) => c.path), ["plan", "plan", "impl"]);
  assert.match(h.calls[1].prompt, /Ajustes pedidos pelo humano \(leve em conta\): mais curto/);
  assert.equal(h.calls[1].feedback, "mais curto");
  assert.equal(h.calls[2].feedback, undefined, "o ajuste vale só para o passo refeito");
  assert.equal(h.approvals[0].content, "saída de plan");

  h = host({ decide: () => ({ kind: "reject" }) });
  out = await run(def(), h);
  assert.equal(out.status, "rejected");
  assert.ok(!h.calls.some((c) => c.path === "impl"));

  const decisions: ApprovalDecision[] = [{ kind: "revise", feedback: "1" }, { kind: "approve" }];
  h = host({ decide: () => decisions.shift()! });
  await run(def(1), h);
  assert.deepEqual(h.approvals.map((a) => a.revise), ["ok", "limit"], "depois de 1 ajuste o host é avisado do limite");
});

test("motor: subfluxo tem estado próprio, recebe entradas e devolve saídas", async () => {
  const h = host({ reply: (r) => ({ kind: "ok", text: `[${r.prompt}]` }) });
  const out = await run(
    {
      name: "pai",
      state: st("a", "r", "segredo"),
      nodes: [task("segredo"), task("a"), { id: "sf", type: "subflow", flow: "filho", inputs: { x: "a" }, outputs: { r: "y" } }],
      flows: { filho: { state: st("x", "y"), nodes: [task("y", { prompt: "filho vê {{state.x}}" })] } },
    },
    h,
  );
  assert.equal(out.status, "done");
  const child = h.calls.find((c) => c.path === "sf/y")!;
  assert.equal(child.prompt, "filho vê [a: T]");
  assert.equal(out.state.r, "[filho vê [a: T]]");
  assert.equal(out.state.y, undefined, "chaves do subfluxo não vazam para o pai");
});

test("motor: retomada depois de queda não refaz nós concluídos", async () => {
  const def = { name: "lin", state: st("a", "b", "c"), nodes: [task("a"), task("b"), task("c", { prompt: "c usa {{state.a}}" })] };
  const h1 = host({ reply: (r) => (r.path === "b" ? never() : { kind: "ok", text: `primeira ${r.path}` }) });
  void run(def, h1); // o app "cai" com b no meio
  await new Promise((r) => setTimeout(r, 10));
  const cp = h1.cps.at(-1)!;
  assert.equal(cp.root.at, "b");

  const h2 = host();
  const out = await run(def, h2, { checkpoint: JSON.parse(JSON.stringify(cp)) });
  assert.equal(out.status, "done");
  assert.deepEqual(h2.calls.map((c) => c.path), ["b", "c"]);
  assert.equal(h2.calls[1].prompt, "c usa primeira a");
});

test("motor: retomada no meio do paralelo só refaz o ramo que não terminou", async () => {
  const h1 = host({ reply: (r) => (r.path === "b" ? never() : { kind: "ok", text: `primeira ${r.path}` }) });
  void run(par(), h1);
  await new Promise((r) => setTimeout(r, 10));
  const cp = h1.cps.at(-1)!;
  assert.equal(cp.root.par?.branches.x.status, "done");

  const h2 = host();
  const out = await run(par(), h2, { checkpoint: cp });
  assert.equal(out.status, "done");
  assert.deepEqual(h2.calls.map((c) => c.path), ["b", "pos"]);
  assert.equal(out.state.j, "## x\nprimeira a\n\n## y\nsaída de b");
});

test("motor: retomada parada em aprovação pergunta de novo sem refazer nada", async () => {
  const def = { name: "ap", state: st("plan", "impl"), nodes: [task("plan"), { id: "ap", type: "approval", message: "ok?", show: "plan", revise: "plan" }, task("impl")] };
  const h1 = host({ decide: () => new Promise<ApprovalDecision>(() => {}) as any });
  void run(def, h1);
  await new Promise((r) => setTimeout(r, 10));
  const cp = h1.cps.at(-1)!;
  assert.equal(cp.root.status, "waiting");

  const h2 = host();
  const out = await run(def, h2, { checkpoint: cp });
  assert.equal(out.status, "done");
  assert.equal(h2.approvals[0].content, "saída de plan");
  assert.deepEqual(h2.calls.map((c) => c.path), ["impl"]);
});

test("motor: parar (abort) e parada global encerram a execução", async () => {
  const ctrl = new AbortController();
  const h = host({
    reply: async (r) => {
      if (r.path === "pre") return { kind: "ok", text: "ok" };
      ctrl.abort();
      return { kind: "aborted" };
    },
  });
  assert.equal((await run(par(), h, { signal: ctrl.signal })).status, "aborted");

  const h2 = host({ reply: (r) => (r.path === "a" ? { kind: "stopped", reason: "limite de 8 iterações" } : { kind: "ok", text: "ok" }) });
  const out = await run(par((d) => (d.nodes[1].onFailure = "continue")), h2);
  assert.equal(out.status, "stopped", "parada global vale mesmo com continue");
  assert.equal(out.reason, "limite de 8 iterações");
});
