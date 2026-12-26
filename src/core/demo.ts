/** Resposta simulada do modo demonstração (sem chave, sem rede) para quem não traz o próprio roteiro. */
export function demoReply(agent: string, task: string): string {
  const t = task.trim().replace(/\s+/g, " ");
  return `${agent} (modo demonstração): recebi "${t.length > 80 ? `${t.slice(0, 77)}…` : t}". Com uma chave do OpenRouter, quem responde é um modelo de verdade.`;
}
