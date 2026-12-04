// T7: reproduz as estratégias do PR #6 usando a MESMA `runCascade` que o app usa (src/commander/cascade.ts),
// em vez da enumeração própria de analyze.mjs. Cada execução gravada vira uma tentativa reproduzida (replay).
// Esperado: mesmos números de analyze.mjs (a diferença só pode vir de arredondamento).
// uso: npx tsx bench/hard/analyze-cascade.ts
import { readFileSync } from "node:fs";
import { runCascade } from "../../src/commander/cascade.js";
import type { Tier } from "../../src/commander/types.js";

import { existsSync } from "node:fs";
// verificador v2 (T8): resultado do fuzzer gerado (fuzz-eval.mjs) por execução; custo único de geração por tarefa
const GEN = process.env.FUZZ_GEN ?? "sonnet";
const fz: any[] = existsSync(new URL(`./fuzz/results-${GEN}.json`, import.meta.url)) ? JSON.parse(readFileSync(new URL(`./fuzz/results-${GEN}.json`, import.meta.url), "utf8")) : [];
const fuzzPass = new Map(fz.filter((x) => x.id !== "REF").map((x) => [`${x.t}|${x.model}|${x.id.split("-").pop()}`, !!(x.pass || x.perfOnly)]));
const genCost = new Map<string, number>();
if (existsSync(new URL("./fuzz/ledger.jsonl", import.meta.url))) for (const l of readFileSync(new URL("./fuzz/ledger.jsonl", import.meta.url), "utf8").split("\n").filter(Boolean)) { const j = JSON.parse(l); if (j.ok && j.model === GEN && j.cost > 0) genCost.set(j.task, j.cost); } // última geração válida de cada tarefa
interface Rec { rep: number; task: string; model: string; cost: number; durationMs: number; visiblePass: boolean; hiddenPass: boolean }
const runs: Rec[] = readFileSync(new URL("./data/runs.jsonl", import.meta.url), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const TIER_OF: Record<string, Tier> = { haiku: "light", sonnet: "medium", opus: "heavy" };
const tasks = [...new Set(runs.map((r) => r.task))].sort();
const pool = (t: string, m: string) => runs.filter((r) => r.task === t && r.model === m);
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / (a.length || 1);

/** Esperança exata: enumera todas as combinações de uma execução por nível (peso igual) e roda a cascata em cada uma. */
async function evalStrategy(models: string[], gate: "visiblePass" | "hiddenPass" | "fuzz", t: string) {
  const pools = models.map((m) => pool(t, m));
  if (pools.some((p) => !p.length)) return null;
  const combos = pools.reduce<number[][]>((acc, p) => acc.flatMap((c) => p.map((_, i) => [...c, i])), [[]]);
  let ok = 0, cost = 0, time = 0, levels = 0, falsePos = 0;
  for (const idx of combos) {
    const rec = new Map<Tier, Rec>(models.map((m, k) => [TIER_OF[m], pools[k][idx[k]]]));
    let last!: Rec;
    const out = await runCascade<Rec>(
      t,
      models.map((m) => TIER_OF[m]),
      async (ctx) => { last = rec.get(ctx.tier)!; return { output: last, costUsd: last.cost }; },
      async (r) => ({ ok: gate === "fuzz" ? r.visiblePass && !!fuzzPass.get(`${r.task}|${r.model}|${r.rep}`) : r[gate] }),
      { maxAttempts: models.length },
    );
    ok += last.hiddenPass ? 1 : 0; // o último nível é aceito mesmo reprovado (é a última tentativa)
    cost += out.costUsd + (gate === "fuzz" ? (process.env.FUZZ_NOGEN ? 0 : genCost.get(t) ?? 0) : 0);
    time += out.attempts.reduce((s, a) => s + rec.get(a.tier)!.durationMs, 0);
    levels += out.attempts.length;
    if (out.passed && !last.hiddenPass) falsePos++;
  }
  const n = combos.length;
  return { success: ok / n, cost: cost / n, time: time / n / 1000, levels: levels / n, falsePos: falsePos / n };
}

const STRATS: [string, string[], "visiblePass" | "hiddenPass" | "fuzz"][] = [
  ["Haiku direto", ["haiku"], "visiblePass"],
  ["Sonnet direto", ["sonnet"], "visiblePass"],
  ["Opus direto", ["opus"], "visiblePass"],
  ["Cascata H→S→O", ["haiku", "sonnet", "opus"], "visiblePass"],
  ["Cascata H→O", ["haiku", "opus"], "visiblePass"],
  ["Cascata S→O", ["sonnet", "opus"], "visiblePass"],
  ["Cascata H→S→O, verificador forte*", ["haiku", "sonnet", "opus"], "hiddenPass"],
  ["Cascata H→O, verificador forte*", ["haiku", "opus"], "hiddenPass"],
  ["Cascata H→S→O, visível + fuzz gerado (T8)", ["haiku", "sonnet", "opus"], "fuzz"],
  ["Cascata H→O, visível + fuzz gerado (T8)", ["haiku", "opus"], "fuzz"],
  ["Cascata S→O, visível + fuzz gerado (T8)", ["sonnet", "opus"], "fuzz"],
];
console.log("| estratégia | sucesso | US$/tarefa | tempo (s) | níveis usados | falsos aceites |\n|---|---|---|---|---|---|");
for (const [name, models, gate] of STRATS) {
  const per = (await Promise.all(tasks.map((t) => evalStrategy(models, gate, t)))).filter((x): x is NonNullable<typeof x> => !!x);
  console.log(`| ${name} | ${(100 * mean(per.map((p) => p.success))).toFixed(0)}% | ${mean(per.map((p) => p.cost)).toFixed(3)} | ${mean(per.map((p) => p.time)).toFixed(0)} | ${mean(per.map((p) => p.levels)).toFixed(2)} | ${(100 * mean(per.map((p) => p.falsePos))).toFixed(0)}% |`);
}
