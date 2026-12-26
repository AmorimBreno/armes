import type { Tier } from "../../src/core/types.js";
export type { Tier };

export const TIERS: Tier[] = ["light", "medium", "heavy"];
export const tierRank = (t: Tier) => TIERS.indexOf(t);
export const upTier = (t: Tier): Tier | null => TIERS[tierRank(t) + 1] ?? null;

/** Camada que produziu a decisão final. */
export type Layer = "rules" | "similarity" | "llm" | "default";

export interface Prediction {
  tier: Tier;
  /** 0 a 1: confiança declarada pela camada que decidiu. */
  confidence: number;
  layer: Layer;
  /** Camadas consultadas, em ordem, com o que cada uma disse (para auditoria e custo). */
  trace: { layer: Layer; tier?: Tier; confidence: number; abstained: boolean; note?: string }[];
  /** Custo marginal do roteamento em tokens (só a camada LLM gasta). */
  routerTokens: { input: number; output: number };
}

/** Uma camada devolve null quando se abstém. */
export interface LayerResult {
  tier: Tier;
  confidence: number;
  note?: string;
  tokens?: { input: number; output: number };
}
