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
    const stream = this.models.streamSimple(model, context, { reasoning, signal: call.signal });
    let text = "";
    for await (const ev of stream) {
      if (ev.type === "text_delta") {
        text += ev.delta;
        call.onDelta?.(ev.delta);
      }
    }
    const msg = await stream.result();
    if (msg.stopReason === "error" || msg.stopReason === "aborted") {
      throw new Error(msg.errorMessage ?? `chamada ao modelo falhou (${msg.stopReason})`);
    }
    const u = msg.usage;
    const p = this.cfg.demoPricing[call.tier];
    // Se o provedor não informa custo (ou no demo), estima pelos preços da config.
    const costUsd = u.cost.total > 0 ? u.cost.total : (u.input * p.input + u.output * p.output) / 1e6;
    return {
      text,
      model: this.cfg.tiers[call.tier].model,
      usage: { input: u.input, output: u.output, costUsd },
    };
  }
}
