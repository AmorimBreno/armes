/**
 * Provedores HTTP via pi-ai 1.7.0: OpenRouter, Anthropic direto, OpenAI-compatível (vLLM, LM Studio...) e Ollama.
 *
 * Anthropic direto / OpenRouter e cache_control: o pi-ai põe `cache_control` no system prompt, na última
 * ferramenta e no último bloco da última mensagem do usuário; `cacheRetention` escolhe none (sem cache),
 * short (5 min) ou long (1 h, `ttl: "1h"`). Para controle fino o pi-ai expõe `onPayload`, que reescreve o
 * corpo antes do envio; o Armes usa isso em `cacheBreakpoints: system` (cache só no system e blocos congelados
 * `<estado_projeto>`, prompt variável sem escrita) e `afinidade` (`sessionId` -> `x-session-id` / `prompt_cache_key`).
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
import { basePriceTable, costFromPrice, lookupPrice, type PriceTable } from "./pricing.js";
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

const CATALOGOS: Partial<Record<ProviderType, () => PiAiProvider>> = { openrouter: openrouterProvider, anthropic: anthropicProvider };
const catalogosAbertos = new Map<ProviderType, ReturnType<typeof createModels>>();

/** O modelo aceita imagem, segundo o catálogo do pi-ai? Id desconhecido, ou perfil sem catálogo (servidor local, claude-cli): não. */
export function aceitaImagem(tipo: ProviderType, id: string): boolean {
  const abrir = CATALOGOS[tipo];
  if (!abrir) return false;
  let catalogo = catalogosAbertos.get(tipo);
  if (!catalogo) {
    catalogo = createModels();
    catalogo.setProvider(abrir());
    catalogosAbertos.set(tipo, catalogo);
  }
  return !!catalogo.getModel(tipo, id)?.input.includes("image");
}

export interface PiProviderOptions {
  env?: NodeJS.ProcessEnv;
  /** HTTP injetável (testes com resposta falsa, sem rede). */
  fetch?: typeof globalThis.fetch;
  prices?: PriceTable;
  /** Provedor pi-ai pronto (testes com fauxProvider). */
  piProvider?: { provider: PiAiProvider; id: string };
}

const ESTADO_PROJETO_MARKER = "<estado_projeto>";
const MAX_CACHE_BREAKPOINTS = 4;

/** Remove `cache_control` das mensagens de conversa (fica só no system e nas ferramentas). */
export function stripMessageCacheControl(payload: unknown): unknown {
  const p = payload as { messages?: { role?: string; content?: unknown }[] };
  for (const m of p?.messages ?? []) {
    if (m.role === "system" || m.role === "developer") continue;
    if (!Array.isArray(m.content)) continue;
    for (const block of m.content as Record<string, unknown>[]) delete block.cache_control;
  }
  return payload;
}

function hasCacheControl(obj: unknown): boolean {
  return !!obj && typeof obj === "object" && "cache_control" in obj && (obj as Record<string, unknown>).cache_control != null;
}

function countCacheBreakpoints(payload: {
  system?: unknown;
  tools?: unknown[];
  messages?: { content?: unknown }[];
}): number {
  let count = 0;
  if (Array.isArray(payload.system)) {
    for (const b of payload.system) if (hasCacheControl(b)) count++;
  } else if (hasCacheControl(payload.system)) {
    count++;
  }
  if (Array.isArray(payload.tools)) {
    for (const t of payload.tools) if (hasCacheControl(t)) count++;
  }
  if (Array.isArray(payload.messages)) {
    for (const m of payload.messages) {
      if (hasCacheControl(m)) count++;
      if (Array.isArray(m?.content)) {
        for (const b of m.content) if (hasCacheControl(b)) count++;
      }
    }
  }
  return count;
}

/**
 * Função pura: inspeciona `payload.messages` (formato Anthropic ou OpenAI-compatível) e marca blocos de texto
 * congelados contendo `<estado_projeto>` com `cache_control`, respeitando o teto de 4 breakpoints.
 */
