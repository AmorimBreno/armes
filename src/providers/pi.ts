/**
 * Provedores HTTP via pi-ai 1.7.0: OpenRouter, Anthropic direto, OpenAI-compatível (vLLM, LM Studio...) e Ollama.
 *
 * Anthropic direto e cache_control: o pi-ai põe `cache_control` no system prompt, na última ferramenta e no
 * último bloco da última mensagem do usuário; `cacheRetention` escolhe none (sem cache), short (5 min) ou
 * long (1 h, `ttl: "1h"`). Para controle fino o pi-ai expõe `onPayload`, que reescreve o corpo antes do
 * envio; o Armes usa isso em `cacheBreakpoints: system` (cache só no system, prompt variável sem escrita).
 */
import {
  createModels,
  createProvider,
  envApiKeyAuth,
  type AssistantMessage,
  type Context,
  type Model,
  type Provider as PiAiProvider,
  type Usage as PiUsage,
} from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { anthropicProvider } from "@earendil-works/pi-ai/providers/anthropic";
import { openrouterProvider } from "@earendil-works/pi-ai/providers/openrouter";
import type { ProviderProfile, ProviderType } from "../core/types.js";
import { costFromPrice, lookupPrice, type PriceTable } from "./pricing.js";
import {
  classifyErrorMessage,
  ProviderAbortError,
  ProviderError,
  type GenerateRequest,
  type GenerateResult,
  type Provider,
  type ProviderUsage,
  type TurnRequest,
} from "./types.js";

const DEFAULT_KEY_ENV: Partial<Record<ProviderType, string>> = {
  openrouter: "OPENROUTER_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
};
const DEFAULT_BASE_URL: Partial<Record<ProviderType, string>> = { ollama: "http://localhost:11434/v1" };

/** Nome da variável de ambiente com a chave do perfil (undefined = servidor sem chave). */
export const keyEnvOf = (p: ProviderProfile): string | undefined => p.apiKeyEnv ?? DEFAULT_KEY_ENV[p.type];
/** O perfil só funciona com chave no ambiente? */
export const requiresKey = (p: ProviderProfile): boolean => p.type === "openrouter" || p.type === "anthropic" || !!p.apiKeyEnv;

export interface PiProviderOptions {
  env?: NodeJS.ProcessEnv;
  /** HTTP injetável (testes com resposta falsa, sem rede). */
  fetch?: typeof globalThis.fetch;
  prices?: PriceTable;
  /** Provedor pi-ai pronto (testes com fauxProvider). */
  piProvider?: { provider: PiAiProvider; id: string };
}

/** Remove `cache_control` das mensagens (fica só no system e nas ferramentas). */
export function stripMessageCacheControl(payload: unknown): unknown {
  const p = payload as { messages?: { content?: unknown }[] };
  for (const m of p?.messages ?? []) {
    if (!Array.isArray(m.content)) continue;
    for (const block of m.content as Record<string, unknown>[]) delete block.cache_control;
  }
  return payload;
}

export class PiProvider implements Provider {
  readonly type: ProviderType;
  private models = createModels();
  private providerId: string;
  private env: NodeJS.ProcessEnv;

  constructor(readonly name: string, private profile: ProviderProfile, modelIds: string[], private opts: PiProviderOptions = {}) {
    this.type = profile.type;
    this.env = opts.env ?? process.env;
    if (opts.piProvider) {
      this.models.setProvider(opts.piProvider.provider);
      this.providerId = opts.piProvider.id;
      return;
    }
    switch (profile.type) {
      case "openrouter":
        this.models.setProvider(openrouterProvider());
        this.providerId = "openrouter";
        break;
      case "anthropic":
        this.models.setProvider(anthropicProvider());
        this.providerId = "anthropic";
        break;
      case "openai-compatible":
      case "ollama": {
        const baseUrl = profile.baseUrl ?? DEFAULT_BASE_URL[profile.type];
        if (!baseUrl) throw new Error(`Perfil ${name}: baseUrl obrigatório para ${profile.type}`);
        this.providerId = `armes-${name}`;
        const keyEnv = keyEnvOf(profile);
        this.models.setProvider(
          createProvider({
            id: this.providerId,
            name,
            baseUrl,
            auth: { apiKey: keyEnv ? envApiKeyAuth(name, [keyEnv]) : { name, resolve: async () => ({ auth: {} }) } },
            models: [...new Set(modelIds)].map((id) => this.customModel(id, baseUrl)),
            api: openAICompletionsApi(),
          }),
        );
        break;
      }
      default:
        throw new Error(`Perfil ${name}: tipo ${profile.type} não é atendido pelo pi-ai`);
    }
  }

