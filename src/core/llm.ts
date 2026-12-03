import {
  createModels,
  fauxAssistantMessage,
  fauxProvider,
  type Context,
  type Model,
} from "@earendil-works/pi-ai";
import { openrouterProvider } from "@earendil-works/pi-ai/providers/openrouter";
import { demoReply, type DemoFacts } from "./demo.js";
import type { ArmesConfig, Tier, Usage } from "./types.js";

export interface LlmCall {
  agent: string;
  tier: Tier;
  system: string;
  prompt: string;
  /** Só o modo demo usa estes dois campos. */
  demoTask?: string;
  demoFacts?: DemoFacts;
  onDelta?: (text: string) => void;
  signal?: AbortSignal;
}

export interface LlmResult {
  text: string;
  model: string;
  usage: Usage;
}

/** A chamada foi interrompida (botão Parar). Leva o que já foi produzido e o custo contabilizado. */
export class LlmAbortError extends Error {
  constructor(public partial: LlmResult) {
    super("chamada interrompida pelo usuário");
    this.name = "LlmAbortError";
  }
}

const estTokens = (chars: number) => Math.ceil(chars / 4);

export class Llm {
  readonly mode: "demo" | "live";
  private models = createModels();
  private faux?: ReturnType<typeof fauxProvider>;

  constructor(private cfg: ArmesConfig, mode?: "demo" | "live") {
    this.mode = mode ?? (process.env.ARMES_MODE as "demo" | "live" | undefined) ?? (process.env.OPENROUTER_API_KEY ? "live" : "demo");
    if (this.mode === "live") {
      if (!process.env.OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY não definida (use ARMES_MODE=demo para simular)");
      this.models.setProvider(openrouterProvider());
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

  /** Id do modelo que o Commander escolhe para o nível (como aparece na UI). */
  modelFor(tier: Tier): string {
    return this.cfg.tiers[tier].model;
  }

  private resolve(tier: Tier): Model<any> {
    const id = this.cfg.tiers[tier].model;
    const m =
      this.mode === "live" ? this.models.getModel("openrouter", id) : this.faux!.getModel(`demo/${id}`);
    if (!m) throw new Error(`Modelo "${id}" (nível ${tier}) não existe no catálogo do provedor`);
    return m;
  }

  /**
   * Tokens e custo de uma chamada. Usa o que o provedor informou; se faltar (típico quando a
   * chamada é interrompida, pois o provedor só manda o uso no fim), estima por caracteres
   * (~4 por token) e pelos preços da config, e marca `estimated`.
   */
  private usageOf(call: LlmCall, u: { input: number; output: number; cost: { total: number } }, text: string): Usage {
    const p = this.cfg.demoPricing[call.tier];
    let { input, output } = u;
    let estimated = false;
    if (input + output === 0) {
      input = estTokens(call.system.length + call.prompt.length);
      output = estTokens(text.length);
      estimated = true;
    }
    let costUsd = u.cost.total;
    if (!(costUsd > 0) || estimated) {
      costUsd = (input * p.input + output * p.output) / 1e6;
      if (this.mode === "live") estimated = true;
    }
    return { input, output, costUsd, ...(estimated ? { estimated: true } : {}) };
  }

  async run(call: LlmCall): Promise<LlmResult> {
    const model = this.resolve(call.tier);
    const context: Context = {
      systemPrompt: call.system,
      messages: [{ role: "user", content: call.prompt, timestamp: Date.now() }],
    };
    if (this.faux) {
      this.faux.setResponses([fauxAssistantMessage(demoReply(call.agent, call.demoTask ?? call.prompt, call.demoFacts))]);
    }
    const reasoning = model.reasoning ? this.cfg.tiers[call.tier].reasoning : undefined;
    const modelId = this.cfg.tiers[call.tier].model;
    const aborted = (text: string, u?: { input: number; output: number; cost: { total: number } }) =>
      new LlmAbortError({ text, model: modelId, usage: this.usageOf(call, u ?? { input: 0, output: 0, cost: { total: 0 } }, text) });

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
    return { text, model: modelId, usage: this.usageOf(call, msg.usage, text) };
  }
}
