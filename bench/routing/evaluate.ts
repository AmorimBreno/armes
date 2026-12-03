// Avaliação do roteador do Commander. Uso: npx tsx bench/routing/evaluate.ts
// Entradas: tasks/*, data/runs.jsonl, data/judge-<modelo>.json, data/classifier-llm.json, data/pricing.json
// Saídas: data/results.json e charts/*.svg
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Router, SimilarityClassifier, DEFAULT_ROUTER, rulesClassify, TIERS, tierRank, upTier, type Tier, type RouterOptions } from "../../src/commander/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const J = (p: string) => JSON.parse(readFileSync(join(here, p), "utf8"));
const pricing = J("data/pricing.json");
type Meta = { id: string; class: string; kind: "exec" | "answer" | "judged"; lang: string; intended: string };
type Run = { model: string; id: string; passed: boolean | null; costUsd: number; costNetUsd: number; tokens: any; durationMs: number; phase: string };

// ---------------------------------------------------------------- dados
const ids = readdirSync(join(here, "tasks")).sort();
const metas = new Map<string, Meta>(ids.map((id) => [id, J(`tasks/${id}/meta.json`)]));
const text = new Map(ids.map((id) => [id, readFileSync(join(here, "tasks", id, "task.md"), "utf8").trim()]));
const runsRaw: Run[] = readFileSync(join(here, "data/runs.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const JUDGE_MIN = 0.75; // fração mínima de critérios atendidos para "passou" nas tarefas julgadas
for (const m of ["haiku", "sonnet", "opus"]) {
  const f = `data/judge-${m}.json`;
  if (!existsSync(join(here, f))) continue;
  const j = J(f);
  for (const r of runsRaw) if (r.model === m && j[r.id]) {
    const c: boolean[] = j[r.id].criteria;
    r.passed = c.filter(Boolean).length / c.length >= JUDGE_MIN;
  }
}
const runs = runsRaw.filter((r) => r.passed !== null && !(metas.get(r.id)?.kind === "judged" && !existsSync(join(here, `data/judge-${r.model}.json`))));
const modelOf: Record<Tier, string> = pricing.tierToModel;
const tierOfModel = Object.fromEntries(Object.entries(modelOf).map(([t, m]) => [m as string, t as Tier]));
const cell = new Map<string, Run>(); // `${id}|${tier}` -> run (primeira)
for (const r of runs) { const k = `${r.id}|${tierOfModel[r.model]}`; if (!cell.has(k)) cell.set(k, r); }
const get = (id: string, t: Tier) => cell.get(`${id}|${t}`);

// ---------------------------------------------------------------- rótulos: menor nível que passou (cascata de rótulo)
interface Item { id: string; cls: string; kind: string; text: string; label: Tier | null; weak: boolean; monotone: boolean }
const items: Item[] = ids.map((id) => {
  const m = metas.get(id)!;
  let label: Tier | null = null;
  for (const t of TIERS) { if (get(id, t)?.passed) { label = t; break; } if (!get(id, t)) break; }
  // não monotonicidade: algum nível acima do rótulo foi medido e falhou
  const monotone = !label || TIERS.slice(tierRank(label) + 1).every((t) => !get(id, t) || get(id, t)!.passed);
  return { id, cls: m.class, kind: m.kind, text: text.get(id)!, label, weak: m.kind === "judged", monotone };
});
const labeled = items.filter((i) => i.label);
const unsolved = items.filter((i) => !i.label);

// ---------------------------------------------------------------- estatística
const wilson = (k: number, n: number, z = 1.96): [number, number] => {
  if (!n) return [0, 0];
  const p = k / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), a = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - a) / d, (c + a) / d];
};
const frac = (k: number, n: number) => ({ k, n, p: n ? k / n : 0, ci95: wilson(k, n) });
function bootstrap(xs: number[], f: (s: number[]) => number, B = 2000, seed = 7): [number, number] {
  let s = seed; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const out: number[] = [];
  for (let b = 0; b < B; b++) out.push(f(xs.map(() => xs[Math.floor(rnd() * xs.length)])));
  out.sort((a, b) => a - b);
  return [out[Math.floor(0.025 * B)], out[Math.floor(0.975 * B)]];
}

