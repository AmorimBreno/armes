import type { TurnDriver, TurnResult } from "../agent/loop.js";
import { LimiteMensalError } from "../core/conta-mes.js";
import { classifyFailure } from "../providers/failure.js";
import { ProviderError } from "../providers/types.js";

/** Falha passageira (rede, tempo esgotado, 429, 5xx): quem repete é o laço, no mesmo modelo. */
const passageira = (erro: string, e?: unknown) =>
  e instanceof ProviderError ? e.retryable || classifyFailure(erro, e.status) === "infra" : classifyFailure(erro) === "infra";

/**
 * Motorista com modelo de reserva. Passa para a reserva (até o fim da execução) quando o principal falha de um jeito
 * que repetir não resolve, ou depois de `repeticoes` falhas passageiras seguidas. `parado` diz se o usuário parou:
 * um turno cancelado sem isso é o laço desistindo de um modelo que não responde, e conta como falha passageira.
 * O limite do mês não é falha do modelo: a reserva gastaria do mesmo saldo.
 */
export function driverComReserva(principal: TurnDriver, reserva: TurnDriver | undefined, aoTrocar: (erro: string) => void, o: { repeticoes?: number; parado?: () => boolean } = {}): TurnDriver & { usouReserva(): boolean } {
  const repeticoes = o.repeticoes ?? 2;
  let trocou = false;
  let seguidas = 0;
  const usar = () => (trocou && reserva ? reserva : principal);
  return {
    get model() {
      return usar().model;
    },
    usouReserva: () => trocou,
    async turn(ctx, t): Promise<TurnResult> {
      if (trocou || !reserva) return usar().turn(ctx, t);
      const parado = o.parado ?? (() => !!t.signal?.aborted);
      const trocar = (erro: string) => {
        trocou = true;
        aoTrocar(erro);
      };
      try {
        const r = await principal.turn(ctx, t);
        if (parado()) return r;
        const mudo = !!t.signal?.aborted;
        if (!mudo && r.message.stopReason !== "error") {
          seguidas = 0;
          return r;
        }
        const erro = mudo ? "sem resposta do modelo" : (r.message.errorMessage ?? "erro do provedor");
        if ((mudo || passageira(erro)) && ++seguidas <= repeticoes) return r;
        trocar(erro);
        // o pedido deste turno já foi cancelado: o laço repete, agora na reserva
        if (mudo) return r;
      } catch (e) {
        if (parado() || e instanceof LimiteMensalError) throw e;
        const mudo = !!t.signal?.aborted;
        const erro = mudo ? "sem resposta do modelo" : e instanceof Error ? e.message : String(e);
        if ((mudo || passageira(erro, e)) && ++seguidas <= repeticoes) throw e;
        trocar(erro);
        if (mudo) throw e;
      }
      return reserva.turn(ctx, t);
    },
  };
}

const FABRICANTES: [RegExp, string][] = [
  [/claude|anthropic|opus|sonnet|haiku/i, "anthropic"],
  [/^(gpt|o\d|chatgpt|openai|codex)/i, "openai"],
  [/gemini|gemma|google/i, "google"],
  [/deepseek/i, "deepseek"],
  [/llama|meta/i, "meta-llama"],
  [/mistral|codestral|devstral|magistral|pixtral/i, "mistralai"],
  [/qwen|qwq/i, "qwen"],
  [/grok|x-ai|xai/i, "x-ai"],
  [/kimi|moonshot/i, "moonshotai"],
  [/glm|zhipu|z-ai/i, "z-ai"],
];

/** Fabricante (provedor de modelo) de um id: "anthropic/claude-x" → anthropic; "claude-opus-5-5" → anthropic; "gpt-5" → openai. */
export function fabricanteDe(modelo: string): string {
  const m = (modelo ?? "").trim().toLowerCase().replace(/^~/, "");
  if (!m) return "";
  if (m.includes("/")) {
    const pre = m.split("/")[0];
    // roteadores (openrouter/…) não dizem o fabricante: olha o resto do id
    if (!/^(openrouter|router|auto)$/.test(pre)) return pre;
    return fabricanteDe(m.split("/").slice(1).join("/"));
  }
  return FABRICANTES.find(([re]) => re.test(m))?.[1] ?? m.split(/[-_:.]/)[0];
}
