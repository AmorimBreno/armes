/**
 * Interface estreita de provedor: um pedido (system + prompt) vira um texto e o uso.
 * Toda a variação entre provedores (OpenRouter, Anthropic, OpenAI-compatível, Ollama, claude-cli)
 * fica atrás de `generate`.
 */
import type { AssistantMessage, Context } from "@earendil-works/pi-ai";
import type { ProviderType, TierConfig } from "../core/types.js";

export type Reasoning = NonNullable<TierConfig["reasoning"]>;

export interface GenerateRequest {
  system: string;
  prompt: string;
  model: string;
  reasoning?: Reasoning;
  signal?: AbortSignal;
  /** Chave de afinidade de sessão para roteamento e prompt caching (`x-session-id`, `prompt_cache_key`, ECON-04). */
  afinidade?: string;
  /** imagens junto do texto (referências coladas no chat); provedor sem visão manda só o texto */
  images?: { data: string; mimeType: string }[];
  /** Texto à medida que chega. Provedores sem streaming entregam tudo de uma vez. */
  onDelta?: (text: string) => void;
}

/** De onde veio o custo: informado pelo provedor, calculado pela tabela, pelo catálogo do pi-ai, ou estimado. */
export type CostSource = "provider" | "table" | "catalog" | "estimated";

export interface ProviderUsage {
  /** Tokens de entrada sem cache. */
  input: number;
  output: number;
  cacheRead: number;
  /** Escrita de cache (5 min + 1 h). */
  cacheWrite: number;
  /** Parte de `cacheWrite` com retenção de 1 h, quando o provedor separa. */
  cacheWrite1h?: number;
  costUsd: number;
  costSource: CostSource;
}

export interface GenerateResult {
  text: string;
  /** Modelo efetivamente usado (o provedor pode resolver um apelido, ex.: haiku -> claude-haiku-5-5). */
  model: string;
  usage: ProviderUsage;
  /** Metadados opcionais do provedor (duração, turnos...). */
  meta?: Record<string, unknown>;
}

/** Um turno de conversa com ferramentas (agente com `tools`, L1): contexto completo do pi-ai. */
export interface TurnRequest {
  model: string;
  reasoning?: Reasoning;
  context: Context;
  signal?: AbortSignal;
  /** Chave de afinidade de sessão para roteamento e prompt caching (`x-session-id`, `prompt_cache_key`, ECON-04). */
  afinidade?: string;
  onDelta?: (text: string) => void;
  /** chamado a cada evento do stream (texto, raciocínio, chamada de ferramenta): marca que o provedor está vivo */
  onActivity?: () => void;
}

export interface Provider {
  /** Nome do perfil na config. */
  readonly name: string;
  readonly type: ProviderType;
  generate(req: GenerateRequest): Promise<GenerateResult>;
  /**
   * Turno multi-mensagem com ferramentas nativas (opcional). Só os provedores do pi-ai têm; sem ele o perfil
   * não roda agentes com ferramentas no app. Interrupção devolve a mensagem com `stopReason: "aborted"`.
   */
  turn?(req: TurnRequest): Promise<{ message: AssistantMessage; usage: ProviderUsage }>;
}

/**
 * Tipos de erro. Só `transient` e `rate_limit` são repetidos no mesmo provedor;
 * `transient`, `rate_limit`, `auth` e `unavailable` passam para o próximo provedor da lista.
 */
export type ProviderErrorKind =
  | "transient" // 5xx, sobrecarga, rede, tempo esgotado
  | "rate_limit" // 429
  | "auth" // chave ausente ou recusada
  | "unavailable" // modelo inexistente no provedor, executável ausente
  | "bad_request" // o pedido em si é inválido: outro provedor também recusaria
  | "budget" // teto de gasto da chamada (claude-cli --max-budget-usd) ou conta sem saldo (402)
  | "refusal" // o modelo recusou por segurança
  | "bad_response" // resposta sem o formato esperado
  | "unknown";

const RETRYABLE: ProviderErrorKind[] = ["transient", "rate_limit"];
const FALLBACKABLE: ProviderErrorKind[] = ["transient", "rate_limit", "auth", "unavailable", "unknown"];

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly provider?: string;
  readonly status?: number;
  readonly retryAfterMs?: number;
  /** Uso já cobrado pela chamada que falhou (ex.: estouro de orçamento na CLI depois de gastar). */
  readonly usage?: ProviderUsage;

  constructor(
    kind: ProviderErrorKind,
    message: string,
    opts: { provider?: string; status?: number; retryAfterMs?: number; usage?: ProviderUsage; cause?: unknown } = {},
  ) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = "ProviderError";
    this.kind = kind;
    this.provider = opts.provider;
    this.status = opts.status;
    this.retryAfterMs = opts.retryAfterMs;
    this.usage = opts.usage;
  }

  get retryable(): boolean {
    return RETRYABLE.includes(this.kind);
  }

  get fallbackable(): boolean {
    return FALLBACKABLE.includes(this.kind);
  }
}

/** Chamada interrompida pelo usuário. Leva o texto parcial e o uso, se o provedor informou. */
export class ProviderAbortError extends Error {
  constructor(public partialText: string, public usage?: ProviderUsage) {
    super("chamada interrompida pelo usuário");
    this.name = "ProviderAbortError";
  }
}

/** Classifica um código HTTP. */
export function kindFromStatus(status: number | undefined | null): ProviderErrorKind {
  if (status == null) return "unknown";
  if (status === 429) return "rate_limit";
  if (status === 401 || status === 403) return "auth";
  if (status === 402) return "budget";
  if (status === 404) return "unavailable";
  if (status === 408 || status === 409 || status >= 500) return "transient";
  if (status === 413 || status === 400 || status === 422) return "bad_request";
  return "unknown";
}

/**
 * Classifica a mensagem de erro de um provedor (o pi-ai entrega só o texto, no formato
 * "429 {...}" para erros HTTP do SDK da Anthropic, por exemplo).
 */
export function classifyErrorMessage(msg: string): { kind: ProviderErrorKind; status?: number } {
  const m = msg.trim();
  const lead = /^(\d{3})\b/.exec(m) ?? /\b(?:status(?: code)?|HTTP)\s*:?\s*(\d{3})\b/i.exec(m);
  if (lead) {
    const status = Number(lead[1]);
    return { kind: kindFromStatus(status), status };
  }
  if (/insufficient credits|requires more credits/i.test(m)) return { kind: "budget" };
  if (/rate.?limit|too many requests/i.test(m)) return { kind: "rate_limit" };
  if (/overloaded|temporarily unavailable|timed? ?out|timeout|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|socket hang up|fetch failed|network/i.test(m))
    return { kind: "transient" };
  if (/no api key|not configured|unauthori[sz]ed|invalid.*api.?key|authentication|permission denied/i.test(m)) return { kind: "auth" };
  if (/refus|content_filter|sensitive/i.test(m)) return { kind: "refusal" };
  if (/not found|does not exist|unknown model|no such model/i.test(m)) return { kind: "unavailable" };
  return { kind: "unknown" };
}

export const zeroProviderUsage = (costSource: CostSource = "estimated"): ProviderUsage => ({
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  costUsd: 0,
  costSource,
});