// ---------------------------------------------------------------- classificador LLM (saídas gravadas do Haiku)
const llmFile = join(here, "data/classifier-llm.json");
const llmOut: Record<string, { tier: Tier; confidence: number; input: number; output: number; costUsd?: number }> = existsSync(llmFile) ? JSON.parse(readFileSync(llmFile, "utf8")) : {};
const complete = (id: string) => async () => ({ text: JSON.stringify({ tier: llmOut[id].tier, confidence: llmOut[id].confidence }), input: llmOut[id].input, output: llmOut[id].output });

// ---------------------------------------------------------------- avaliação por camada (leave-one-out na similaridade)
type Pred = { id: string; pred: Tier; layer: string; routerTokens: { input: number; output: number } };
async function runConfig(opts: RouterOptions, useLlm: boolean): Promise<Pred[]> {
  const examples = labeled.map((i) => ({ id: i.id, text: i.text, tier: i.label! }));
  const sim = new SimilarityClassifier(examples, 5);
  const out: Pred[] = [];
  for (const i of items) {
    const router = new Router(opts, sim, useLlm && llmOut[i.id] ? complete(i.id) : undefined);
    const p = await router.route(i.text, i.id);
    out.push({ id: i.id, pred: p.tier, layer: p.layer, routerTokens: p.routerTokens });
  }
  return out;
}
const only = (l: Partial<RouterOptions["layers"]>, bump = true): RouterOptions => ({ ...DEFAULT_ROUTER, bumpWhenUnsure: bump, layers: { rules: false, similarity: false, llm: false, ...l } });

function score(preds: Pred[], subset: Item[] = labeled) {
  const byId = new Map(preds.map((p) => [p.id, p]));
  const conf: Record<string, Record<string, number>> = {};
  let ok = 0, under = 0, over = 0;
  for (const i of subset) {
    const p = byId.get(i.id)!;
    conf[i.label!] ??= {}; conf[i.label!][p.pred] = (conf[i.label!][p.pred] ?? 0) + 1;
    if (p.pred === i.label) ok++; else if (tierRank(p.pred) < tierRank(i.label!)) under++; else over++;
  }
  const n = subset.length;
  const perTier = Object.fromEntries(TIERS.map((t) => {
    const s = subset.filter((i) => i.label === t);
    return [t, frac(s.filter((i) => byId.get(i.id)!.pred === t).length, s.length)];
  }));
  const layers: Record<string, number> = {};
  for (const i of subset) layers[byId.get(i.id)!.layer] = (layers[byId.get(i.id)!.layer] ?? 0) + 1;
  return { accuracy: frac(ok, n), underestimation: frac(under, n), overestimation: frac(over, n), perTier, confusion: conf, layers };
}

// ---------------------------------------------------------------- simulação do pipeline
// Custo/qualidade por política. Célula (tarefa, nível) medida quando existe; senão estimada:
//   passa = (nível >= rótulo) [hipótese de monotonicidade]; custo = mediana das células medidas do mesmo modelo e tipo.
const med = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0);
const medianCost = (t: Tier, kind: string, net: boolean) => med(runs.filter((r) => tierOfModel[r.model] === t && metas.get(r.id)!.kind === kind).map((r) => (net ? r.costNetUsd : r.costUsd)));
function outcome(id: string, t: Tier, label: Tier | null) {
  const c = get(id, t);
  if (c) return { passed: !!c.passed, cost: c.costUsd, net: c.costNetUsd, measured: true };
  const kind = metas.get(id)!.kind;
  return { passed: label ? tierRank(t) >= tierRank(label) : false, cost: medianCost(t, kind, false), net: medianCost(t, kind, true), measured: false };
}
function simulate(policy: (i: Item) => { start: Tier; cascade: boolean }, subset: Item[], routerCost: (i: Item) => number = () => 0) {
  let passed = 0, cost = 0, net = 0, cells = 0, measuredCells = 0, attempts = 0;
  const per: number[] = [], perPass: number[] = [];
  for (const i of subset) {
    const { start, cascade } = policy(i);
    let t: Tier | null = start, c = 0, n = 0, ok = false;
    while (t) {
      const o = outcome(i.id, t, i.label);
      c += o.cost; n += o.net; cells++; if (o.measured) measuredCells++; attempts++;
      if (o.passed) { ok = true; break; }
      if (!cascade) break;
      t = upTier(t);
    }
    const rc = routerCost(i);
    passed += ok ? 1 : 0; cost += c + rc; net += n + rc; per.push(c + rc); perPass.push(ok ? 1 : 0);
  }
  return { n: subset.length, quality: frac(passed, subset.length), totalCostUsd: cost, totalNetCostUsd: net, costPerTaskUsd: cost / subset.length, costPerSolvedUsd: passed ? cost / passed : null, attemptsPerTask: attempts / subset.length, measuredCellFraction: measuredCells / cells, costCI95: bootstrap(per, (s) => s.reduce((a, b) => a + b, 0) / s.length) };
}

