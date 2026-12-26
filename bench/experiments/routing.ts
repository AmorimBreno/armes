// Roteamento (e): acurácia do classificador por regras em dev/test. A avaliação do classificador LLM (Haiku) é lida de bench/runs/routing-llm.json se existir.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { classifyByRules } from "../commander/router-agente.js";

const data = JSON.parse(readFileSync("bench/routing/prompts.json", "utf8"));
const rank = { light: 0, medium: 1, heavy: 2 } as const;
function evalSet(items: { prompt: string; gold: keyof typeof rank }[], pred: (p: string) => keyof typeof rank) {
  const conf: Record<string, Record<string, number>> = {};
  let ok = 0, under = 0, over = 0;
  const errors: string[] = [];
  for (const it of items) {
    const p = pred(it.prompt);
    (conf[it.gold] ??= {})[p] = (conf[it.gold][p] ?? 0) + 1;
    if (p === it.gold) ok++; else { rank[p] < rank[it.gold] ? under++ : over++; errors.push(`${it.gold}→${p}: ${it.prompt.slice(0, 70)}`); }
  }
  return { n: items.length, accuracy: +(ok / items.length).toFixed(3), underRouted: under, overRouted: over, confusion: conf, errors };
}
const R = (p: string) => classifyByRules(p).tier;
const out: any = { rules: { dev: evalSet(data.dev, R), test: evalSet(data.test, R), heldout: evalSet(data.heldout, R) } };
const baselines = { alwaysMedium: (_: string) => "medium" as const };
out.alwaysMedium = { dev: evalSet(data.dev, baselines.alwaysMedium), test: evalSet(data.test, baselines.alwaysMedium), heldout: evalSet(data.heldout, baselines.alwaysMedium) };
if (existsSync("bench/runs/routing-llm-labels.json")) {
  const labels: Record<string, keyof typeof rank> = JSON.parse(readFileSync("bench/runs/routing-llm-labels.json", "utf8"));
  const f = (p: string) => labels[p] ?? "medium";
  out.llmHaiku = { dev: evalSet(data.dev, f), test: evalSet(data.test, f), heldout: evalSet(data.heldout, f), measured: "real (subagente Haiku)" };
}
writeFileSync("bench/runs/routing.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({ rulesDev: out.rules.dev.accuracy, rulesTest: out.rules.test.accuracy, rulesHeldout: out.rules.heldout.accuracy, rulesHeldoutUnder: out.rules.heldout.underRouted, mediumDev: out.alwaysMedium.dev.accuracy, mediumTest: out.alwaysMedium.test.accuracy, llm: out.llmHaiku && [out.llmHaiku.dev.accuracy, out.llmHaiku.test.accuracy, out.llmHaiku.heldout.accuracy] }));
console.log("HELDOUT erros:", out.rules.heldout.errors.join("\n"));
console.log("DEV erros:", out.rules.dev.errors.join("\n"));
