/** Reinjeção do objetivo a cada iteração + arquivo de progresso (padrão "Ralph loop"). */
export interface IterationRecord {
  n: number;
  verdict: "pass" | "fail";
  summary: string;
}

export function renderProgress(goal: string, history: IterationRecord[]): string {
  const lines = history.map((h) => `- iteração ${h.n}: ${h.verdict === "pass" ? "OK" : "FALHOU"}: ${h.summary}`);
  return `# PROGRESSO\n\nObjetivo: ${goal}\n\n${lines.length ? lines.join("\n") : "(nenhuma iteração ainda)"}\n`;
}

export function buildIterationPrompt(opts: {
  goal: string;
  iteration: number;
  feedback?: string;
  reinjectGoal: boolean;
  progressFile?: string;
}): string {
  const parts: string[] = [];
  if (opts.iteration === 1 || opts.reinjectGoal) parts.push(`OBJETIVO:\n${opts.goal}`);
  if (opts.progressFile) parts.push(`Leia e atualize ${opts.progressFile} (o que já tentou, o que falhou).`);
  if (opts.feedback) parts.push(`RESULTADO DA VERIFICAÇÃO (iteração ${opts.iteration - 1}):\n${opts.feedback}`);
  return parts.join("\n\n");
}
