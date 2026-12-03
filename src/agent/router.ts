import type { Tier } from "../core/types.js";
import { runCascade } from "../commander/cascade.js";

/**
 * Commander, fase 1: classificador por regras (sem custo de modelo).
 * Pontua sinais de dificuldade; os pesos foram desenhados olhando só o conjunto "dev" (bench/routing/prompts.json).
 */
const HEAVY = /\b(arquitet\w*|architect\w*|design(ar)?|projete|planej\w*|plan the|trade-?offs?|estrat[eé]gia|strategy|race condition|condi[cç][aã]o de corrida|deadlock|memory leak|vazamento|root cause|causa raiz|diagnostic\w*|investig\w*|debug|seguran[cç]a|security|rbac|abac|consist[eê]ncia|consistency|concorr\w*|concurrent|paralel\w*|distribu\w*|multi-?tenant|migra[cç][aã]o de|migration of|monolit\w*|event sourcing|rollout|sem downtime|particionamento|protocol|protocolo|complexidade|algoritmo de|recomende|avalie|decida|escolha e justifique|redesenhe|revis[aã]o de)\b/i;
const LIGHT = /\b(renomeie|rename|typo|formate|format|boilerplate|gitignore|editorconfig|docstring|coment[aá]rios? de licen|troque aspas|converta|remova os|atualize a vers[aã]o|script npm|add a script|adicione um script|mude a cor|insira coment|changelog|gere o|gere um|generate a)\b/i;
const MEDIUM = /\b(implemente|implement|adicione|add|crie|create|escreva|write|refatore|refactor|corrija|fix|migre|endpoint|testes?|tests?|valida[cç][aã]o|parser|hook|cache|autentica[cç][aã]o|exporta[cç][aã]o)\b/i;

export interface Classification { tier: Tier; score: number; reason: string }

export function classifyByRules(prompt: string): Classification {
  const words = prompt.split(/\s+/).length;
  let heavy = 0, light = 0, medium = 0;
  const reasons: string[] = [];
  const h = prompt.match(new RegExp(HEAVY.source, "gi"))?.length ?? 0;
  if (h) { heavy += 2 * h; reasons.push(`${h} sinal(is) de arquitetura/diagnóstico`); }
  if (LIGHT.test(prompt)) { light += 3; reasons.push("tarefa mecânica"); }
  if (MEDIUM.test(prompt)) { medium += 1.5; reasons.push("implementação típica"); }
  if (words > 20) { heavy += 1; reasons.push("pedido longo"); }
  if (words <= 9) { light += 1; reasons.push("pedido curto"); }
  if (/\b(e|and|com|with|cobrindo|incluindo)\b.*\b(e|and)\b/i.test(prompt) && words > 12) medium += 0.5;
  const tier: Tier = heavy >= 2 && heavy >= light && heavy >= medium ? "heavy" : light > medium && light > heavy ? "light" : medium >= 1 || heavy >= 1 ? (heavy > medium ? "heavy" : "medium") : "light";
  return { tier, score: heavy - light, reason: reasons.join("; ") || "sem sinais" };
}

/**
 * Cascata: tenta o nível mais barato e escala quando o verificador reprova.
 * Implementação única em src/commander/cascade.ts (runCascade); aqui só o formato antigo, usado pelo simulador.
 */
export async function cascade(start: Tier, attempt: (t: Tier) => Promise<{ ok: boolean; costUsd: number }>): Promise<{ finalTier: Tier; costUsd: number; attempts: Tier[] }> {
  const r = await runCascade<boolean>("", ["light", "medium", "heavy"].slice(["light", "medium", "heavy"].indexOf(start)) as Tier[],
    async (c) => { const a = await attempt(c.tier); return { output: a.ok, costUsd: a.costUsd }; }, async (ok) => ({ ok }));
  return { finalTier: r.finalTier, costUsd: r.costUsd, attempts: r.attempts.map((a) => a.tier) };
}
