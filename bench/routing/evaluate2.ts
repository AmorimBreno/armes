// Avaliação do roteador do Commander — rodada 2 (conjunto difícil hh-*, réplicas, classificador v2, ponto de equilíbrio).
// Uso: npx tsx bench/routing/evaluate2.ts   (grava data/results-r2.json)
// Entradas: tasks/*, data/runs.jsonl (com rep), data/classifier-llm.json (v1), data/classifier-llm-v2.json, data/pricing.json
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Router, SimilarityClassifier, CLASSIFY_ROUTER, DEFAULT_ROUTER, rulesClassify, TIERS, tierRank, decideFromProbs, type Tier, type RouterOptions } from "../../src/commander/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const J = (p: string) => JSON.parse(readFileSync(join(here, p), "utf8"));
const pricing = J("data/pricing.json");
const modelOf: Record<Tier, string> = pricing.tierToModel;
const tierOfModel: Record<string, Tier> = Object.fromEntries(Object.entries(modelOf).map(([t, m]) => [m as string, t as Tier]));

type Run = { model: string; rep?: number; id: string; passed: boolean | null; costUsd: number; costNetUsd: number; phase: string };
const ids = readdirSync(join(here, "tasks")).sort();
const set = (id: string) => (id.startsWith("hh-") ? "hh" : "r1");
const text = new Map(ids.map((id) => [id, readFileSync(join(here, "tasks", id, "task.md"), "utf8").trim()]));
const kindOf = new Map(ids.map((id) => [id, J(`tasks/${id}/meta.json`).kind as string]));
const clsOf = new Map(ids.map((id) => [id, J(`tasks/${id}/meta.json`).class as string]));

