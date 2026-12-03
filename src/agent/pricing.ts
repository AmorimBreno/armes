/**
 * Preços em US$ por milhão de tokens para as simulações de `src/agent/`.
 * Não há valor fixo aqui: tudo vem da tabela configurável `src/providers/pricing.yaml`
 * (data de referência em `PRICES_AS_OF`). Cache: escrita 5 min = 1,25x entrada; leitura = 0,05x
 * (Opus/Sonnet 5.5) ou 0,1x (Haiku 5.5). Haiku 5.5 com estes valores vale para prompts até 100k tokens.
 */
import { basePriceTable, lookupPrice } from "../providers/pricing.js";

export interface Price { input: number; output: number; cacheWrite: number; cacheRead: number }

const TABLE = basePriceTable();
function priceFor(key: string): Price {
  const hit = lookupPrice(TABLE, [key]);
  if (!hit) throw new Error(`Tabela de preços sem a entrada ${key}`);
  const p = hit.price;
  return { input: p.input, output: p.output, cacheWrite: p.cacheWrite ?? p.input, cacheRead: p.cacheRead ?? p.input };
}

export const PRICES_AS_OF = TABLE.asOf;
export const PRICES: Record<"opus" | "sonnet" | "haiku", Price> = {
  opus: priceFor("anthropic/claude-opus-5-5"),
  sonnet: priceFor("anthropic/claude-sonnet-5-5"),
  haiku: priceFor("anthropic/claude-haiku-5-5"),
};
export type PriceTier = keyof typeof PRICES;
export interface TokenUse { input: number; output: number; cacheRead: number; cacheWrite: number }
export const zeroUse = (): TokenUse => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
export const addUse = (a: TokenUse, b: TokenUse): TokenUse => ({ input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite });
export function costOf(u: TokenUse, tier: PriceTier): number {
  const p = PRICES[tier];
  return (u.input * p.input + u.output * p.output + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite) / 1e6;
}
