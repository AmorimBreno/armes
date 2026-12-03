/**
 * Teste de fumaça de um perfil de provedor com gasto real (pequeno e com teto).
 * Faz N chamadas iguais (system fixo de ~900 tokens, acima do mínimo de cache de 512 dos modelos 5.5)
 * e mostra tokens, cache e custo de cada uma. Na 2ª chamada espera-se leitura de cache.
 *
 *   npx tsx src/providers/smoke.ts --provider anthropic --tier light --calls 2 --budget-usd 0.05
 *   npx tsx src/providers/smoke.ts --provider claude-cli --tier light --calls 2 --budget-usd 0.02
 *
 * A chave vem do ambiente (ANTHROPIC_API_KEY, OPENROUTER_API_KEY...). Nada é gravado.
 */
import { loadConfig } from "../core/config.js";
import type { Tier } from "../core/types.js";
import { buildChain } from "./index.js";
import { basePriceTable, mergePriceTable } from "./pricing.js";

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const cfg = loadConfig();
cfg.provider = arg("provider", cfg.provider);
cfg.fallback = [];
cfg.retry = { attempts: 2, baseMs: 1000, maxMs: 5000 };
const tier = arg("tier", "light") as Tier;
const calls = Number(arg("calls", "2"));
const budget = Number(arg("budget-usd", "0.05"));
const chain = buildChain(cfg, { prices: mergePriceTable(basePriceTable(), cfg.pricing) });

const rule = "Regra do Armes: responda de forma curta, objetiva e em português do Brasil, sem inventar dados. ";
const system = `Você é um verificador de fumaça do Armes.\n${rule.repeat(40)}`;
let total = 0;
for (let i = 1; i <= calls; i++) {
  if (total >= budget) {
    console.log(`Parado: gasto ${total.toFixed(6)} >= teto ${budget}`);
    break;
  }
  const t0 = Date.now();
  const r = await chain.generate({ tier, system, prompt: "Responda apenas: ok" });
  total += r.usage.costUsd;
  console.log(
    JSON.stringify({ chamada: i, perfil: r.provider, modelo: r.model, ms: Date.now() - t0, texto: r.text.slice(0, 40), uso: r.usage, tentativas: r.attempts.length }),
  );
}
console.log(`Total: US$ ${total.toFixed(6)} (perfil ${cfg.provider}, nível ${tier})`);
