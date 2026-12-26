import assert from "node:assert/strict";
import { test } from "node:test";
import { parallelFraction, runMulti, type MultiDeps, type Plan } from "../bench/commander/multi.js";

const U = (c = 0.01) => ({ costUsd: c, inTok: 100, outTok: 50 });
const plan: Plan = { contract: "c", subtasks: [
  { id: "a", title: "A", files: ["a.js"], spec: "faça a" },
  { id: "b", title: "B", files: ["b.js"], spec: "faça b" },
] };
function deps(over: Partial<MultiDeps> = {}): MultiDeps {
  return {
    decompose: async () => ({ plan, ...U(0.05) }),
    execute: async (sub) => ({ files: { [sub.files[0]]: `// ${sub.id}` }, summary: "ok", ok: true, ...U(0.02) }),
    verify: async (f) => ({ ok: Object.keys(f).length === 2, feedback: "faltou arquivo" }),
    ...over,
  };
}

test("multi: divide, executa em paralelo, junta e mede custo por papel", async () => {
  let t = 0;
  const o = await runMulti("tarefa", deps(), { now: () => (t += 10) });
  assert.equal(o.ok, true);
  assert.equal(o.stop, "passed");
  assert.deepEqual(Object.keys(o.files).sort(), ["a.js", "b.js"]);
  assert.equal(o.metrics.nSubtasks, 2);
  assert.ok(Math.abs(o.metrics.costByRole.executor - 0.04) < 1e-9);
  assert.ok(Math.abs(o.metrics.costByRole.orquestrador - 0.05) < 1e-9);
  assert.ok(o.metrics.coordinationShare > 0.5 && o.metrics.coordinationShare < 0.6);
});

test("multi: ramo que escreve fora do dono é descartado e conta como fora do escopo", async () => {
  const o = await runMulti("t", deps({ execute: async (sub) => ({ files: sub.id === "a" ? { "a.js": "x" } : { "b.js": "y", "a.js": "invasor" }, summary: "", ok: true, ...U() }) }));
  assert.ok(o.metrics.outOfScope.includes("b:a.js"));
  assert.equal(o.files["a.js"], "x");
});

test("multi: falha de ramo com continue segue para a junção e o verificador reprova", async () => {
  const o = await runMulti("t", deps({ execute: async (sub) => (sub.id === "a" ? { files: {}, summary: "quebrou", ok: false, ...U() } : { files: { "b.js": "b" }, summary: "", ok: true, ...U() }) }));
  assert.equal(o.ok, false);
  assert.equal(o.stop, "verify-failed");
});

test("multi: fail-fast para sem juntar", async () => {
  const o = await runMulti("t", deps({ execute: async () => ({ files: {}, summary: "x", ok: false, ...U() }) }), { onBranchFailure: "fail-fast" });
  assert.equal(o.stop, "branch-failed");
});

test("multi: retrabalho do ramo repassa o motivo e conta", async () => {
  let n = 0; const handoffs: (string | undefined)[] = [];
  const o = await runMulti("t", deps({ execute: async (sub, ctx) => { handoffs.push(ctx.handoff); return sub.id === "a" && n++ === 0 ? { files: {}, summary: "erro X", ok: false, ...U() } : { files: { [sub.files[0]]: "ok" }, summary: "", ok: true, ...U() }; } }), { maxRetriesPerBranch: 1 });
  assert.equal(o.ok, true);
  assert.equal(o.metrics.reworkBranches, 1);
  assert.ok(handoffs.some((h) => h?.includes("erro X")));
});

test("multi: reparo pós-junção roda uma vez e é contabilizado como junção", async () => {
  let fixed = false;
  const o = await runMulti("t", deps({
    verify: async () => ({ ok: fixed, feedback: "teste falhou" }),
    repair: async (files) => { fixed = true; return { files: { ...files, "c.js": "fix" }, ok: true, ...U(0.03) }; },
  }));
  assert.equal(o.ok, true);
  assert.equal(o.metrics.repairs, 1);
  assert.ok(o.metrics.costByRole["junção"] >= 0.03);
});

test("multi: modos de contexto isolam o ramo", async () => {
  const seen: Record<string, string> = {};
  for (const m of ["minimal", "summary", "full"] as const)
    await runMulti("TAREFA GRANDE", deps({ execute: async (sub, ctx) => { seen[m] = ctx.context; return { files: { [sub.files[0]]: "" }, summary: "", ok: true, ...U() }; } }), { contextMode: m });
  assert.equal(seen.minimal, "");
  assert.match(seen.summary, /Outras subtarefas/);
  assert.match(seen.full, /Tarefa completa/);
});

test("multi: falha na divisão devolve decompose-failed", async () => {
  const o = await runMulti("t", deps({ decompose: async () => { throw new Error("json inválido"); } }));
  assert.equal(o.stop, "decompose-failed");
});

test("parallelFraction", () => {
  assert.equal(parallelFraction([{ s: 0, e: 10 }]), 0);
  assert.equal(parallelFraction([{ s: 0, e: 10 }, { s: 0, e: 10 }]), 1);
  assert.equal(parallelFraction([{ s: 0, e: 10 }, { s: 5, e: 10 }]), 0.5);
  assert.equal(parallelFraction([{ s: 0, e: 5 }, { s: 5, e: 10 }]), 0);
});
