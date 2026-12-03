import type { LayerResult, Tier } from "./types.js";

export const CLASSIFIER_SYSTEM = `Você classifica pedidos de programação/design pelo MENOR nível de modelo capaz de resolvê-los de forma correta.
Níveis:
- light: mecânico ou localizável (formatar, renomear, achar onde algo está, boilerplate, bug trivial de uma linha, explicação simples).
- medium: engenharia padrão (bug com causa conhecida ou razoável de achar, feature em poucos arquivos, testes, explicação ou revisão não trivial, ideias).
- heavy: raciocínio difícil (causa raiz sutil, concorrência, mudança coordenada em muitos arquivos, arquitetura, planejamento, trade-offs).
Na dúvida entre dois níveis, escolha o MAIS ALTO (errar para baixo custa uma tentativa extra e perde qualidade; errar para cima só custa dinheiro).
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
export async function llmClassify(task: string, complete: Complete): Promise<LayerResult | null> {
  let tokens = { input: 0, output: 0 };
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await complete(CLASSIFIER_SYSTEM, attempt ? `Responda apenas o JSON.\n\nPedido:\n${task}` : `Pedido:\n${task}`);
    tokens = { input: tokens.input + r.input, output: tokens.output + r.output };
    const p = parseClassification(r.text);
    if (p) return { tier: p.tier, confidence: p.confidence, note: p.reason, tokens };
  }
  return null;
}
