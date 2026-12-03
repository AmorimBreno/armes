import type { LayerResult, Tier } from "./types.js";

export const CLASSIFIER_SYSTEM = `Você classifica pedidos de programação/design pelo MENOR nível de modelo capaz de resolvê-los de forma correta.
Níveis:
- light: mecânico ou localizável (formatar, renomear, achar onde algo está, boilerplate, bug trivial de uma linha, explicação simples).
- medium: engenharia padrão (bug com causa conhecida ou razoável de achar, feature em poucos arquivos, testes, explicação ou revisão não trivial, ideias).
- heavy: raciocínio difícil (causa raiz sutil, concorrência, mudança coordenada em muitos arquivos, arquitetura, planejamento, trade-offs).
Na dúvida entre dois níveis, escolha o MENOR: o harness escala sozinho quando o verificador falha, então errar para baixo custa só uma tentativa extra.
Responda SOMENTE com JSON em uma linha: {"tier":"light|medium|heavy","confidence":0.0-1.0,"reason":"<=15 palavras"}`;

export type Complete = (system: string, user: string) => Promise<{ text: string; input: number; output: number }>;

/** Extrai o JSON da resposta, tolerando cercas de código e texto ao redor. */
export function parseClassification(text: string): { tier: Tier; confidence: number; reason?: string } | null {
  const m = text.match(/\{[^{}]*\}/s);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    if (!["light", "medium", "heavy"].includes(j.tier)) return null;
    const c = Number(j.confidence);
    return { tier: j.tier, confidence: Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : 0.5, reason: j.reason };
  } catch {
    return null;
  }
}

/** Camada 3: classificador LLM barato com saída estruturada. Uma tentativa de reparo se o JSON vier inválido. */
export async function llmClassify(task: string, complete: Complete, acc?: { input: number; output: number }): Promise<LayerResult | null> {
  let tokens = { input: 0, output: 0 };
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await complete(CLASSIFIER_SYSTEM, attempt ? `Responda apenas o JSON.\n\nPedido:\n${task}` : `Pedido:\n${task}`);
    tokens = { input: tokens.input + r.input, output: tokens.output + r.output };
    if (acc) { acc.input += r.input; acc.output += r.output; }
    const p = parseClassification(r.text);
    if (p) return { tier: p.tier, confidence: p.confidence, note: p.reason, tokens };
  }
  return null;
}

/**
 * v2 (calibrado): sem desempate para o nível mais alto. Pede probabilidades por nível; a decisão
 * (limiar) é feita fora do modelo, por política (ver `decideFromProbs`).
 */
export const CLASSIFIER_SYSTEM_V2 = `Você estima a dificuldade de pedidos de programação/design. Para cada pedido, dê a probabilidade de CADA nível de modelo ser o MENOR capaz de resolvê-lo corretamente (as três somam 1).
- light (modelo pequeno): mecânico ou localizável: formatar, renomear, achar onde algo está, boilerplate, bug de uma linha, explicação simples, pequena função isolada.
- medium (modelo intermediário): engenharia padrão que um modelo pequeno costuma errar: bug cuja causa exige rastrear 2 a 3 arquivos, feature em vários arquivos, algoritmo não trivial, testes que precisam matar mutantes, revisão detalhada.
- heavy (modelo grande): raciocínio difícil que modelos menores quase sempre erram: causa raiz sutil e enganosa, concorrência, mudança coordenada em muitos arquivos com contratos entre módulos, requisitos ambíguos, invariantes difíceis.
Seja calibrado: a maioria dos pedidos de rotina é light. Não infle a dificuldade por precaução; a escalada é feita depois, quando a solução falhar.
Responda SOMENTE com JSON em uma linha: {"p_light":0.0-1.0,"p_medium":0.0-1.0,"p_heavy":0.0-1.0,"reason":"<=15 palavras"}`;

export interface TierProbs { light: number; medium: number; heavy: number }

export function parseProbabilities(text: string): TierProbs | null {
  const m = text.match(/\{[^{}]*\}/s);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    const p = { light: Number(j.p_light), medium: Number(j.p_medium), heavy: Number(j.p_heavy) };
    if (![p.light, p.medium, p.heavy].every((x) => Number.isFinite(x) && x >= 0)) return null;
    const s = p.light + p.medium + p.heavy;
    return s > 0 ? { light: p.light / s, medium: p.medium / s, heavy: p.heavy / s } : null;
  } catch { return null; }
}

/** Política de limiar: o menor nível t com P(rótulo ≤ t) ≥ c. c=0 → sempre light; c=1 → heavy salvo certeza total. */
export function decideFromProbs(p: TierProbs, c: number): Tier {
  if (p.light >= c) return "light";
  if (p.light + p.medium >= c) return "medium";
  return "heavy";
}
