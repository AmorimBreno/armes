/**
 * Preços em US$ por milhão de tokens.
 * Fonte: https://platform.claude.com/docs/en/about-claude/pricing.md (consultada em 2026-12-03).
 * Cache: escrita 5 min = 1,25x entrada; leitura = 0,05x (Opus/Sonnet 5.5) ou 0,1x (Haiku 5.5).
 * Haiku 5.5 vale para prompts até 100k tokens.
 */
export interface Price { input: number; output: number; cacheWrite: number; cacheRead: number }
export const PRICES: Record<"opus" | "sonnet" | "haiku", Price> = {
  opus: { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  sonnet: { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  haiku: { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
};
export type PriceTier = keyof typeof PRICES;
export interface TokenUse { input: number; output: number; cacheRead: number; cacheWrite: number }
export const zeroUse = (): TokenUse => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
export const addUse = (a: TokenUse, b: TokenUse): TokenUse => ({ input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite });
export function costOf(u: TokenUse, tier: PriceTier): number {
  const p = PRICES[tier];
  return (u.input * p.input + u.output * p.output + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite) / 1e6;
}