// ---------------------------------------------------------------- execução
const results: any = { generatedAt: new Date().toISOString(), counts: { tasks: items.length, labeled: labeled.length, unsolved: unsolved.map((i) => i.id), weakLabels: labeled.filter((i) => i.weak).length, nonMonotone: items.filter((i) => !i.monotone).map((i) => i.id) } };
results.labelDistribution = Object.fromEntries(TIERS.map((t) => [t, labeled.filter((i) => i.label === t).length]));
results.labelByClass = Object.fromEntries([...new Set(items.map((i) => i.cls))].map((c) => [c, Object.fromEntries(TIERS.map((t) => [t, labeled.filter((i) => i.cls === c && i.label === t).length]))]));
results.measuredRuns = { total: runs.length, byModel: Object.fromEntries(["haiku", "sonnet", "opus"].map((m) => { const r = runs.filter((x) => x.model === m); return [m, { n: r.length, passRate: frac(r.filter((x) => x.passed).length, r.length), meanCostUsd: r.reduce((a, b) => a + b.costUsd, 0) / (r.length || 1), meanNetCostUsd: r.reduce((a, b) => a + b.costNetUsd, 0) / (r.length || 1), meanDurationS: r.reduce((a, b) => a + b.durationMs, 0) / (r.length || 1) / 1000 }]; })) };

const hasLlm = Object.keys(llmOut).length > 0;
const configs: Record<string, { opts: RouterOptions; llm: boolean }> = {
  "regras": { opts: only({ rules: true }), llm: false },
  "similaridade": { opts: only({ similarity: true }), llm: false },
  "llm": { opts: only({ llm: true }), llm: true },
  "regras+similaridade": { opts: { ...DEFAULT_ROUTER, layers: { rules: true, similarity: true, llm: false } }, llm: false },
  "completo (regras+sim+llm)": { opts: DEFAULT_ROUTER, llm: true },
  "completo sem viés conservador": { opts: { ...DEFAULT_ROUTER, bumpWhenUnsure: false }, llm: true },
};
const predsBy: Record<string, Pred[]> = {};
results.classifiers = {};
for (const [name, c] of Object.entries(configs)) {
  if (c.llm && !hasLlm) continue;
  const p = await runConfig(c.opts, c.llm); predsBy[name] = p;
  results.classifiers[name] = { ...score(p), strongLabelsOnly: score(p, labeled.filter((i) => !i.weak)) };
}
// linhas de base
const baseline = (t: Tier) => score(labeled.map((i) => ({ id: i.id, pred: t, layer: "const", routerTokens: { input: 0, output: 0 } })));
results.baselines = { "sempre-light": baseline("light"), "sempre-medium": baseline("medium"), "sempre-heavy": baseline("heavy") };
// cobertura e precisão das regras quando decidem
const rulesDecided = labeled.map((i) => ({ i, r: rulesClassify(i.text) })).filter((x) => x.r);
results.rulesCoverage = { decided: rulesDecided.length, of: labeled.length, precisionWhenDecided: frac(rulesDecided.filter((x) => x.r!.tier === x.i.label).length, rulesDecided.length) };

