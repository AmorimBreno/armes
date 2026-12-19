/**
 * Cadeia de provedores: tenta o principal com novas tentativas e espera exponencial (erro transitório
 * ou limite) e, se ainda falhar por erro transitório, limite, chave ausente ou indisponibilidade,
 * passa ao próximo perfil da lista. Erro do pedido (400), recusa e estouro de orçamento não passam adiante.
 */
import type { RetryConfig, Role, Tier } from "../core/types.js";
import type { ResolvedModel } from "./resolve.js";
import {
  classifyErrorMessage,
  ProviderAbortError,
  ProviderError,
  type GenerateResult,
  type Provider,
  type ProviderUsage,
} from "./types.js";

export interface ChainEntry {
  provider: Provider;
  /** Modelo deste perfil para o papel/nível pedido (undefined = perfil sem modelo para isto: pula). */
  resolve(tier: Tier, role?: Role): ResolvedModel | undefined;
}

export interface ChainRequest {
  tier: Tier;
  role?: Role;
  system: string;
  prompt: string;
  signal?: AbortSignal;
  onDelta?: (text: string) => void;
  images?: { data: string; mimeType: string }[];
  /** chave de afinidade de roteamento/cache (ECON-04) */
  afinidade?: string;
}

export interface AttemptLog {
  provider: string;
  model?: string;
  attempt: number;
  ok: boolean;
  kind?: string;
  message?: string;
  waitedMs?: number;
}

export interface ChainResult extends GenerateResult {
  provider: string;
  resolved: ResolvedModel;
  attempts: AttemptLog[];
  /** Custo já cobrado em tentativas que falharam (somado em `usage.costUsd`). */
  failedCostUsd: number;
}

/** Todos os provedores falharam (ou o erro não permitia passar adiante). */
export class ProviderChainError extends Error {
  constructor(message: string, public attempts: AttemptLog[], public last?: ProviderError, public failedCostUsd = 0) {
    super(message, last ? { cause: last } : undefined);
    this.name = "ProviderChainError";
  }
}

export const DEFAULT_RETRY: RetryConfig = { attempts: 3, baseMs: 1000, maxMs: 20_000 };

export type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>;

export const abortableSleep: Sleep = (ms, signal) =>
  new Promise((ok, fail) => {
    if (signal?.aborted) return fail(new ProviderAbortError(""));
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      ok();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      fail(new ProviderAbortError(""));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });

/** Espera da tentativa `attempt` (1 = primeira falha): base * 2^(n-1), com teto e pequena variação. */
export function backoffMs(attempt: number, cfg: RetryConfig, retryAfterMs?: number, rand = Math.random): number {
  const exp = Math.min(cfg.maxMs, cfg.baseMs * 2 ** (attempt - 1));
  const jitter = exp * 0.2 * rand();
  return Math.min(cfg.maxMs, Math.max(retryAfterMs ?? 0, exp + jitter));
}

const toProviderError = (err: unknown, provider: string): ProviderError => {
  if (err instanceof ProviderError) return err;
  const message = err instanceof Error ? err.message : String(err);
  const c = classifyErrorMessage(message);
  return new ProviderError(c.kind, `${provider}: ${message}`, { provider, status: c.status, cause: err });
};

const KIND_PT: Record<string, string> = {
  transient: "erro transitório",
  rate_limit: "limite de uso",
  auth: "sem chave ou chave recusada",
  unavailable: "indisponível",
  bad_request: "pedido inválido",
  budget: "saldo ou teto de gasto",
  refusal: "recusa do modelo",
  bad_response: "resposta inválida",
  unknown: "erro desconhecido",
};

export class ProviderChain {
  constructor(
    private entries: ChainEntry[],
    private retry: RetryConfig = DEFAULT_RETRY,
    private sleep: Sleep = abortableSleep,
  ) {
    if (entries.length === 0) throw new Error("Cadeia de provedores vazia");
  }

  get names(): string[] {
    return this.entries.map((e) => e.provider.name);
  }

  /** Primeiro perfil com modelo para o papel/nível e o provedor dele (agente com ferramentas, que não usa a cadeia). */
  entry(tier: Tier, role?: Role): { provider: Provider; resolved: ResolvedModel } | undefined {
    for (const e of this.entries) {
      const r = e.resolve(tier, role);
      if (r) return { provider: e.provider, resolved: r };
    }
    return undefined;
  }

  /** Modelo que o primeiro perfil capaz usaria (para exibir antes da chamada). */
  preview(tier: Tier, role?: Role): { provider: string; resolved: ResolvedModel } | undefined {
    for (const e of this.entries) {
      const r = e.resolve(tier, role);
      if (r) return { provider: e.provider.name, resolved: r };
    }
    return undefined;
  }

  async generate(req: ChainRequest): Promise<ChainResult> {
    const attempts: AttemptLog[] = [];
    let failedCostUsd = 0;
    let last: ProviderError | undefined;
    const maxAttempts = Math.max(1, this.retry.attempts);

    for (const entry of this.entries) {
      const name = entry.provider.name;
      const resolved = entry.resolve(req.tier, req.role);
      if (!resolved) {
        attempts.push({ provider: name, attempt: 0, ok: false, kind: "unavailable", message: `sem modelo para ${req.role ?? req.tier}` });
        continue;
      }
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        let streamed = false;
        try {
          const res = await entry.provider.generate({
            system: req.system,
            prompt: req.prompt,
            ...(req.images?.length ? { images: req.images } : {}),
            ...(req.afinidade ? { afinidade: req.afinidade } : {}),
            model: resolved.model,
            reasoning: resolved.reasoning,
            signal: req.signal,
            onDelta: (d) => {
              streamed = true;
              req.onDelta?.(d);
            },
          });
          attempts.push({ provider: name, model: resolved.model, attempt, ok: true });
          const usage: ProviderUsage = { ...res.usage, costUsd: res.usage.costUsd + failedCostUsd };
          return { ...res, usage, provider: name, resolved, attempts, failedCostUsd };
        } catch (err) {
          if (err instanceof ProviderAbortError || req.signal?.aborted) {
            if (err instanceof ProviderAbortError) throw err;
            throw new ProviderAbortError("");
          }
          const pe = toProviderError(err, name);
          failedCostUsd += pe.usage?.costUsd ?? 0;
          last = pe;
          const log: AttemptLog = { provider: name, model: resolved.model, attempt, ok: false, kind: pe.kind, message: pe.message };
          attempts.push(log);
          // Texto parcial já foi entregue: repetir duplicaria a saída na tela.
          if (streamed) throw new ProviderChainError(`${name} falhou no meio da resposta: ${pe.message}`, attempts, pe, failedCostUsd);
          if (pe.retryable && attempt < maxAttempts) {
            const wait = backoffMs(attempt, this.retry, pe.retryAfterMs);
            log.waitedMs = wait;
            await this.sleep(wait, req.signal);
            continue;
          }
          if (pe.fallbackable) break; // próximo provedor
          throw new ProviderChainError(`${name}: ${KIND_PT[pe.kind] ?? pe.kind}: ${pe.message}`, attempts, pe, failedCostUsd);
        }
      }
    }
    const resumo = attempts
      .filter((a) => !a.ok)
      .map((a) => `${a.provider}${a.attempt > 1 ? ` (tentativa ${a.attempt})` : ""}: ${KIND_PT[a.kind ?? "unknown"] ?? a.kind}`)
      .join("; ");
    throw new ProviderChainError(`Todos os provedores falharam: ${resumo}${last ? `. Último erro: ${last.message}` : ""}`, attempts, last, failedCostUsd);
  }
}
