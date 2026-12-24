import {
  createModels,
  fauxAssistantMessage,
  fauxProvider,
  type Context,
  type Model,
} from "@earendil-works/pi-ai";
import type { TurnDriver } from "../agent/loop.js";
import { fauxDriver } from "./agent-driver.js";
import { demoReply, demoToolTurn, type DemoFacts } from "./demo.js";
import type { ArmesConfig, Role, Tier, Usage } from "./types.js";
import {
  buildChain,
  chainNames,
  inferRole,
  keyEnvOf,
  profileReady,
  profilesOf,
  ProviderAbortError,
  type AttemptLog,
  type BuildOptions,
  type ProviderChain,
  type ProviderUsage,
} from "../providers/index.js";
import { basePriceTable, costFromPrice, lookupPrice, mergePriceTable, type PriceTable } from "../providers/pricing.js";

export interface LlmCall {
  agent: string;
  tier: Tier;
  /** Papel do agente; se ausente, é inferido do nome (`Planner` -> planner). Pode sobrescrever o nível. */
  role?: Role;
  system: string;
  prompt: string;
  /** imagens que o usuário colou no chat (vão junto do prompt a modelos com visão) */
  images?: { data: string; mimeType: string }[];
  /** Só o modo demo usa estes dois campos. */
  demoTask?: string;
  demoFacts?: DemoFacts;
  onDelta?: (text: string) => void;
  signal?: AbortSignal;
  /** chave de afinidade de roteamento/cache (ECON-04) */
  afinidade?: string;
}

export interface LlmResult {
  text: string;
  model: string;
  /** `input` = tokens de prompt (sem cache + leitura de cache + escrita de cache). */
  usage: Usage;
  /** Perfil que respondeu (modo live). */
  provider?: string;
  /** Detalhe do provedor: tokens separados por tipo de cache e origem do custo. */
  tokens?: ProviderUsage;
  /** Tentativas, novas tentativas e fallbacks desta chamada. */
  attempts?: AttemptLog[];
}

/** A chamada foi interrompida (botão Parar). Leva o que já foi produzido e o custo contabilizado. */
export class LlmAbortError extends Error {
  constructor(public partial: LlmResult) {
    super("chamada interrompida pelo usuário");
    this.name = "LlmAbortError";
  }
}

export interface LlmOptions extends BuildOptions {}

/** Pedido de um motorista de turnos para um agente com ferramentas (L1). */
export interface AgentDriverSpec {
  agent: string;
  tier: Tier;
  role?: Role;
  /** ferramentas oferecidas ao agente (o roteiro do modo demo depende delas) */
  tools: string[];
  /** só o modo demo */
  demoTask?: string;
  demoFacts?: DemoFacts;
  /** chave de afinidade de roteamento/cache (ECON-04) */
  afinidade?: string;
  /** troca o modelo que a cadeia resolveria (escolha do usuário no chat simples); mesmo perfil de provedor */
  modelo?: string;
  /** troca o esforço de raciocínio do nível (só vale em modelos que raciocinam) */
  reasoning?: "minimal" | "low" | "medium" | "high";
}

const estTokens = (chars: number) => Math.ceil(chars / 4);

/**
 * Modo padrão: `ARMES_MODE` manda; sem ele, live só quando o perfil principal exige chave e a chave está no
 * ambiente (perfis sem chave, como claude-cli e Ollama, pedem `ARMES_MODE=live` explícito).
 */
function defaultMode(cfg: ArmesConfig, env: NodeJS.ProcessEnv): "demo" | "live" {
  const fromEnv = env.ARMES_MODE as "demo" | "live" | undefined;
  if (fromEnv) return fromEnv;
  const main = profilesOf(cfg)[cfg.provider];
  return main && keyEnvOf(main) && profileReady(main, env) ? "live" : "demo";
}

export class Llm {
  readonly mode: "demo" | "live";
  private models = createModels();
  private faux?: ReturnType<typeof fauxProvider>;
  private chain?: ProviderChain;
  private prices: PriceTable;

  constructor(private cfg: ArmesConfig, mode?: "demo" | "live", opts: LlmOptions = {}) {
    const env = opts.env ?? process.env;
    this.mode = mode ?? defaultMode(cfg, env);
    this.prices = opts.prices ?? mergePriceTable(basePriceTable(), cfg.pricing);
    if (this.mode === "live") {
      const profiles = profilesOf(cfg);
      const names = chainNames(cfg);
      const ready = names.filter((n) => opts.overrides?.[n] || (profiles[n] && profileReady(profiles[n], env)));
      if (ready.length === 0) {
        const missing = names.map((n) => (profiles[n] ? keyEnvOf(profiles[n]) : undefined)).filter(Boolean).join(" ou ");
        throw new Error(`${missing || "chave do provedor"} não definida (use ARMES_MODE=demo para simular)`);
      }
      this.chain = buildChain(cfg, { ...opts, env, prices: this.prices });
    } else {
      this.faux = fauxProvider({
        provider: "demo",
        tokensPerSecond: 90,
        models: (["heavy", "medium", "light"] as Tier[]).map((t) => ({
          id: `demo/${cfg.tiers[t].model}`,
          name: cfg.tiers[t].model,
          reasoning: false,
          cost: { input: cfg.demoPricing[t].input, output: cfg.demoPricing[t].output, cacheRead: 0, cacheWrite: 0 },
        })),
      });
      this.models.setProvider(this.faux.provider);
    }
  }

