/**
 * Juiz LLM de outra família (T4). O juiz da MESMA família do executor aprovou 15/15 (não discrimina; ver
 * bench/loop/RESULTADOS.md), então o juiz padrão é de outra família e recebe só a especificação e o código,
 * sem os testes e sem o histórico do agente.
 */
export type JudgeComplete = (system: string, user: string) => Promise<{ text: string; costUsd?: number }>;

export const JUDGE_SYSTEM = `Você é um revisor de código rigoroso. Receberá a ESPECIFICAÇÃO de uma tarefa e uma IMPLEMENTAÇÃO.
Procure ativamente por casos em que a implementação contradiz a especificação (casos de borda, semântica sutil, erros fora do exemplo). Não elogie.
Responda SOMENTE com JSON em uma linha: {"accept":true|false,"reason":"<=25 palavras, o defeito mais grave se reprovar"}
Aprove só se não encontrar defeito concreto.`;

/**
 * v2 (PÓS-HOC: escrita depois de ver que a v1 reprovou 96/96, inclusive o Opus). Só reprova com contraexemplo
 * concreto (entrada e saída esperada pela especificação); suspeita vaga não reprova.
 */
export const JUDGE_SYSTEM_V2 = `Você é um revisor de código. Receberá a ESPECIFICAÇÃO de uma tarefa e uma IMPLEMENTAÇÃO.
Reprove SOMENTE se conseguir apontar um contraexemplo concreto: uma entrada específica para a qual a implementação, lida com cuidado, produz um resultado diferente do que a especificação determina explicitamente. Dúvida, estilo, desempenho ou comportamento que a especificação não define NÃO são motivo para reprovar.
Responda SOMENTE com JSON em uma linha: {"accept":true|false,"reason":"<=25 palavras; se reprovar, a entrada, o obtido e o esperado"}`;

export function judgePrompt(spec: string, code: string, maxChars = 24_000): string {
  const c = code.length > maxChars ? code.slice(0, maxChars) + "\n…(cortado)" : code;
  return `# Especificação\n${spec}\n\n# Implementação\n${c}`;
}

export function parseJudge(text: string): { accept: boolean; reason: string } | null {
  const m = text.match(/\{[^{}]*\}/s);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    if (typeof j.accept !== "boolean") return null;
    return { accept: j.accept, reason: String(j.reason ?? "") };
  } catch {
    return null;
  }
}

/** Resposta ilegível conta como reprovação (falha segura: manda escalar em vez de aceitar sem ver). */
export async function runJudge(complete: JudgeComplete, spec: string, code: string, system: string = JUDGE_SYSTEM): Promise<{ accept: boolean; reason: string; costUsd: number }> {
  const r = await complete(system, judgePrompt(spec, code));
  const p = parseJudge(r.text);
  return { accept: p?.accept ?? false, reason: p?.reason ?? "resposta do juiz ilegível", costUsd: r.costUsd ?? 0 };
}