  private customModel(id: string, baseUrl: string): Model<"openai-completions"> {
    const local = this.profile.type === "ollama";
    return {
      id,
      name: id,
      api: "openai-completions",
      provider: this.providerId,
      baseUrl,
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: this.profile.contextWindow ?? 128_000,
      maxTokens: this.profile.maxTokens ?? 8_192,
      // Servidores locais costumam recusar o papel developer e reasoning_effort.
      ...(local ? { compat: { supportsDeveloperRole: false, supportsReasoningEffort: false } } : {}),
    } as Model<"openai-completions">;
  }

  /** Modelo do catálogo; fora do catálogo, copia um modelo do mesmo provedor trocando o id. */
  private model(id: string): Model<any> {
    const found = this.models.getModel(this.providerId, id);
    const base = found ?? this.models.getModels(this.providerId)[0];
    if (!base) throw new ProviderError("unavailable", `${this.name}: modelo "${id}" não existe no provedor`, { provider: this.name });
    const m = found ? base : { ...base, id, name: id, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } };
    return this.profile.baseUrl && this.profile.type !== "openai-compatible" && this.profile.type !== "ollama" ? { ...m, baseUrl: this.profile.baseUrl } : m;
  }

  private usage(u: PiUsage | undefined, modelId: string): ProviderUsage {
    const tokens = {
      input: u?.input ?? 0,
      output: u?.output ?? 0,
      cacheRead: u?.cacheRead ?? 0,
      cacheWrite: u?.cacheWrite ?? 0,
      ...(u?.cacheWrite1h ? { cacheWrite1h: u.cacheWrite1h } : {}),
    };
    if (u?.cost?.totalFromProvider) return { ...tokens, costUsd: u.cost.total, costSource: "provider" };
    const hit = this.opts.prices && lookupPrice(this.opts.prices, [`${this.name}/${modelId}`, `${this.type}/${modelId}`]);
    if (hit) return { ...tokens, costUsd: costFromPrice(tokens, hit.price), costSource: "table" };
    return { ...tokens, costUsd: u?.cost?.total ?? 0, costSource: "catalog" };
  }

  /** Opções do pi-ai comuns a `generate` e `turn` (chave do ambiente, sem novas tentativas, cache da Anthropic). */
  private options(model: Model<any>, req: { reasoning?: GenerateRequest["reasoning"]; signal?: AbortSignal }): Record<string, unknown> {
    const keyEnv = keyEnvOf(this.profile);
    // Servidor local sem chave: o adaptador OpenAI do pi-ai exige alguma chave, então vai um marcador
    // (Ollama, vLLM sem --api-key e LM Studio ignoram o cabeçalho).
    const apiKey = keyEnv ? this.env[keyEnv] : requiresKey(this.profile) ? undefined : "sem-chave-local";
    if (requiresKey(this.profile) && !apiKey && !this.opts.piProvider)
      throw new ProviderError("auth", `${this.name}: ${keyEnv} não definida no ambiente`, { provider: this.name });
    const options: Record<string, unknown> = {
      // Teto da resposta. Sem ele o pi-ai usa o máximo do modelo e o OpenRouter reserva o crédito disso tudo
      // (já pediu 940 mil tokens de saída e recusou com 402 por limite da chave).
      maxTokens: tetoDaResposta(model.maxTokens, this.profile.maxTokens),
      reasoning: model.reasoning ? req.reasoning : undefined,
      signal: req.signal,
      maxRetries: 0, // as novas tentativas ficam com a cadeia de provedores (backoff configurável)
      ...(apiKey ? { apiKey } : {}),
      ...(this.opts.fetch ? { fetch: this.opts.fetch } : {}),
      ...(this.profile.timeoutMs ? { timeoutMs: this.profile.timeoutMs } : {}),
    };
    if (this.type === "anthropic") {
      options.cacheRetention = this.profile.cache ?? "short";
      if (this.profile.cacheBreakpoints === "system") options.onPayload = (p: unknown) => stripMessageCacheControl(p);
    }
    return options;
  }

  /**
   * Turno com ferramentas nativas (agente com `tools` no app, L1): o contexto inteiro vai ao pi-ai, que põe o
   * cache no system, na última ferramenta e na última mensagem. Sem novas tentativas nem fallback (o histórico
   * do agente é do loop). Interrupção devolve a mensagem parcial com `stopReason: "aborted"`.
   */
  async turn(req: TurnRequest): Promise<{ message: AssistantMessage; usage: ProviderUsage }> {
    const model = this.model(req.model);
    const options = this.options(model, req);
    try {
      const stream = this.models.streamSimple(model, req.context, options);
      for await (const ev of stream) {
        req.onActivity?.();
        if (ev.type === "text_delta") req.onDelta?.(ev.delta);
      }
      const message = await stream.result();
      if (message.stopReason === "error" && !req.signal?.aborted) {
        const msg = message.errorMessage ?? "chamada ao modelo falhou";
        const c = classifyErrorMessage(msg);
        throw new ProviderError(c.kind, `${this.name}: ${msg}`, { provider: this.name, status: c.status });
      }
      return { message, usage: this.usage(message.usage, req.model) };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if (req.signal?.aborted) {
        const message = { role: "assistant", content: [], api: model.api, provider: model.provider, model: model.id, stopReason: "aborted", timestamp: Date.now(),
          usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } } as AssistantMessage;
        return { message, usage: this.usage(undefined, req.model) };
      }
      const message = err instanceof Error ? err.message : String(err);
      const c = classifyErrorMessage(message);
      throw new ProviderError(c.kind, `${this.name}: ${message}`, { provider: this.name, status: c.status, cause: err });
    }
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const model = this.model(req.model);
    const context: Context = {
      systemPrompt: req.system,
      messages: [
        {
          role: "user",
          // imagens só vão a modelo com visão; sem visão, o texto já diz os caminhos
          content: req.images?.length && model.input?.includes("image") ? [{ type: "text", text: req.prompt }, ...req.images.map((i) => ({ type: "image" as const, data: i.data, mimeType: i.mimeType }))] : req.prompt,
          timestamp: Date.now(),
        },
      ],
    };
    const options = this.options(model, req);

    let text = "";
    let msg;
    try {
      const stream = this.models.streamSimple(model, context, options);
      for await (const ev of stream) {
        if (ev.type === "text_delta") {
          text += ev.delta;
          req.onDelta?.(ev.delta);
        }
      }
      msg = await stream.result();
    } catch (err) {
      if (req.signal?.aborted) throw new ProviderAbortError(text);
      const message = err instanceof Error ? err.message : String(err);
      const c = classifyErrorMessage(message);
      throw new ProviderError(c.kind, `${this.name}: ${message}`, { provider: this.name, status: c.status, cause: err });
    }
    if (msg.stopReason === "aborted" || req.signal?.aborted) throw new ProviderAbortError(text, this.usage(msg.usage, req.model));
    if (msg.stopReason === "error") {
      const message = msg.errorMessage ?? "chamada ao modelo falhou";
      const c = classifyErrorMessage(message);
      const used = this.usage(msg.usage, req.model);
      throw new ProviderError(c.kind, `${this.name}: ${message}`, {
        provider: this.name,
        status: c.status,
        usage: used.input + used.output + used.cacheRead + used.cacheWrite > 0 ? used : undefined,
      });
    }
    return { text, model: req.model, usage: this.usage(msg.usage, req.model) };
  }
}

/** Teto padrão de tokens de uma resposta: cabe um arquivo grande ou uma chamada de ferramenta longa, sem reservar o contexto inteiro. */
export const TETO_RESPOSTA = 32_000;

/** Teto da resposta: o do perfil (`maxTokens`) quando definido; senão o padrão. Nunca passa do máximo do modelo. */
export function tetoDaResposta(doModelo: number | undefined, doPerfil: number | undefined): number {
  const pedido = doPerfil && doPerfil > 0 ? doPerfil : TETO_RESPOSTA;
  return doModelo && doModelo > 0 ? Math.min(pedido, doModelo) : pedido;
}