export function injectEstadoCacheControl(payload: unknown, ttl?: "1h"): unknown {
  if (!payload || typeof payload !== "object") return payload;
  const p = payload as {
    system?: unknown;
    tools?: unknown[];
    messages?: Array<{ role?: string; content?: unknown }>;
  };
  if (!Array.isArray(p.messages) || p.messages.length === 0) return payload;

  const cc = ttl ? { type: "ephemeral", ttl } : { type: "ephemeral" };
  let breakpoints = countCacheBreakpoints(p);
  let changed = false;

  const nextMessages = p.messages.map((m) => {
    if (!m || typeof m !== "object") return m;
    if (m.role === "assistant" || m.role === "tool") return m;
    if (typeof m.content === "string") {
      if (!m.content.includes(ESTADO_PROJETO_MARKER)) return m;
      if (breakpoints >= MAX_CACHE_BREAKPOINTS) return m;
      breakpoints++;
      changed = true;
      const closeTag = "</estado_projeto>";
      const endIdx = m.content.indexOf(closeTag);
      if (endIdx >= 0) {
        const prefix = m.content.slice(0, endIdx + closeTag.length);
        const rest = m.content.slice(endIdx + closeTag.length).trimStart();
        if (rest) {
          return {
            ...m,
            content: [
              { type: "text", text: prefix, cache_control: { ...cc } },
              { type: "text", text: rest },
            ],
          };
        }
      }
      return {
        ...m,
        content: [{ type: "text", text: m.content, cache_control: { ...cc } }],
      };
    }
    if (!Array.isArray(m.content)) return m;
    let msgChanged = false;
    const nextContent = m.content.map((block) => {
      if (!block || typeof block !== "object") return block;
      const b = block as Record<string, unknown>;
      if (b.type !== "text" || typeof b.text !== "string") return block;
      if (!b.text.includes(ESTADO_PROJETO_MARKER)) return block;
      if (hasCacheControl(b)) return block;
      if (breakpoints >= MAX_CACHE_BREAKPOINTS) return block;
      breakpoints++;
      msgChanged = true;
      return { ...b, cache_control: { ...cc } };
    });
    if (!msgChanged) return m;
    changed = true;
    return { ...m, content: nextContent };
  });

  if (!changed) return payload;
  return { ...p, messages: nextMessages };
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

  private preco(id: string) {
    return lookupPrice(this.opts.prices ?? basePriceTable(), [`${this.name}/${id}`, `${this.type}/${id}`]);
  }

  /**
   * Modelo do catálogo. Fora dele, copia um modelo do mesmo provedor trocando o id, mas só com preço na tabela: id
   * errado não pode virar outro modelo em silêncio, com custo zero. Servidor local não tem catálogo, então aceita tudo.
   */
  private model(id: string): Model<any> {
    const found = this.models.getModel(this.providerId, id);
    const local = this.profile.type === "openai-compatible" || this.profile.type === "ollama";
    if (!found && !local && !this.preco(id))
      throw new ProviderError("unavailable", `${this.name}: modelo "${id}" não existe no provedor nem na tabela de preços`, { provider: this.name });
    const base = found ?? this.models.getModels(this.providerId)[0];
    if (!base) throw new ProviderError("unavailable", `${this.name}: modelo "${id}" não existe no provedor`, { provider: this.name });
    const m = found ? base : { ...base, id, name: id, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } };
    return this.profile.baseUrl && !local ? { ...m, baseUrl: this.profile.baseUrl } : m;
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
    const hit = this.preco(modelId);
    if (hit) return { ...tokens, costUsd: costFromPrice(tokens, hit.price), costSource: "table" };
    return { ...tokens, costUsd: u?.cost?.total ?? 0, costSource: "catalog" };
  }

  /** Uso de uma chamada que não terminou bem; undefined = o provedor não contou nada, e o app não inventa valor. */
  private cobrado(modelId: string, ...candidatos: (PiUsage | undefined)[]): ProviderUsage | undefined {
    return candidatos.map((u) => this.usage(u, modelId)).find((u) => u.input + u.output + u.cacheRead + u.cacheWrite > 0 || u.costUsd > 0);
  }

  /** Opções do pi-ai comuns a `generate` e `turn` (chave do ambiente, sem novas tentativas, cache e afinidade). */
  private options(
    model: Model<any>,
    req: { reasoning?: GenerateRequest["reasoning"]; signal?: AbortSignal; afinidade?: string },
  ): Record<string, unknown> {
    const keyEnv = keyEnvOf(this.profile);
    // Servidor local sem chave: o adaptador OpenAI do pi-ai exige alguma chave, então vai um marcador
    // (Ollama, vLLM sem --api-key e LM Studio ignoram o cabeçalho).
    const apiKey = keyEnv ? this.env[keyEnv] : requiresKey(this.profile) ? undefined : "sem-chave-local";
    if (requiresKey(this.profile) && !apiKey && !this.opts.piProvider)
      throw new ProviderError("auth", `${this.name}: ${keyEnv} não definida no ambiente`, { provider: this.name });
    const options: Record<string, unknown> = {
      // Teto da resposta. Sem ele o pi-ai usa o máximo do modelo e o OpenRouter reserva o crédito disso tudo
      // (já pediu 940 mil tokens de saída e recusou com 402 por limite da chave).
      maxTokens: tetoDaResposta(model.maxTokens, this.profile.maxTokens || TETO_DO_MODELO[model.id]),
      reasoning: model.reasoning ? req.reasoning : undefined,
      signal: req.signal,
      maxRetries: 0, // as novas tentativas ficam com a cadeia de provedores (backoff configurável)
      ...(req.afinidade ? { sessionId: req.afinidade } : {}),
      ...(apiKey ? { apiKey } : {}),
      ...(this.opts.fetch ? { fetch: this.opts.fetch } : {}),
      ...(this.profile.timeoutMs ? { timeoutMs: this.profile.timeoutMs } : {}),
    };
    if (this.type === "anthropic" || this.type === "openrouter") {
      const retention = this.profile.cache ?? "short";
      options.cacheRetention = retention;
      const ttl = retention === "long" ? "1h" : undefined;
      const breakpoints = this.profile.cacheBreakpoints as string | undefined;
      const onlySystem = breakpoints === "system";
      if (retention !== "none" && breakpoints !== "none") {
        options.onPayload = (p: unknown) => {
          const base = onlySystem ? stripMessageCacheControl(p) : p;
          return injectEstadoCacheControl(base, ttl);
        };
      } else if (onlySystem) {
        options.onPayload = (p: unknown) => stripMessageCacheControl(p);
      }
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
    let parcial: AssistantMessage | undefined;
    try {
      const stream = this.models.streamSimple(model, req.context, options);
      for await (const ev of stream) {
        if ("partial" in ev) parcial = ev.partial;
        req.onActivity?.();
        if (ev.type === "text_delta") req.onDelta?.(ev.delta);
      }
      const message = await stream.result();
      if (message.stopReason === "error" && !req.signal?.aborted) {
        const msg = message.errorMessage ?? "chamada ao modelo falhou";
        const c = classifyErrorMessage(msg);
        throw new ProviderError(c.kind, `${this.name}: ${msg}`, { provider: this.name, status: c.status, usage: this.cobrado(req.model, message.usage, parcial?.usage) });
      }
      return { message, usage: this.usage(message.usage, req.model) };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if (req.signal?.aborted) {
        const message = { role: "assistant", content: [], api: model.api, provider: model.provider, model: model.id, stopReason: "aborted", timestamp: Date.now(),
          usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } } as AssistantMessage;
        return { message, usage: this.usage(parcial?.usage, req.model) };
      }
      const message = err instanceof Error ? err.message : String(err);
      const c = classifyErrorMessage(message);
      throw new ProviderError(c.kind, `${this.name}: ${message}`, { provider: this.name, status: c.status, usage: this.cobrado(req.model, parcial?.usage), cause: err });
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
    let parcial: AssistantMessage | undefined;
    try {
      const stream = this.models.streamSimple(model, context, options);
      for await (const ev of stream) {
        if ("partial" in ev) parcial = ev.partial;
        if (ev.type === "text_delta") {
          text += ev.delta;
          req.onDelta?.(ev.delta);
        }
      }
      msg = await stream.result();
    } catch (err) {
      const usage = this.cobrado(req.model, parcial?.usage);
      if (req.signal?.aborted) throw new ProviderAbortError(text, usage);
      const message = err instanceof Error ? err.message : String(err);
      const c = classifyErrorMessage(message);
      throw new ProviderError(c.kind, `${this.name}: ${message}`, { provider: this.name, status: c.status, usage, cause: err });
    }
    if (msg.stopReason === "aborted" || req.signal?.aborted) throw new ProviderAbortError(text, this.usage(msg.usage, req.model));
    if (msg.stopReason === "error") {
      const message = msg.errorMessage ?? "chamada ao modelo falhou";
      const c = classifyErrorMessage(message);
      throw new ProviderError(c.kind, `${this.name}: ${message}`, { provider: this.name, status: c.status, usage: this.cobrado(req.model, msg.usage, parcial?.usage) });
    }
    return { text, model: req.model, usage: this.usage(msg.usage, req.model) };
  }
}

/** Teto padrão de tokens de uma resposta: cabe um arquivo grande ou uma chamada de ferramenta longa, sem reservar o contexto inteiro. */
export const TETO_RESPOSTA = 32_000;

/** Exceção ao teto padrão: o Carbon em esforço alto gasta 32 mil só raciocinando, e o turno é pago e se perde. */
const TETO_DO_MODELO: Record<string, number | undefined> = { "google/gemini-4-carbon": 65_536 };

/** Teto da resposta: o do perfil (`maxTokens`) quando definido; senão o padrão. Nunca passa do máximo do modelo. */
export function tetoDaResposta(doModelo: number | undefined, doPerfil: number | undefined): number {
  const pedido = doPerfil && doPerfil > 0 ? doPerfil : TETO_RESPOSTA;
  return doModelo && doModelo > 0 ? Math.min(pedido, doModelo) : pedido;
}
