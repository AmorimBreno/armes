import assert from "node:assert/strict";
import { test } from "node:test";
import { loadGraphFile } from "../src/core/graph/load.js";
import { parseCond } from "../src/core/graph/normalize.js";
import { validateGraph } from "../src/core/graph/validate.js";

// Fábricas curtas para montar grafos de teste.
const task = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: "task", agent: "A", tier: "light", system: "s", prompt: "Tarefa: {{task}}", writes: id, ...extra });
const state = (...keys: string[]) => Object.fromEntries(keys.map((k) => [k, { type: "text" }]));
const codes = (def: unknown) => validateGraph(def).issues.map((i) => i.code);
const ok = (def: unknown) => {
  const r = validateGraph(def);
  assert.equal(r.ok, true, r.issues.map((i) => `${i.code}: ${i.message}`).join("\n"));
};
const bad = (def: unknown, code: string) => {
  const c = codes(def);
  assert.ok(c.includes(code), `esperava ${code}, veio ${JSON.stringify(c)}`);
};

/** Grafo paralelo válido: a ‖ b → j → fim. */
const parallelDef = (patch: (d: any) => void = () => {}) => {
  const d: any = {
    name: "p",
    state: state("a", "b", "j"),
    nodes: [
      { id: "par", type: "parallel", join: "j", branches: [{ name: "x", start: "a" }, { name: "y", start: "b" }] },
      task("a", { next: "j" }),
      task("b", { next: "j" }),
      { id: "j", type: "join", policy: "all", writes: "j", next: "fim" },
      { id: "fim", type: "end" },
    ],
  };
  patch(d);
  return d;
};

test("validador: os três workflows do repositório são válidos", () => {
  for (const f of ["workflows/plan-and-implement.yaml", "workflows/plan-implement-cascade.yaml", "workflows/demo-parallel.yaml"]) ok(loadGraphFile(f));
});

test("validador: formato antigo steps: vira grafo válido (compatibilidade)", () => {
  ok({
    name: "legado",
    steps: [
      { id: "plan", type: "agent", agent: "Planner", tier: "heavy", system: "s", prompt: "{{task}} {{feedback}}" },
      { id: "approve", type: "approval", message: "ok?", show: "plan", revise: "plan" },
      { id: "implement", type: "agent", agent: "Implementer", tier: "light", system: "s", prompt: "{{steps.plan.output}}" },
    ],
  });
});

test("validador: id duplicado é recusado", () => {
  bad({ name: "d", state: state("a"), nodes: [task("a"), task("a")] }, "id-duplicado");
});

test("validador: referências inexistentes (next, start, revise, show) são recusadas", () => {
  bad({ name: "r", state: state("a"), nodes: [task("a", { next: "fantasma" })] }, "ref-inexistente");
  bad({ name: "r", state: state("a"), start: "nada", nodes: [task("a")] }, "ref-inexistente");
  bad({ name: "r", state: state("a"), nodes: [task("a"), { id: "ap", type: "approval", message: "m", revise: "zzz" }] }, "ref-inexistente");
  bad({ name: "r", state: state("a"), nodes: [task("a"), { id: "ap", type: "approval", message: "m", show: "naoexiste" }] }, "chave-nao-declarada");
});

test("validador: marcador de modelo para passo/chave inexistente é recusado", () => {
  bad({ name: "t", state: state("a"), nodes: [task("a", { prompt: "{{steps.plano.output}}" })] }, "ref-inexistente");
  bad({ name: "t", state: state("a"), nodes: [task("a", { prompt: "{{state.sumiu}}" })] }, "chave-nao-declarada");
  bad({ name: "t", state: state("a"), nodes: [task("a", { prompt: "{{tarefa}}" })] }, "ref-inexistente");
});

test("validador: chave escrita sem declarar em state é recusada", () => {
  bad({ name: "k", state: {}, nodes: [task("a")] }, "chave-nao-declarada");
});

test("validador: rota sem else é recusada; com else passa", () => {
  const route = (withElse: boolean) => ({
    name: "rt",
    state: state("a", "b", "c"),
    nodes: [
      task("a"),
      { id: "r", type: "route", cases: [{ when: "a contains ok", to: "b" }], ...(withElse ? { else: "c" } : {}) },
      task("b", { next: "fim" }),
      task("c", { next: "fim" }),
      { id: "fim", type: "end" },
    ],
  });
  bad(route(false), "rota-sem-else");
  ok(route(true));
});

test("validador: ciclo sem limite (rota voltando) é recusado", () => {
  bad(
    {
      name: "c",
      state: state("a"),
      nodes: [task("a"), { id: "r", type: "route", cases: [{ when: "a empty", to: "a" }], else: "fim" }, { id: "fim", type: "end" }],
    },
    "ciclo-sem-limite",
  );
});

test("validador: loop com max e retorno é válido; sem max é recusado", () => {
  const loop = (max: unknown) => ({
    name: "l",
    state: { a: { type: "text" }, ok: { type: "boolean" } },
    nodes: [
      { id: "L", type: "loop", body: "a", max, until: "ok == true", next: "fim" },
      task("a", { next: "chk" }),
      task("chk", { writes: "ok", next: "L" }),
      { id: "fim", type: "end" },
    ],
  });
  ok(loop(3));
  bad(loop(undefined), "loop-sem-limite");
  bad(loop(0), "loop-sem-limite");
});

