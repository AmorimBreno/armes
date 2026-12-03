/**
 * Preços oficiais em US$ por milhão de tokens. Fonte: tabela "Current Models" da skill claude-api
 * (cache de 2026-11-03), que reproduz a página de preços da Anthropic. Não foi possível reabrir a
 * página ao vivo nesta sessão (sem acesso web), portanto os valores valem como "tabela de 2026-11-03".
 */
export const PRICES: Record<string, { in: number; out: number; cacheRead: number; id: string }> = {
  haiku: { in: 0.1, out: 0.5, cacheRead: 0.01, id: "claude-haiku-5-5" }, // cacheRead = 0,1× entrada (regra geral da tabela; não listado)
  sonnet: { in: 2, out: 10, cacheRead: 0.1, id: "claude-sonnet-5-5" },
  opus: { in: 4, out: 20, cacheRead: 0.2, id: "claude-opus-5-5" },
};
/**
 * A ferramenta de subagentes só informa o TOTAL de tokens (sem separar entrada/saída/cache).
 * Custo é portanto uma FAIXA ESTIMADA: piso = tudo cobrado como leitura de cache; teto = 95% entrada + 5% saída
 * a preço cheio. O valor real fica entre os dois.
 */
export function costRange(model: string, tokens: number): [number, number] {
  const p = PRICES[model];
  const low = (tokens * p.cacheRead) / 1e6;
  const high = (tokens * (0.95 * p.in + 0.05 * p.out)) / 1e6;
  return [low, high];
}