// ---------- execuções (descarta duplicatas do mesmo (modelo, rep, tarefa): vale a primeira) e juiz das tarefas "judged"
const raw: Run[] = readFileSync(join(here, "data/runs.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
for (const m of ["haiku", "sonnet", "opus"]) {
  const f = `data/judge-${m}.json`;
  if (!existsSync(join(here, f))) continue;
  const j = J(f);
  for (const r of raw) if (r.model === m && j[r.id]) { const c: boolean[] = j[r.id].criteria; r.passed = c.filter(Boolean).length / c.length >= 0.75; }
}
const seen = new Set<string>();
const runs: Run[] = [];
for (const r of raw) {
  if (r.passed === null) continue;
  if (kindOf.get(r.id) === "judged" && !existsSync(join(here, `data/judge-${r.model}.json`))) continue;
  const k = `${r.model}|${r.rep ?? 1}|${r.id}`;
  if (seen.has(k)) continue; seen.add(k); runs.push({ ...r, rep: r.rep ?? 1 });
}
const cells = new Map<string, Run[]>(); // id|tier -> execuções (réplicas)
for (const r of runs) { const k = `${r.id}|${tierOfModel[r.model]}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(r); }
const cellRuns = (id: string, t: Tier) => cells.get(`${id}|${t}`) ?? [];
const passRate = (id: string, t: Tier) => { const c = cellRuns(id, t); return c.length ? c.filter((r) => r.passed).length / c.length : null; };

// ---------- rótulo: menor nível cuja taxa de aprovação ≥ 50% (com 3 réplicas = 2 de 3; com 1 = passou). Nível sem medida encerra.
const label = new Map<string, Tier | null>();
for (const id of ids) {
  let l: Tier | null = null;
  for (const t of TIERS) { const p = passRate(id, t); if (p === null) break; if (p >= 0.5) { l = t; break; } }
  label.set(id, l);
}
const unsolved = ids.filter((i) => !label.get(i));
const lab = (s?: string) => ids.filter((i) => label.get(i) && (!s || set(i) === s));
const dist = (s?: string) => Object.fromEntries(TIERS.map((t) => [t, lab(s).filter((i) => label.get(i) === t).length]));

// ---------- estatística
const wilson = (k: number, n: number, z = 1.96): [number, number] => { if (!n) return [0, 0]; const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), a = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - a) / d, (c + a) / d]; };
const frac = (k: number, n: number) => ({ k, n, p: n ? k / n : 0, ci95: wilson(k, n) });
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const sd = (xs: number[]) => { if (xs.length < 2) return 0; const m = mean(xs); return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)); };
const med = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0);

// ---------- classificadores
const v1: Record<string, { tier: Tier; confidence: number; input: number; output: number }> = existsSync(join(here, "data/classifier-llm.json")) ? J("data/classifier-llm.json") : {};
const v2: Record<string, { p_light: number; p_medium: number; p_heavy: number; input: number; output: number }> = existsSync(join(here, "data/classifier-llm-v2.json")) ? J("data/classifier-llm-v2.json") : {};
const probs = (id: string) => { const x = v2[id]; const s = x.p_light + x.p_medium + x.p_heavy; return { light: x.p_light / s, medium: x.p_medium / s, heavy: x.p_heavy / s }; };

function score(pred: Map<string, Tier>, subset: string[]) {
  const conf: Record<string, Record<string, number>> = {};
  let ok = 0, under = 0, over = 0;
  for (const id of subset) {
    const l = label.get(id)!, p = pred.get(id)!;
    (conf[l] ??= {})[p] = (conf[l][p] ?? 0) + 1;
    if (p === l) ok++; else if (tierRank(p) < tierRank(l)) under++; else over++;
  }
  return { accuracy: frac(ok, subset.length), underestimation: frac(under, subset.length), overestimation: frac(over, subset.length), confusion: conf };
}
const subsets: Record<string, string[]> = { r1: lab("r1"), hh: lab("hh"), todas: lab() };

// regras e similaridade (leave-one-out sobre o conjunto rotulado completo)
const examples = lab().map((id) => ({ id, text: text.get(id)!, tier: label.get(id)! }));
const sim = new SimilarityClassifier(examples, 5);
const only = (l: any): RouterOptions => ({ ...CLASSIFY_ROUTER, bumpWhenUnsure: true, layers: { rules: false, similarity: false, llm: false, ...l } });
async function routeAll(opts: RouterOptions, llm?: (id: string) => any) {
  const out = new Map<string, Tier>();
  for (const id of ids) { const r = new Router(opts, sim, llm?.(id)); out.set(id, (await r.route(text.get(id)!, id)).tier); }
  return out;
}
const predLF = await routeAll(DEFAULT_ROUTER); // política padrão light-first (T2)
const predRules = await routeAll(only({ rules: true }));
const predSim = await routeAll(only({ similarity: true }));
const predV1 = new Map<string, Tier>(ids.filter((i) => v1[i]).map((i) => [i, v1[i].tier]));
const predV2 = (c: number) => new Map<string, Tier>(ids.filter((i) => v2[i]).map((i) => [i, decideFromProbs(probs(i), c)]));
const sweep = [0, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];

const results: any = { generatedAt: new Date().toISOString(), labelRule: "menor nível com taxa de aprovação ≥ 50% nas réplicas (3 réplicas → 2 de 3)" };
results.counts = { tasks: ids.length, r1: ids.filter((i) => set(i) === "r1").length, hh: ids.filter((i) => set(i) === "hh").length, unsolved };
results.labelDistribution = { r1: dist("r1"), hh: dist("hh"), todas: dist() };
results.labelByClassHh = Object.fromEntries([...new Set(ids.filter((i) => set(i) === "hh").map((i) => clsOf.get(i)!))].map((c) => [c, Object.fromEntries(TIERS.map((t) => [t, lab("hh").filter((i) => clsOf.get(i) === c && label.get(i) === t).length]))]));
// execuções medidas por modelo (conjunto hh)
results.measuredRunsHh = Object.fromEntries(["haiku", "sonnet", "opus"].map((m) => { const r = runs.filter((x) => x.model === m && set(x.id) === "hh"); return [m, { n: r.length, passRate: frac(r.filter((x) => x.passed).length, r.length), meanCostUsd: mean(r.map((x) => x.costUsd)), meanNetCostUsd: mean(r.map((x) => x.costNetUsd)) }]; }));
// variância entre réplicas (tarefas hh com 3 réplicas no Haiku)
{
  const perRep = [1, 2, 3].map((rep) => { const r = runs.filter((x) => x.model === "haiku" && set(x.id) === "hh" && x.rep === rep); return { rep, n: r.length, pass: r.filter((x) => x.passed).length, meanCost: mean(r.map((x) => x.costUsd)) }; });
  const flaky = ids.filter((i) => set(i) === "hh").filter((i) => { const c = cellRuns(i, "light"); return c.length >= 2 && c.some((r) => r.passed) && c.some((r) => !r.passed); });
  results.haikuReplicates = { perRep, passRateSD: sd(perRep.map((p) => p.pass / p.n)), flakyTasks: flaky, stableFail: ids.filter((i) => set(i) === "hh" && cellRuns(i, "light").length >= 2 && cellRuns(i, "light").every((r) => !r.passed)) };
}

// classificadores antes/depois
const cfg: Record<string, Map<string, Tier>> = { regras: predRules, "similaridade (LOO)": predSim, "LLM v1 (desempate: nível mais alto)": predV1 };
results.classifiers = {};
for (const [name, p] of Object.entries(cfg)) results.classifiers[name] = Object.fromEntries(Object.entries(subsets).map(([s, sub]) => [s, sub.every((i) => p.has(i)) ? score(p, sub) : sub.filter((i) => p.has(i)).length ? { ...score(p, sub.filter((i) => p.has(i))), partial: true } : null]));
results.v2Sweep = Object.fromEntries(sweep.map((c) => [String(c), Object.fromEntries(Object.entries(subsets).map(([s, sub]) => [s, score(predV2(c), sub.filter((i) => v2[i]))]))]));
// calibração do v2: probabilidade média atribuída ao rótulo verdadeiro e Brier
results.v2Calibration = Object.fromEntries(Object.entries(subsets).map(([s, sub]) => { const q = sub.filter((i) => v2[i]); const brier = mean(q.map((i) => { const p = probs(i); return TIERS.reduce((a, t) => a + ((p as any)[t] - (label.get(i) === t ? 1 : 0)) ** 2, 0); })); return [s, { n: q.length, meanProbOfTrueLabel: mean(q.map((i) => (probs(i) as any)[label.get(i)!])), brier, meanPLight: mean(q.map((i) => probs(i).light)) }]; }));
// quão bem o p_light separa tarefas que o Haiku resolve das que não resolve (AUC por pares)
{
  const q = ids.filter((i) => v2[i] && label.get(i));
  const pos = q.filter((i) => label.get(i) === "light").map((i) => probs(i).light), neg = q.filter((i) => label.get(i) !== "light").map((i) => probs(i).light);
  let w = 0; for (const a of pos) for (const b of neg) w += a > b ? 1 : a === b ? 0.5 : 0;
  results.v2AucLightVsRest = { auc: pos.length && neg.length ? w / (pos.length * neg.length) : null, nLight: pos.length, nNotLight: neg.length };
}

// ---------- pipeline por réplica (média e DP entre réplicas)
// Custo e aprovação de uma célula (tarefa, nível, réplica): medidos quando existem; senão estimados.
//   passa: nível ≥ rótulo (monotonicidade); custo: custo do Haiku da mesma tarefa × razão mediana (nível/Haiku) das tarefas com ambos medidos.
const ratio = (t: Tier, key: "costUsd" | "costNetUsd") => { const rs: number[] = []; for (const id of ids) { const a = cellRuns(id, t), b = cellRuns(id, "light"); if (a.length && b.length && mean(b.map((x) => x[key])) > 0) rs.push(mean(a.map((x) => x[key])) / mean(b.map((x) => x[key]))); } return med(rs); };
const ratioC = { light: 1, medium: ratio("medium", "costUsd"), heavy: ratio("heavy", "costUsd") } as Record<Tier, number>;
const ratioN = { light: 1, medium: ratio("medium", "costNetUsd"), heavy: ratio("heavy", "costNetUsd") } as Record<Tier, number>;
results.costRatioToHaiku = { gross: ratioC, net: ratioN, note: "mediana, sobre tarefas com ambos medidos; usada só para estimar células não executadas" };
function cell(id: string, t: Tier, rep: number) {
  const c = cellRuns(id, t);
  if (c.length) { const r = c.find((x) => x.rep === rep) ?? c[(rep - 1) % c.length]; return { passed: !!r.passed, cost: r.costUsd, net: r.costNetUsd, measured: true }; }
  const l = label.get(id);
  const hk = cellRuns(id, "light");
  const base = hk.length ? mean(hk.map((x) => x.costUsd)) : med(runs.filter((x) => x.model === "haiku").map((x) => x.costUsd));
  const baseN = hk.length ? mean(hk.map((x) => x.costNetUsd)) : med(runs.filter((x) => x.model === "haiku").map((x) => x.costNetUsd));
  return { passed: l ? tierRank(t) >= tierRank(l) : false, cost: base * ratioC[t], net: baseN * ratioN[t], measured: false };
}
const hpr = pricing.models.haiku;
const routerCall = (id: string, ver: 1 | 2) => { const x = ver === 2 ? v2[id] : v1[id]; return x ? (x.input * hpr.input + x.output * hpr.output) / 1e6 : 0; };
type Policy = (id: string) => { start: Tier; cascade: boolean; rc?: number };
function simulate(policy: Policy, subset: string[], reps = [1, 2, 3]) {
  const per = reps.map((rep) => {
    let pass = 0, cost = 0, net = 0, cellsN = 0, meas = 0, att = 0;
    for (const id of subset) {
      const { start, cascade, rc = 0 } = policy(id);
      let t: Tier | null = start, ok = false, c = rc, n = rc;
      while (t) { const o = cell(id, t, rep); c += o.cost; n += o.net; cellsN++; if (o.measured) meas++; att++; if (o.passed) { ok = true; break; } if (!cascade) break; t = TIERS[tierRank(t) + 1] ?? null; }
      pass += ok ? 1 : 0; cost += c; net += n;
    }
    return { pass: pass / subset.length, cost: cost / subset.length, net: net / subset.length, meas: meas / cellsN, att: att / subset.length };
  });
  return { n: subset.length, quality: { mean: mean(per.map((x) => x.pass)), sd: sd(per.map((x) => x.pass)) }, costPerTaskUsd: { mean: mean(per.map((x) => x.cost)), sd: sd(per.map((x) => x.cost)) }, netCostPerTaskUsd: mean(per.map((x) => x.net)), attemptsPerTask: mean(per.map((x) => x.att)), measuredCellFraction: mean(per.map((x) => x.meas)) };
}
const pipelines = (sub: string[]) => {
  const lbl = (id: string) => label.get(id)!;
  const out: any = { subset: sub.length };
  out["sempre-light"] = simulate(() => ({ start: "light", cascade: false }), sub);
  out["sempre-medium"] = simulate(() => ({ start: "medium", cascade: false }), sub);
  out["sempre-heavy"] = simulate(() => ({ start: "heavy", cascade: false }), sub);
  out["light + cascata"] = simulate(() => ({ start: "light", cascade: true }), sub);
  out["medium + cascata"] = simulate(() => ({ start: "medium", cascade: true }), sub);
  out["light-first (padrão) + cascata"] = simulate((id) => ({ start: predLF.get(id)!, cascade: true }), sub);
  out["light-first (padrão) sem cascata"] = simulate((id) => ({ start: predLF.get(id)!, cascade: false }), sub);
  out["oráculo"] = simulate((id) => ({ start: lbl(id), cascade: false }), sub);
  const has1 = sub.filter((i) => v1[i]), has2 = sub.filter((i) => v2[i]);
  if (has1.length === sub.length) { out["roteado v1 (sem cascata)"] = simulate((id) => ({ start: v1[id].tier, cascade: false, rc: routerCall(id, 1) }), sub); out["roteado v1 + cascata"] = simulate((id) => ({ start: v1[id].tier, cascade: true, rc: routerCall(id, 1) }), sub); }
  if (has2.length === sub.length) for (const c of [0.5, 0.7, 0.9]) { out[`roteado v2 c=${c} (sem cascata)`] = simulate((id) => ({ start: decideFromProbs(probs(id), c), cascade: false, rc: routerCall(id, 2) }), sub); out[`roteado v2 c=${c} + cascata`] = simulate((id) => ({ start: decideFromProbs(probs(id), c), cascade: true, rc: routerCall(id, 2) }), sub); }
  return out;
};
const solved = (s?: string) => lab(s);
results.pipeline = { r1: pipelines(solved("r1")), hh: pipelines(solved("hh")), todas: pipelines(solved()) };

// ---------- ponto de equilíbrio da cascata
// Custo esperado da cascata Haiku→T = c_L + f·c_T; direto em T = c_T. A cascata paga enquanto f < f* = 1 − c_L/c_T
// (f = taxa de falha do nível barato; custo por tarefa, incluindo o prefixo fixo do subagente; também sem o prefixo).
const meanCost = (t: Tier, key: "costUsd" | "costNetUsd", s: string) => mean(runs.filter((r) => tierOfModel[r.model] === t && set(r.id) === s && ids.includes(r.id)).map((r) => r[key]));
function breakeven(s: string) {
  const out: any = {};
  for (const key of ["costUsd", "costNetUsd"] as const) {
    const cL = ratio("light", key) && meanCost("light", key, s);
    // custo dos níveis acima sobre o MESMO conjunto de tarefas: usa a razão mediana × custo do Haiku do conjunto (cobre tarefas não medidas)
    const cM = cL * (key === "costUsd" ? ratioC.medium : ratioN.medium), cH = cL * (key === "costUsd" ? ratioC.heavy : ratioN.heavy);
    out[key] = { cLight: cL, cMedium: cM, cHeavy: cH, fStarMedium: 1 - cL / cM, fStarHeavy: 1 - cL / cH, fStarTwoStepVsHeavy: null as number | null };
    // cascata de 3 níveis (L→M→H) vs direto H: custo = cL + f1·cM + f1·f2·cH; com f2 = taxa de falha do Sonnet entre o que o Haiku falhou
  }
  const sub = solved(s);
  const fL = sub.filter((i) => { const p = passRate(i, "light"); return p === null ? label.get(i) !== "light" : p < 0.5; }).length / sub.length;
  const fRun = (() => { const r = runs.filter((x) => x.model === "haiku" && set(x.id) === s); return r.length ? r.filter((x) => !x.passed).length / r.length : 0; })();
  out.observed = { haikuFailTaskRate: fL, haikuFailRunRate: fRun, n: sub.length };
  out.cascadePaysOff = { vsDirectSonnet: fL < out.costUsd.fStarMedium, vsDirectOpus: fL < out.costUsd.fStarHeavy };
  return out;
}
results.breakeven = { r1: breakeven("r1"), hh: breakeven("hh") };
// curva: custo esperado por tarefa em função de f (taxa de falha do barato), políticas: sempre-Sonnet, sempre-Opus, cascata L→M, cascata L→H
{
  const hhC = results.breakeven.hh.costUsd;
  results.breakevenCurve = Array.from({ length: 11 }, (_, k) => { const f = k / 10; return { f, "sempre-medium": hhC.cMedium, "sempre-heavy": hhC.cHeavy, "light + cascata (→medium)": hhC.cLight + f * hhC.cMedium, "light + cascata (→heavy)": hhC.cLight + f * hhC.cHeavy }; });
}

// ---------- tabela por tarefa
results.items = ids.map((i) => ({ id: i, set: set(i), cls: clsOf.get(i), label: label.get(i), haiku: passRate(i, "light"), sonnet: passRate(i, "medium"), opus: passRate(i, "heavy"), v1: v1[i]?.tier, v2: v2[i] ? probs(i) : undefined }));

writeFileSync(join(here, "data/results-r2.json"), JSON.stringify(results, null, 2));
const brief = (o: any) => o && o.accuracy ? `acc ${(o.accuracy.p * 100).toFixed(0)}% [${o.accuracy.ci95.map((x: number) => (x * 100).toFixed(0)).join("–")}] sub ${(o.underestimation.p * 100).toFixed(0)}% sup ${(o.overestimation.p * 100).toFixed(0)}% (n=${o.accuracy.n})` : "—";
console.log("rótulos", JSON.stringify(results.labelDistribution), "sem solução", unsolved.join(","));
for (const [n, v] of Object.entries<any>(results.classifiers)) console.log(n, "| r1:", brief(v.r1), "| hh:", brief(v.hh), "| todas:", brief(v.todas));
for (const c of sweep) console.log("v2 c=" + c, "| r1:", brief(results.v2Sweep[c].r1), "| hh:", brief(results.v2Sweep[c].hh), "| todas:", brief(results.v2Sweep[c].todas));
console.log("calibração v2", JSON.stringify(results.v2Calibration), "AUC", JSON.stringify(results.v2AucLightVsRest));
console.log("haiku réplicas", JSON.stringify(results.haikuReplicates));
for (const s of ["r1", "hh", "todas"]) { console.log("pipeline", s); for (const [k, v] of Object.entries<any>(results.pipeline[s])) if (k !== "subset") console.log(" ", k.padEnd(34), "q", (v.quality.mean * 100).toFixed(1) + "±" + (v.quality.sd * 100).toFixed(1), "US$/tarefa", v.costPerTaskUsd.mean.toFixed(3) + "±" + v.costPerTaskUsd.sd.toFixed(3), "tent", v.attemptsPerTask.toFixed(2), "medido", (v.measuredCellFraction * 100).toFixed(0) + "%"); }
console.log("equilíbrio", JSON.stringify(results.breakeven, null, 1));