  /** Perfis da cadeia (principal primeiro). Vazio no modo demo. */
  get providers(): string[] {
    return this.chain?.names ?? [];
  }

  /** Nível efetivo no modo demo: o papel pode sobrescrever o nível (bloco `roles` da config). */
  private demoTier(tier: Tier, role?: Role): Tier {
    return (role && this.cfg.roles?.[role]) || tier;
  }

  /** Id do modelo que o Commander escolhe para o nível (como aparece na UI). */
  modelFor(tier: Tier, role?: Role): string {
    if (this.chain) return this.chain.preview(tier, role)?.resolved.model ?? this.cfg.tiers[tier].model;
    return this.cfg.tiers[this.demoTier(tier, role)].model;
  }

  private resolveDemo(tier: Tier): Model<any> {
    const id = this.cfg.tiers[tier].model;
    const m = this.faux!.getModel(`demo/${id}`);
    if (!m) throw new Error(`Modelo "${id}" (nível ${tier}) não existe no catálogo do provedor`);
    return m;
  }

  /** Preço para estimar quando o provedor não conta tokens ou custo: tabela, senão demoPricing do nível. */
  private estimateCost(tier: Tier, input: number, output: number, provider?: string, model?: string): number {
    const profile = provider ? profilesOf(this.cfg)[provider] : undefined;
    const hit = model && lookupPrice(this.prices, [`${provider}/${model}`, `${profile?.type}/${model}`]);
    if (hit) return costFromPrice({ input, output, cacheRead: 0, cacheWrite: 0 }, hit.price);
    const p = this.cfg.demoPricing[tier];
    return (input * p.input + output * p.output) / 1e6;
  }

  /**
   * Tokens e custo de uma chamada demo. Usa o que o provedor informou; se faltar (típico quando a
   * chamada é interrompida, pois o provedor só manda o uso no fim), estima por caracteres
   * (~4 por token) e pelos preços da config, e marca `estimated`.
   */
  private usageOf(call: LlmCall, tier: Tier, u: { input: number; output: number; cost: { total: number } }, text: string): Usage {
    let { input, output } = u;
    let estimated = false;
    if (input + output === 0) {
      input = estTokens(call.system.length + call.prompt.length);
      output = estTokens(text.length);
      estimated = true;
    }
    let costUsd = u.cost.total;
    if (!(costUsd > 0) || estimated) costUsd = this.estimateCost(tier, input, output);
    return { input, output, costUsd, ...(estimated ? { estimated: true } : {}) };
  }

  /** Converte o uso do provedor no `Usage` do núcleo, estimando o que faltar. */
  private liveUsage(call: LlmCall, u: ProviderUsage | undefined, text: string, provider?: string, model?: string): Usage {
    let input = u ? u.input + u.cacheRead + u.cacheWrite : 0;
    let output = u?.output ?? 0;
    let estimated = !u || u.costSource === "estimated";
    if (input + output === 0) {
      input = estTokens(call.system.length + call.prompt.length);
      output = estTokens(text.length);
      estimated = true;
    }
    let costUsd = u?.costUsd ?? 0;
    const trusted = u && (u.costSource === "provider" || u.costSource === "table");
    if (estimated || (!trusted && !(costUsd > 0))) {
      costUsd = this.estimateCost(call.tier, input, output, provider, model);
      estimated = true;
    }
    const costSource = estimated ? "estimated" : u!.costSource;
    return { input, output, costUsd, costSource, ...(costSource === "provider" ? { providerUsd: costUsd } : {}), ...(estimated ? { estimated: true } : {}) };
  }