// custo do roteador (LLM): tokens medidos do classificador Haiku → custo na tabela oficial (API direta, sem prefixo do subagente)
const hp = pricing.models.haiku;
const llmCall = (id: string) => (llmOut[id] ? (llmOut[id].input * hp.input + llmOut[id].output * hp.output) / 1e6 : 0);
results.routerCost = hasLlm ? {
  perClassificationUsd: { mean: Object.keys(llmOut).reduce((a, id) => a + llmCall(id), 0) / Object.keys(llmOut).length, source: "tokens de entrada e saída da chamada do classificador, tabela Haiku 5.5 (API direta)" },
  measuredInSubagentUsd: { mean: Object.values(llmOut).reduce((a, b) => a + (b.costUsd ?? 0), 0) / Object.keys(llmOut).length, source: "custo medido nas transcrições do subagente, inclui o prefixo fixo do harness" },
} : null;

// pipeline: só tarefas executáveis ou com verificador (kind !== judged) e com rótulo, para custo/qualidade medidos
const pipe = labeled;
const full = predsBy["completo (regras+sim+llm)"] ?? predsBy["regras+similaridade"];
const predOf = new Map(full.map((p) => [p.id, p]));
const rcost = (i: Item) => (predOf.get(i.id)!.layer === "llm" ? llmCall(i.id) : 0);
results.pipeline = {
  note: "Células (tarefa, nível) sem execução medida são estimadas (ver measuredCellFraction); tarefas sem solução em nenhum nível não entram.",
  subset: pipe.length,
  "sempre-light": simulate(() => ({ start: "light", cascade: false }), pipe),
  "sempre-medium": simulate(() => ({ start: "medium", cascade: false }), pipe),
  "sempre-heavy": simulate(() => ({ start: "heavy", cascade: false }), pipe),
  "light + cascata": simulate(() => ({ start: "light", cascade: true }), pipe),
  "roteado": simulate((i) => ({ start: predOf.get(i.id)!.pred, cascade: false }), pipe, rcost),
  "roteado + cascata": simulate((i) => ({ start: predOf.get(i.id)!.pred, cascade: true }), pipe, rcost),
  "oráculo": simulate((i) => ({ start: i.label!, cascade: false }), pipe),
};
// quanto a cascata corrige: das tarefas roteadas que falharam na 1ª tentativa, quantas passaram depois
{
  let failedFirst = 0, rescued = 0, over = 0, under = 0;
  for (const i of pipe) {
    const s = predOf.get(i.id)!.pred;
    const o = outcome(i.id, s, i.label);
    if (tierRank(s) < tierRank(i.label!)) under++; else if (tierRank(s) > tierRank(i.label!)) over++;
    if (!o.passed) { failedFirst++; let t = upTier(s), ok = false; while (t && !ok) { ok = outcome(i.id, t, i.label).passed; t = upTier(t); } if (ok) rescued++; }
  }
  results.cascadeRescue = { failedFirstAttempt: failedFirst, rescuedByCascade: rescued, underestimated: under, overestimated: over };
}
// por classe: acurácia do roteador completo
results.byClass = Object.fromEntries([...new Set(labeled.map((i) => i.cls))].map((c) => { const s = labeled.filter((i) => i.cls === c); return [c, frac(s.filter((i) => predOf.get(i.id)!.pred === i.label).length, s.length)]; }));
results.items = items.map((i) => ({ id: i.id, cls: i.cls, kind: i.kind, label: i.label, weak: i.weak, monotone: i.monotone, pred: predOf.get(i.id)?.pred, layer: predOf.get(i.id)?.layer, haiku: get(i.id, "light")?.passed ?? null, sonnet: get(i.id, "medium")?.passed ?? null, opus: get(i.id, "heavy")?.passed ?? null }));

writeFileSync(join(here, "data/results.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify({ counts: results.counts, labelDistribution: results.labelDistribution, runs: results.measuredRuns, classifiers: Object.fromEntries(Object.entries(results.classifiers).map(([k, v]: any) => [k, { acc: v.accuracy.p.toFixed(2), ci: v.accuracy.ci95.map((x: number) => +x.toFixed(2)), under: v.underestimation.p.toFixed(2), over: v.overestimation.p.toFixed(2) }])), pipeline: Object.fromEntries(Object.entries(results.pipeline).filter(([k]) => k !== "note" && k !== "subset").map(([k, v]: any) => [k, { q: v.quality.p.toFixed(2), cost: v.totalCostUsd.toFixed(2), att: v.attemptsPerTask.toFixed(2), meas: v.measuredCellFraction.toFixed(2) }])) }, null, 1));
