import { upTier, type Tier } from "./types.js";

export interface Attempt {
  tier: Tier;
  passed: boolean;
  costUsd: number;
}

/**
 * Cascata: tenta no nível escolhido; se o verificador reprova, sobe um nível e repete,
 * até passar ou esgotar os níveis (ou o orçamento). `attempt` executa o agente e o verificador.
 */
export async function cascade(
  start: Tier,
  attempt: (tier: Tier) => Promise<Attempt>,
  opts: { maxAttempts?: number; maxUsd?: number } = {},
): Promise<{ attempts: Attempt[]; passed: boolean; finalTier: Tier; costUsd: number }> {
  const attempts: Attempt[] = [];
  let tier: Tier | null = start;
  let spent = 0;
  while (tier && attempts.length < (opts.maxAttempts ?? 3) && spent < (opts.maxUsd ?? Infinity)) {
    const a = await attempt(tier);
    attempts.push(a);
    spent += a.costUsd;
    if (a.passed) return { attempts, passed: true, finalTier: tier, costUsd: spent };
    tier = upTier(tier);
  }
  return { attempts, passed: false, finalTier: attempts.at(-1)?.tier ?? start, costUsd: spent };
}