test("validador: corpo de loop que nunca volta é recusado", () => {
  bad(
    { name: "l", state: state("a"), nodes: [{ id: "L", type: "loop", body: "a", max: 2, next: "fim" }, task("a", { next: "fim" }), { id: "fim", type: "end" }] },
    "escopo",
  );
  bad(
    { name: "l", state: state("a"), nodes: [{ id: "L", type: "loop", body: "a", max: 2, next: "fim" }, task("a", { next: null }), { id: "fim", type: "end" }] },
    "loop-sem-retorno",
  );
});

test("validador: paralelo com join completo é válido", () => {
  ok(parallelDef());
});

test("validador: ramo que nunca chega ao join (join incompleto) é recusado", () => {
  bad(parallelDef((d) => (d.nodes[2] = task("b", { next: null }))), "join-incompleto");
  bad(parallelDef((d) => (d.nodes[2] = task("b", { next: "fim" }))), "join-incompleto");
});

test("validador: chave escrita por dois ramos paralelos é recusada; escrita em sequência passa", () => {
  bad(parallelDef((d) => (d.nodes[2].writes = "a")), "chave-dupla");
  ok({ name: "seq", state: state("a"), nodes: [task("p1", { writes: "a" }), task("p2", { writes: "a" })] });
});

test("validador: ramo lendo chave do ramo irmão (contexto isolado) é recusado", () => {
  bad(parallelDef((d) => (d.nodes[2].prompt = "use {{state.a}}")), "leitura-isolada");
});

test("validador: nó inalcançável é recusado", () => {
  bad({ name: "u", state: state("a", "b"), nodes: [task("a", { next: "fim" }), { id: "fim", type: "end" }, task("b")] }, "inalcancavel");
});

test("validador: approval.revise apontando para depois é recusado; para antes passa", () => {
  const ap = (revise: string) => ({
    name: "ap",
    state: state("a", "b"),
    nodes: [task("a"), { id: "ap", type: "approval", message: "ok?", show: "a", revise }, task("b")],
  });
  ok(ap("a"));
  bad(ap("b"), "revise-adiante");
  bad(ap("ap"), "revise-adiante");
});

test("validador: aprovação dentro de ramo paralelo é recusada", () => {
  bad(
    parallelDef((d) => {
      d.nodes[1] = task("a", { next: "apr" });
      d.nodes.push({ id: "apr", type: "approval", message: "m", next: "j" });
    }),
    "aprovacao-em-ramo",
  );
});

test("validador: saltar de um ramo para outro (escopo) é recusado", () => {
  bad(parallelDef((d) => (d.nodes[1] = task("a", { next: "b" }))), "escopo");
});

test("validador: join sem parallel e join alcançado por fora dos ramos são recusados", () => {
  bad({ name: "j", state: state("a", "j"), nodes: [task("a"), { id: "j", type: "join", policy: "all" }] }, "join-sem-parallel");
});

test("validador: join best sem agente juiz é recusado; com agente passa", () => {
  bad(parallelDef((d) => (d.nodes[3].policy = "best")), "best-sem-agente");
  ok(parallelDef((d) => Object.assign(d.nodes[3], { policy: "best", agent: "Juiz", tier: "medium" })));
});

test("validador: fim do grafo dentro de ramo é recusado", () => {
  bad(parallelDef((d) => (d.nodes[2] = task("b", { next: "fim" }))), "fim-em-escopo");
});

test("validador: subfluxo válido passa; recursivo e com chave inexistente são recusados", () => {
  const sub = (flows: any, inputs: any = { x: "a" }) => ({
    name: "s",
    state: state("a", "r"),
    nodes: [task("a"), { id: "sf", type: "subflow", flow: "filho", inputs, outputs: { r: "y" } }],
    flows,
  });
  const filho = { state: state("x", "y"), nodes: [task("y", { prompt: "{{state.x}}" })] };
  ok(sub({ filho }));
  bad(sub({ filho }, { naoexiste: "a" }), "chave-nao-declarada");
  bad(sub({ filho: { state: state("x", "y"), nodes: [task("y"), { id: "de-novo", type: "subflow", flow: "filho" }] } }), "subflow-recursivo");
  bad({ name: "s", state: state("a"), nodes: [task("a"), { id: "sf", type: "subflow", flow: "sumiu" }] }, "ref-inexistente");
});

test("validador: condição com chave não declarada ou embutido inexistente é recusada", () => {
  const r = (when: string) => ({
    name: "c",
    state: state("a"),
    nodes: [task("a"), { id: "r", type: "route", cases: [{ when, to: "fim" }], else: "fim" }, { id: "fim", type: "end" }],
  });
  ok(r("a exists"));
  bad(r("nota > 3"), "chave-nao-declarada");
  bad(r("$loop.naoexiste >= 2"), "ref-inexistente");
});

test("condições em texto viram objetos determinísticos", () => {
  assert.deepEqual(parseCond("nota >= 0.8"), { key: "nota", gte: 0.8 });
  assert.deepEqual(parseCond('veredito.ok == true and texto contains "erro"'), { all: [{ key: "veredito.ok", eq: true }, { key: "texto", contains: "erro" }] });
  assert.deepEqual(parseCond("a exists or not b empty"), { any: [{ key: "a", exists: true }, { not: { key: "b", empty: true } }] });
  assert.throws(() => parseCond("isso não é condição"), /condição inválida/);
});
