import { llmClassify, type Complete } from "./llm-classifier.js";
import { rulesClassify } from "./rules.js";
import type { SimilarityClassifier } from "./similarity.js";
import { tierRank, TIERS, upTier, type LayerResult, type Prediction, type Tier } from "./types.js";

/**
 * Política de nível inicial. Medido (bench/routing, bench/hard): o classificador não discrimina (AUC 0,50) e a
 * cascata barato-primeiro economiza 87-97% contra sempre-Opus. Portanto o padrão é começar no mais leve e escalar
 * quando o verificador falha (ver cascade.ts).
 * - light-first: começa em `light`; só sobe sem tentar se uma regra FORTE de heavy dispara (arquitetura, planejamento...).
 * - classify: política antiga (regras, similaridade, LLM, com viés para cima).
 * - fixed: sempre `fixedTier`.
 */
export type RouterPolicy = "light-first" | "classify" | "fixed";

export interface RouterOptions {
  policy: RouterPolicy;
  /** Nível usado quando policy = "fixed". */
  fixedTier: Tier;
  /** Confiança mínima para a camada de regras decidir sozinha. */
  rulesThreshold: number;
  /** Idem para a similaridade. */
  similarityThreshold: number;
  /** Idem para o LLM; abaixo disso sobe um nível (viés conservador). */
  llmThreshold: number;
  /** Nível quando tudo se abstém. */
  fallback: Tier;
  /** Camadas ativas (permite medir cada uma isolada: ablação). */
  layers: { rules: boolean; similarity: boolean; llm: boolean };
  /** Sobe um nível quando a decisão é pouco confiante (assimetria de erro). */
  bumpWhenUnsure: boolean;
}

export const DEFAULT_ROUTER: RouterOptions = {
  policy: "light-first",
  fixedTier: "medium",
  rulesThreshold: 0.6,
  similarityThreshold: 0.55,
  llmThreshold: 0.6,
  fallback: "medium",
  layers: { rules: true, similarity: true, llm: true },
  bumpWhenUnsure: true,
};

/** Política antiga (classificar e escolher), mantida para comparação nos benchmarks. */
export const CLASSIFY_ROUTER: RouterOptions = { ...DEFAULT_ROUTER, policy: "classify" };

export class Router {
  constructor(
    private opts: RouterOptions = DEFAULT_ROUTER,
    private sim?: SimilarityClassifier,
    private complete?: Complete,
  ) {}

  /** `excludeId` serve à validação leave-one-out da similaridade. */
  async route(task: string, excludeId?: string): Promise<Prediction> {
    const o = this.opts;
    const trace: Prediction["trace"] = [];
    const routerTokens = { input: 0, output: 0 };
    if (o.policy === "fixed") return { tier: o.fixedTier, confidence: 1, layer: "default", trace, routerTokens };
    if (o.policy === "light-first") {
      const r = o.layers.rules ? rulesClassify(task) : null;
      const strongHeavy = !!r && r.tier === "heavy" && r.confidence >= o.rulesThreshold;
      trace.push({ layer: "rules", tier: r?.tier, confidence: r?.confidence ?? 0, abstained: !strongHeavy, note: r?.note });
      if (strongHeavy) return { tier: "heavy", confidence: r!.confidence, layer: "rules", trace, routerTokens };
      return { tier: "light", confidence: 0, layer: "default", trace, routerTokens };
    }
    const done = (layer: Prediction["layer"], r: LayerResult, thr: number): Prediction => {
      let tier = r.tier;
      if (o.bumpWhenUnsure && r.confidence < thr + 0.15) tier = upTier(tier) ?? tier;
      return { tier, confidence: r.confidence, layer, trace, routerTokens };
    };

    if (o.layers.rules) {
      const r = rulesClassify(task);
      trace.push({ layer: "rules", tier: r?.tier, confidence: r?.confidence ?? 0, abstained: !r || r.confidence < o.rulesThreshold, note: r?.note });
      if (r && r.confidence >= o.rulesThreshold) return done("rules", r, o.rulesThreshold);
    }
    if (o.layers.similarity && this.sim) {
      const r = this.sim.classify(task, excludeId);
      trace.push({ layer: "similarity", tier: r?.tier, confidence: r?.confidence ?? 0, abstained: !r || r.confidence < o.similarityThreshold, note: r?.note });
      if (r && r.confidence >= o.similarityThreshold) return done("similarity", r, o.similarityThreshold);
    }
    if (o.layers.llm && this.complete) {
      // `routerTokens` é acumulado dentro de llmClassify, inclusive quando as duas tentativas falham
      const r = await llmClassify(task, this.complete, routerTokens);
      trace.push({ layer: "llm", tier: r?.tier, confidence: r?.confidence ?? 0, abstained: !r, note: r?.note });
      if (r) return done("llm", r, o.llmThreshold);
    }
    trace.push({ layer: "default", tier: o.fallback, confidence: 0, abstained: false });
    return { tier: o.fallback, confidence: 0, layer: "default", trace, routerTokens };
  }
}

export { tierRank, TIERS };
