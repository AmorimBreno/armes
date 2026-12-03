// Gera tabelas em Markdown a partir de bench/runs/*.json. Exporta funções usadas por build-docs.mjs.
import { readFileSync, existsSync } from "node:fs";
const J = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);
const f2 = (x) => x.toFixed(2), f3 = (x) => x.toFixed(3), f4 = (x) => x.toFixed(4);
const k = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const row = (...c) => `| ${c.join(" | ")} |`;
const table = (head, rows) => [row(...head), row(...head.map(() => "---")), ...rows.map((r) => row(...r))].join("\n");

export function baselineTable() {
  const b = J("bench/runs/baseline-claude.json") ?? [];
  return table(["Tarefa", "Modelo", "Nota oculta", "Features", "Turnos", "Tool calls", "Entrada", "Saída", "Cache lido", "Cache escrito", "Tempo (s)", "Custo (US$)", "LOC"],
    b.map((r) => [r.task, r.model, `${r.score} (${r.passed}/${r.total})`, r.features, r.turns, r.toolCalls, r.input, k(r.output), k(r.cacheRead), k(r.cacheWrite), (r.durationMs / 1000).toFixed(0), f3(r.costUsd), r.loc]));
}
export function baselineRatios() {
  const b = J("bench/runs/baseline-claude.json") ?? [];
  return table(["Tarefa", "Opus / Haiku", "Sonnet / Haiku", "Opus / Sonnet"], ["basic", "medium", "hard"].map((t) => {
    const g = (m) => b.find((r) => r.task === t && r.model === m)?.costUsd ?? NaN;
    return [t, `${(g("opus") / g("haiku")).toFixed(0)}x`, `${(g("sonnet") / g("haiku")).toFixed(0)}x`, `${(g("opus") / g("sonnet")).toFixed(1)}x`];
  }));
}
const cost = (r) => r.costUsd.sonnet + r.sideCostUsd;
export function ablationTable(scale, scenario) {
  const a = (J(`bench/runs/ablation-scale${scale}.json`) ?? []).filter((r) => r.scenario === scenario);
  const v0 = a.find((r) => r.variant === "V0");
  const v2 = a.find((r) => r.variant === "V2");
  if (!v0) return "(sem dados)";
  return table(["Id", "Configuração", "Turnos", "Pico de contexto", "Entrada base", "Cache lido", "Cache escrito", "Saída", "Custo (US$, Sonnet)", "vs V0", "vs V2", "Falhas de recall", "Compact.", "Podados", "Truncados", "Overhead (ms)"],
    a.map((r) => [r.variant, r.label, r.turns, k(r.peakRequestTokens), k(r.use.input), k(r.use.cacheRead), k(r.use.cacheWrite), k(r.use.output), f4(cost(r)), `${(100 * (cost(r) / cost(v0) - 1)).toFixed(0)}%`, `${(100 * (cost(r) / cost(v2) - 1)).toFixed(0)}%`, r.recallFailures, r.compactions, r.prunedResults, r.truncatedResults, r.layerOverheadMs.toFixed(1)]));
}
export function summaryAblation(scale) {
  const a = J(`bench/runs/ablation-scale${scale}.json`) ?? [];
  const ids = ["V1", "V2", "V3", "V4", "V5", "V6", "V7", "V7b", "V8", "V9", "V10", "V11"];
  const sc = ["basic", "medium", "codebase"];
  const c = (s, v) => { const r = a.find((x) => x.scenario === s && x.variant === v); return r ? cost(r) : NaN; };
  return table(["Variante", ...sc.map((s) => `${s}: US$ (vs V0)`)], [["V0 baseline", ...sc.map((s) => f3(c(s, "V0")))], ...ids.map((v) => [v, ...sc.map((s) => `${f3(c(s, v))} (${(100 * (c(s, v) / c(s, "V0") - 1)).toFixed(0)}%)`)])]);
}
export function leaveOneOut(scale) {
  const a = J(`bench/runs/ablation-scale${scale}.json`) ?? [];
  const sc = ["basic", "medium", "codebase"];
  const c = (s, v) => cost(a.find((x) => x.scenario === s && x.variant === v));
  return table(["Removida", ...sc.map((s) => `${s}: US$ (Δ vs todas)`)], [["nenhuma (V11 todas)", ...sc.map((s) => f3(c(s, "V11")))], ...["L-a", "L-b", "L-c", "L-d", "L-f"].map((v) => [{ "L-a": "(a) prefixo+cache", "L-b": "(b) truncar+podar", "L-c": "(c) compactar", "L-d": "(d) sob demanda", "L-f": "(f) subagente" }[v], ...sc.map((s) => `${f3(c(s, v))} (${(100 * (c(s, v) / c(s, "V11") - 1)).toFixed(0)}%)`)])]);
}
export function stopTable() {
  const r = J("bench/runs/stop-rules.json") ?? [];
  return table(["Cenário", "Config", "Turnos", "Parou por", "Custo (US$)"], r.map((x) => [x.scenario, `${x.config} ${x.label}`, x.turns, x.stopReason, f4(x.usd)]));
}
export function routingTable() {
  const r = J("bench/runs/routing.json");
  if (!r) return "(sem dados)";
  const rows = [];
  for (const [name, o] of [["Regras (Commander v1)", r.rules], ["LLM pequeno (Haiku, real)", r.llmHaiku], ["Sempre medium", r.alwaysMedium]]) {
    if (!o) continue;
    for (const set of ["dev", "test", "heldout"]) if (o[set]) rows.push([name, set, o[set].n, `${(100 * o[set].accuracy).toFixed(1)}%`, o[set].underRouted, o[set].overRouted]);
  }
  return table(["Classificador", "Conjunto", "N", "Acurácia", "Sub-roteados (risco)", "Super-roteados (custo)"], rows);
}
export function cascadeTable() {
  const r = J("bench/runs/cascade.json") ?? [];
  return table(["Tarefa", "Estratégia", "Tentativas", "Modelo final", "Nota", "Custo (US$)"], r.map((x) => [x.task, x.strategy, x.attempts.join(" → "), x.finalModel, x.score, f4(x.costUsd)]));
}
export function costBreakdown() {
  const b = J("bench/runs/baseline-claude.json") ?? [];
  const P = J("bench/lib/pricing.json").models;
  return table(["Tarefa", "Modelo", "Escrita de cache", "Leitura de cache", "Saída", "Entrada direta", "Total (US$)"], b.map((r) => {
    const p = P[r.model], w = r.cacheWrite * p.cacheWrite / 1e6, rd = r.cacheRead * p.cacheRead / 1e6, o = r.output * p.output / 1e6, i = r.input * p.input / 1e6, t = w + rd + o + i;
    const pc = (x) => `${(100 * x / t).toFixed(0)}%`;
    return [r.task, r.model, pc(w), pc(rd), pc(o), pc(i), f3(t)];
  }));
}
if (process.argv[1]?.endsWith("tables.mjs")) {
  console.log(baselineTable(), "\n", baselineRatios(), "\n", summaryAblation(1), "\n", leaveOneOut(1), "\n", summaryAblation(4), "\n", leaveOneOut(4), "\n", stopTable(), "\n", routingTable());
}
