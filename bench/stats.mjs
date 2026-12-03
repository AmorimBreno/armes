#!/usr/bin/env node
// Estatística das execuções reais repetidas + economia da cascata barato-primeiro (medido nas amostras, não simulado).
import { readFileSync, writeFileSync } from "node:fs";
const runs = JSON.parse(readFileSync("bench/runs/baseline-claude.json", "utf8"));
const T95 = [0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228]; // t bicaudal 95%, gl = n-1
const tcrit = (n) => (n < 2 ? NaN : T95[Math.min(n - 1, 10)] ?? 1.96);
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a) => (a.length < 2 ? 0 : Math.sqrt(a.reduce((s, x) => s + (x - mean(a)) ** 2, 0) / (a.length - 1)));
const ci = (a) => (a.length < 2 ? [NaN, NaN] : [mean(a) - tcrit(a.length) * sd(a) / Math.sqrt(a.length), mean(a) + tcrit(a.length) * sd(a) / Math.sqrt(a.length)]);
const tasks = [...new Set(runs.map((r) => r.task))], models = ["haiku", "sonnet", "opus"];
const cell = {};
const out = { cells: [], cascade: [], note: "IC 95% pela t de Student; n pequeno => IC largo. Valores medidos (subagentes reais), preços oficiais de 2026-12-03." };
for (const t of tasks) for (const m of models) {
  const v = runs.filter((r) => r.task === t && r.model === m); if (!v.length) continue;
  const c = { task: t, model: m, n: v.length };
  for (const [k, f] of Object.entries({ cost: (r) => r.costUsd, score: (r) => r.score, sec: (r) => r.durationMs / 1000, out: (r) => r.output, turns: (r) => r.turns }))
    { const a = v.map(f); c[k] = { mean: mean(a), sd: sd(a), ci: ci(a) }; }
  c.pass = v.filter((r) => r.score >= 100).length / v.length; // proporção com 100% nos testes ocultos
  c.visPass = v.filter((r) => r.visibleTestsPass).length / v.length;
  cell[`${t}|${m}`] = c; out.cells.push(c);
}
// Cascata haiku -> sonnet -> opus. Custo esperado = c_h + P(rejeita h)*(c_s + P(rejeita s)*c_o); a rejeição depende do verificador.
const strat = (t, accept) => {
  const h = cell[`${t}|haiku`], s = cell[`${t}|sonnet`], o = cell[`${t}|opus`];
  const rej = (m) => runs.filter((r) => r.task === t && r.model === m).filter((r) => !accept(r)).length / cell[`${t}|${m}`].n;
  const qual = (m) => cell[`${t}|${m}`].score.mean;
  const ph = rej("haiku"), ps = s ? rej("sonnet") : 1;
  const cost = h.cost.mean + ph * ((s?.cost.mean ?? 0) + ps * (o?.cost.mean ?? 0));
  // qualidade entregue: se aceito, nota do aceito (aprox. pela média do modelo); se escala, nota do modelo seguinte
  const q = (1 - ph) * qual("haiku") + ph * ((1 - ps) * (s ? qual("sonnet") : 0) + ps * (o ? qual("opus") : 0));
  return { cost, quality: q, pEscalaH: ph, pEscalaS: ps };
};
for (const t of tasks) {
  const o = cell[`${t}|opus`], s = cell[`${t}|sonnet`], h = cell[`${t}|haiku`];
  if (!o || !h) continue;
  const oracle = strat(t, (r) => r.score >= 100);   // verificador perfeito (testes ocultos)
  const visible = strat(t, (r) => r.visibleTestsPass); // verificador realista (testes visíveis do projeto)
  out.cascade.push({ task: t, nOpus: o.n, opus: o.cost.mean, sonnet: s?.cost.mean ?? null, haiku: h.cost.mean, quality: { opus: o.score.mean, sonnet: s?.score.mean ?? null, haiku: h.score.mean },
    cascadeOracle: oracle, cascadeVisible: visible, savingOracle: 1 - oracle.cost / o.cost.mean, savingVisible: 1 - visible.cost / o.cost.mean });
}
writeFileSync("bench/runs/stats.json", JSON.stringify(out, null, 2));
const f = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : "–");
let md = "| tarefa | modelo | n | custo US$ média ± dp [IC95%] | nota média ± dp | 100% (ocultos) | tempo s | turnos |\n|---|---|---|---|---|---|---|---|\n";
for (const c of out.cells) md += `| ${c.task} | ${c.model} | ${c.n} | ${f(c.cost.mean)} ± ${f(c.cost.sd)} [${f(c.cost.ci[0])}; ${f(c.cost.ci[1])}] | ${f(c.score.mean, 1)} ± ${f(c.score.sd, 1)} | ${(c.pass * 100).toFixed(0)}% | ${f(c.sec.mean, 0)} | ${f(c.turns.mean, 1)} |\n`;
md += "\n| tarefa | Opus US$ | Sonnet US$ | Haiku US$ | cascata (verificador oculto) US$ | economia | cascata (verificador visível) US$ | economia | nota entregue (visível) |\n|---|---|---|---|---|---|---|---|---|\n";
for (const c of out.cascade) md += `| ${c.task} | ${f(c.opus)} | ${f(c.sonnet)} | ${f(c.haiku)} | ${f(c.cascadeOracle.cost, 4)} | ${(c.savingOracle * 100).toFixed(0)}% | ${f(c.cascadeVisible.cost, 4)} | ${(c.savingVisible * 100).toFixed(0)}% | ${f(c.cascadeVisible.quality, 1)} |\n`;
writeFileSync("bench/runs/stats.md", md);
console.log(md);