  /**
   * Motorista de turnos para o loop com ferramentas (L1). Demo: provedor falso com o roteiro determinístico de
   * `demoToolTurn` (custo pelos preços demo do nível, cache simulado pelo pi-ai). Live: o primeiro perfil da
   * cadeia com modelo para o papel/nível, se ele tiver `turn` (pi-ai: openrouter, anthropic, openai-compatible,
   * ollama); sem novas tentativas nem fallback no meio do loop. claude-cli ainda não roda ferramentas no app.
   */
  agentDriver(spec: AgentDriverSpec): TurnDriver {
    const role = spec.role ?? inferRole(spec.agent);
    if (!this.chain) {
      const tier = this.demoTier(spec.tier, role);
      return fauxDriver((ctx) => demoToolTurn(spec.agent, spec.demoTask ?? "", spec.tools, ctx, spec.demoFacts), {
        model: this.cfg.tiers[tier].model,
        price: this.cfg.demoPricing[tier],
      });
    }
    const e = this.chain.entry(spec.tier, role);
    if (!e) throw new Error(`nenhum perfil da cadeia tem modelo para ${role ?? spec.tier}`);
    const turn = e.provider.turn?.bind(e.provider);
    if (!turn)
      throw new Error(`o perfil ${e.provider.name} (${e.provider.type}) não roda agentes com ferramentas no app; use openrouter, anthropic, openai-compatible ou ollama`);
    const model = spec.modelo ?? e.resolved.model;
    const reasoning = spec.reasoning ?? e.resolved.reasoning;
    const provider = e.provider.name;
    return {
      model,
      turn: async (ctx, t) => {
        const r = await turn({ model, reasoning, context: ctx, ...(spec.afinidade ? { afinidade: spec.afinidade } : {}), signal: t.signal, onDelta: t.onDelta, onActivity: t.onActivity });
        const u = r.usage;
        let usage = { input: u.input, output: u.output, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite, costUsd: u.costUsd, estimated: u.costSource === "estimated" };
        if (u.input + u.output + u.cacheRead + u.cacheWrite === 0) {
          // turno cortado antes do provedor contar: estima pelo tamanho do pedido e do que já tinha chegado
          const input = estTokens(JSON.stringify(ctx).length);
          const output = estTokens(r.message.content.map((c) => (c.type === "text" ? c.text : "")).join("").length);
          usage = { input, output, cacheRead: 0, cacheWrite: 0, costUsd: this.estimateCost(spec.tier, input, output, provider, model), estimated: true };
        }
        return { message: r.message, usage: { ...usage, estimated: usage.estimated || undefined, costSource: usage.estimated ? "estimated" : u.costSource } };
      },
    };
  }

  async run(call: LlmCall): Promise<LlmResult> {
    const role = call.role ?? inferRole(call.agent);
    return this.chain ? this.runLive(call, role) : this.runDemo(call, this.demoTier(call.tier, role));
  }

  private async runLive(call: LlmCall, role?: Role): Promise<LlmResult> {
    const chain = this.chain!;
    try {
      const r = await chain.generate({ tier: call.tier, role, system: call.system, prompt: call.prompt, ...(call.images?.length ? { images: call.images } : {}), ...(call.afinidade ? { afinidade: call.afinidade } : {}), signal: call.signal, onDelta: call.onDelta });
      return {
        text: r.text,
        model: r.model,
        provider: r.provider,
        tokens: r.usage,
        attempts: r.attempts,
        usage: this.liveUsage(call, r.usage, r.text, r.provider, r.resolved.model),
      };
    } catch (err) {
      if (err instanceof ProviderAbortError || call.signal?.aborted) {
        const partial = err instanceof ProviderAbortError ? err.partialText : "";
        const preview = chain.preview(call.tier, role);
        const model = preview?.resolved.model ?? this.cfg.tiers[call.tier].model;
        const usage = this.liveUsage(call, err instanceof ProviderAbortError ? err.usage : undefined, partial, preview?.provider, model);
        throw new LlmAbortError({ text: partial, model, usage, provider: preview?.provider });
      }
      throw err;
    }
  }

  private async runDemo(call: LlmCall, tier: Tier): Promise<LlmResult> {
    const model = this.resolveDemo(tier);
    const context: Context = {
      systemPrompt: call.system,
      messages: [{ role: "user", content: call.prompt, timestamp: Date.now() }],
    };
    this.faux!.setResponses([fauxAssistantMessage(demoReply(call.agent, call.demoTask ?? call.prompt, call.demoFacts))]);
    const reasoning = model.reasoning ? this.cfg.tiers[tier].reasoning : undefined;
    const modelId = this.cfg.tiers[tier].model;
    const aborted = (text: string, u?: { input: number; output: number; cost: { total: number } }) =>
      new LlmAbortError({ text, model: modelId, usage: this.usageOf(call, tier, u ?? { input: 0, output: 0, cost: { total: 0 } }, text) });

    let text = "";
    let msg;
    try {
      const stream = this.models.streamSimple(model, context, { reasoning, signal: call.signal });
      for await (const ev of stream) {
        if (ev.type === "text_delta") {
          text += ev.delta;
          call.onDelta?.(ev.delta);
        }
      }
      msg = await stream.result();
    } catch (err) {
      if (call.signal?.aborted) throw aborted(text);
      throw err;
    }
    if (msg.stopReason === "aborted" || call.signal?.aborted) throw aborted(text, msg.usage);
    if (msg.stopReason === "error") throw new Error(msg.errorMessage ?? `chamada ao modelo falhou (${msg.stopReason})`);
    return { text, model: modelId, usage: this.usageOf(call, tier, msg.usage, text) };
  }
}
