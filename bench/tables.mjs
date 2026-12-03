// Gera tabelas em Markdown a partir de bench/runs/*.json. Exporta funções usadas por build-docs.mjs.
import { readFileSync, existsSync } from "node:fs";
const J = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);
const f2 = (x) => x.toFixed(2), f3 = (x) => x.toFixed(3), f4 = (x) => x.toFixed(4);
const k = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const row = (...c) => `| ${c.join(" | ")} |`;
const table = (head, rows) => [row(...head), row(...head.map(() => "---")), ...rows.map((r) => row(...r))].join("\n");

const mean = (x) => x.reduce((s, v) => s + v, 0) / x.length;
const sdv = (x) => (x.length < 2 ? 0 : Math.sqrt(x.reduce((s, v) => s + (v - mean(x)) ** 2, 0) / (x.length - 1)));
export function baselineTable() { // execuções reais repetidas: média, desvio e IC95% (bench/stats.mjs)
  const S = J("bench/runs/stats.json"); if (!S) return "(rode node bench/stats.mjs)";
  const f = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : "–");
  return table(["Tarefa", "Modelo", "n", "Custo US$ média ± dp", "IC95% custo", "Nota média ± dp", "% com 100% nos ocultos", "Tempo médio (s)", "Turnos"],
    S.cells.map((c) => [c.task, c.model, c.n, `${f(c.cost.mean)} ± ${f(c.cost.sd)}`, `[${f(c.cost.ci[0])}; ${f(c.cost.ci[1])}]`, `${f(c.score.mean, 1)} ± ${f(c.score.sd, 1)}`, `${(c.pass * 100).toFixed(0)}%`, f(c.sec.mean, 0), f(c.turns.mean, 1)]));
}
export function baselineRatios() {
  const S = J("bench/runs/stats.json"); if (!S) return "";
  const tasks = [...new Set(S.cells.map((c) => c.task))];
  return table(["Tarefa", "Opus / Haiku", "Sonnet / Haiku", "Opus / Sonnet"], tasks.map((t) => {
    const g = (m) => S.cells.find((c) => c.task === t && c.model === m)?.cost.mean ?? NaN;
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
export function cascadeTable() { // custo esperado da cascata sobre amostras reais (bench/stats.mjs)
  const S = J("bench/runs/stats.json"); if (!S) return "";
  const pct = (x) => `${(x * 100).toFixed(0)}%`;
  return table(["Tarefa", "Sempre Opus", "Sempre Sonnet", "Sempre Haiku", "Cascata, verificador oculto", "Economia vs Opus", "Cascata, verificador visível", "Economia vs Opus", "Nota entregue (visível)"],
    S.cascade.map((c) => [c.task, f3(c.opus), f3(c.sonnet ?? NaN), f3(c.haiku), f4(c.cascadeOracle.cost), pct(c.savingOracle), f4(c.cascadeVisible.cost), pct(c.savingVisible), c.cascadeVisible.quality.toFixed(1)]));
}
export function costBreakdown() {
  const b = J("bench/runs/baseline-claude.json") ?? [];
  const P = J("bench/lib/pricing.json").models;
  const keys = [...new Set(b.map((r) => `${r.task}|${r.model}`))];
  return table(["Tarefa", "Modelo", "Escrita de cache", "Leitura de cache", "Saída", "Entrada direta", "Total médio (US$)"], keys.map((kk) => {
    const [task, model] = kk.split("|"), v = b.filter((r) => r.task === task && r.model === model), p = P[model];
    const m = (f) => mean(v.map(f));
    const w = m((r) => r.cacheWrite) * p.cacheWrite / 1e6, rd = m((r) => r.cacheRead) * p.cacheRead / 1e6, o = m((r) => r.output) * p.output / 1e6, i = m((r) => r.input) * p.input / 1e6, t = w + rd + o + i;
    const pc = (x) => `${(100 * x / t).toFixed(0)}%`;
    return [task, model, pc(w), pc(rd), pc(o), pc(i), f3(t)];
  }));
}
if (process.argv[1]?.endsWith("tables.mjs")) {
  console.log(baselineTable(), "\n", baselineRatios(), "\n", summaryAblation(1), "\n", leaveOneOut(1), "\n", summaryAblation(4), "\n", leaveOneOut(4), "\n", stopTable(), "\n", routingTable());
}
