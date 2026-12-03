// Ablação das camadas de economia/eficiência sobre roteiros determinísticos (SIMULADO: tokens estimados, sem modelo).
import { writeFileSync } from "node:fs";
import { assertNeedsExist, buildScenarios } from "../../src/agent/scenarios.js";
import { runScenario } from "../../src/agent/session.js";
import type { Layers } from "../../src/agent/types.js";

const root = process.cwd();
const scenarios = buildScenarios(root);
assertNeedsExist(root, scenarios);

const FULL: Layers = {
  cache: true, stablePrefix: true, truncate: { maxChars: 3000 }, prune: { keep: 4, mode: "batch", batchTokens: 8000 }, pin: true,
  compact: { trigger: 9000, keepRecent: 6, cooldown: 8 }, lazy: true, subagents: { tier: "haiku" },
};
const NAIVE: Layers = { cache: false, stablePrefix: false, pin: false, lazy: false };
const A: Layers = { ...NAIVE, cache: true, stablePrefix: true };

export interface Variant { id: string; label: string; layer: string; L: Layers }
export const variants: Variant[] = [
  { id: "V0", label: "Baseline ingênuo (sem cache, bloco dinâmico no início)", layer: "-", L: NAIVE },
  { id: "V1", label: "Cache ligado, mas bloco dinâmico no início (prefixo instável)", layer: "a (contra-exemplo)", L: { ...NAIVE, cache: true } },
  { id: "V2", label: "(a) Prefixo estável + cache", layer: "a", L: A },
  { id: "V3", label: "(a)+(b1) truncamento inteligente de saídas", layer: "b1", L: { ...A, truncate: { maxChars: 3000 }, pin: true } },
  { id: "V4", label: "(a)+(b2) poda por turno (keep=4), sem fixar spec", layer: "b2", L: { ...A, prune: { keep: 4, mode: "perTurn", batchTokens: 0 } } },
  { id: "V5", label: "(a)+(b2) poda em lote (>8k) + fixar spec", layer: "b2", L: { ...A, prune: { keep: 4, mode: "batch", batchTokens: 8000 }, pin: true } },
  { id: "V6", label: "(a)+(b2) poda em lote SEM fixar spec", layer: "b2 (risco)", L: { ...A, prune: { keep: 4, mode: "batch", batchTokens: 8000 }, pin: false } },
  { id: "V7", label: "(a)+(c) compactação (gatilho 9k, sem histerese)", layer: "c", L: { ...A, compact: { trigger: 9000, keepRecent: 6 }, pin: true } },
  { id: "V7b", label: "(a)+(c) compactação (gatilho 9k, intervalo mínimo de 8 turnos)", layer: "c", L: { ...A, compact: { trigger: 9000, keepRecent: 6, cooldown: 8 }, pin: true } },
  { id: "V8", label: "(a)+(d) ferramentas e skills sob demanda", layer: "d", L: { ...A, lazy: true } },
  { id: "V9", label: "(a)+(f) subagente de exploração (modelo leve)", layer: "f", L: { ...A, subagents: { tier: "haiku" } } },
  { id: "V10", label: "(a)+(f) subagente de exploração (mesmo modelo)", layer: "f", L: { ...A, subagents: { tier: "same" } } },
  { id: "V11", label: "TODAS (a,b,c,d,f)", layer: "todas", L: FULL },
  { id: "L-a", label: "Todas menos (a)", layer: "leave-one-out", L: { ...FULL, cache: false, stablePrefix: false } },
  { id: "L-b", label: "Todas menos (b) truncar+podar", layer: "leave-one-out", L: { ...FULL, truncate: undefined, prune: undefined } },
  { id: "L-c", label: "Todas menos (c) compactar", layer: "leave-one-out", L: { ...FULL, compact: undefined } },
  { id: "L-d", label: "Todas menos (d) sob demanda", layer: "leave-one-out", L: { ...FULL, lazy: false } },
  { id: "L-f", label: "Todas menos (f) subagente", layer: "leave-one-out", L: { ...FULL, subagents: undefined } },
];

const scale = Number(process.env.SCALE ?? 1);
const results: any[] = [];
for (const sc of scenarios.filter((s) => !s.stuck)) {
  for (const v of variants) {
    if (v.L.subagents && !sc.steps.some((s) => s.phase === "explore")) { /* sem exploração: camada não se aplica, roda igual */ }
    const m = runScenario(sc, v.L, { scale, verify: v.id === "V0" || v.id === "V11" });
    results.push({ scenario: sc.name, variant: v.id, label: v.label, layer: v.layer, scale, ...m });
    console.log(sc.name.padEnd(9), v.id.padEnd(5), `turnos=${m.turns} in=${m.use.input} cR=${m.use.cacheRead} cW=${m.use.cacheWrite} out=${m.use.output} pico=${m.peakRequestTokens} $son=${(m.costUsd.sonnet + m.sideCostUsd).toFixed(4)} falhas=${m.recallFailures} compact=${m.compactions} pod=${m.prunedResults} trunc=${m.truncatedResults} oh=${m.layerOverheadMs.toFixed(1)}ms ${m.verifyScore ?? ""}`);
  }
}
writeFileSync(`bench/runs/ablation-scale${scale}.json`, JSON.stringify(results, null, 2));
