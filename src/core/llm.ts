import {
  createModels,
  fauxAssistantMessage,
  fauxProvider,
  type Context,
  type Model,
} from "@earendil-works/pi-ai";
import type { TurnDriver } from "../agent/loop.js";
import { fauxDriver, ritmoDoDemo } from "./agent-driver.js";
import { estimarTurno, LimiteMensalError, type ContaDoMes, type PrecoPorMilhao } from "./conta-mes.js";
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
  ProviderChainError,
  ProviderError,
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
  /** projeto a que o gasto pertence, na conta do mês */
  projeto?: string;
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

export interface LlmOptions extends BuildOptions {
  /** conta do mês: toda chamada paga é registrada nela; ausente = sem limite (CLI, bench, testes) */
  mes?: ContaDoMes;
}

/** De quem é o gasto na conta do mês. Com `reservaMes`, quem chama já reservou, e é ele quem garante o próximo turno. */
export interface DonoDoGasto {
  agente: string;
  projeto?: string;
  reservaMes?: string;
}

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
  /** projeto a que o gasto pertence, na conta do mês */
  projeto?: string;
  /** reserva do mês deste agente; ausente = o motorista reserva um turno por vez */
  reservaMes?: string;
}

const estTokens = (chars: number) => Math.ceil(chars / 4);
/** Tokens do pedido, por tamanho. Imagem conta ~1.500: pelo base64 dela, um turno parado com capturas custaria dólares que ninguém cobrou. */
const estPedido = (ctx: Context) => {
  let imagens = 0;
  const texto = JSON.stringify(ctx, (_k, v: unknown) => (v && typeof v === "object" && "type" in v && v.type === "image" ? (imagens++, null) : v));
  return estTokens(texto.length) + imagens * 1_500;
};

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
  private mes?: ContaDoMes;

  constructor(private cfg: ArmesConfig, mode?: "demo" | "live", opts: LlmOptions = {}) {
    const env = opts.env ?? process.env;
    this.mode = mode ?? defaultMode(cfg, env);
    this.prices = opts.prices ?? mergePriceTable(basePriceTable(), cfg.pricing);
    this.mes = opts.mes;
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
        tokensPerSecond: ritmoDoDemo(),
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

  /**
   * Converte o uso do provedor no `Usage` do núcleo, estimando o que faltar. `falhas` é o que as tentativas anteriores já
   * cobraram: `u.costUsd` já o traz, mas a estimativa troca o valor inteiro e precisa somar de novo.
   */
  private liveUsage(call: LlmCall, u: ProviderUsage | undefined, text: string, provider?: string, model?: string, falhas = 0): Usage {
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
      costUsd = this.estimateCost(call.tier, input, output, provider, model) + falhas;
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
    const dono: DonoDoGasto = { agente: spec.agent, projeto: spec.projeto, reservaMes: spec.reservaMes };
    if (!this.chain) {
      const tier = this.demoTier(spec.tier, role);
      const demo = fauxDriver((ctx) => demoToolTurn(spec.agent, spec.demoTask ?? "", spec.tools, ctx, spec.demoFacts), {
        model: this.cfg.tiers[tier].model,
        price: this.cfg.demoPricing[tier],
      });
      return this.contarNoMes(demo, dono);
    }
    const e = this.chain.entry(spec.tier, role);
    if (!e) throw new Error(`nenhum perfil da cadeia tem modelo para ${role ?? spec.tier}`);
    const turn = e.provider.turn?.bind(e.provider);
    if (!turn)
      throw new Error(`o perfil ${e.provider.name} (${e.provider.type}) não roda agentes com ferramentas no app; use openrouter, anthropic, openai-compatible ou ollama`);
    const model = spec.modelo ?? e.resolved.model;
    const reasoning = spec.reasoning ?? e.resolved.reasoning;
    const provider = e.provider.name;
    const vivo: TurnDriver = {
      model,
      turn: async (ctx, t) => {
        let texto = 0;
        let eventos = 0;
        const onDelta = (d: string) => {
          texto += d.length;
          t.onDelta?.(d);
        };
        const onActivity = () => {
          eventos++;
          t.onActivity?.();
        };
        const r = await turn({ model, reasoning, context: ctx, ...(spec.afinidade ? { afinidade: spec.afinidade } : {}), signal: t.signal, onDelta, onActivity }).catch((e: unknown) => {
          // Conexão que cai no meio chega sem contagem, e o que já saiu foi cobrado. Resposta vazia do pi-ai tem dois eventos
          // (abriu, falhou): mais que isso é texto, raciocínio ou chamada de ferramenta, a cerca de um token por evento.
          if (!(e instanceof ProviderError) || e.usage || (!texto && eventos <= 2)) throw e;
          const input = estPedido(ctx);
          const output = Math.max(estTokens(texto), eventos);
          const usage: ProviderUsage = { input, output, cacheRead: 0, cacheWrite: 0, costUsd: this.estimateCost(spec.tier, input, output, provider, model), costSource: "estimated" };
          throw new ProviderError(e.kind, e.message, { provider: e.provider, status: e.status, retryAfterMs: e.retryAfterMs, usage, cause: e });
        });
        const u = r.usage;
        let usage = { input: u.input, output: u.output, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite, costUsd: u.costUsd, estimated: u.costSource === "estimated" };
        if (u.input + u.output + u.cacheRead + u.cacheWrite === 0) {
          // turno cortado antes do provedor contar: estima pelo tamanho do pedido e do que já tinha chegado
          const input = estPedido(ctx);
          const output = estTokens(r.message.content.map((c) => (c.type === "text" ? c.text : "")).join("").length);
          usage = { input, output, cacheRead: 0, cacheWrite: 0, costUsd: this.estimateCost(spec.tier, input, output, provider, model), estimated: true };
        }
        return { message: r.message, usage: { ...usage, estimated: usage.estimated || undefined, costSource: usage.estimated ? "estimated" : u.costSource } };
      },
    };
    return this.contar(vivo, dono, provider);
  }

  /**
   * Embrulha um motorista que não veio de `agentDriver` (o roteiro demo da conversa) para os turnos dele entrarem na conta
   * do mês. O que `agentDriver` devolve já é contado: embrulhar de novo cobraria duas vezes.
   */
  contarNoMes(driver: TurnDriver, dono: DonoDoGasto): TurnDriver {
    return this.contar(driver, dono, this.cfg.provider);
  }

  private contar(driver: TurnDriver, dono: DonoDoGasto, provider: string): TurnDriver {
    const mes = this.mes;
    if (!mes) return driver;
    let ultimoUsd = 0;
    const lancar = (u: { costUsd: number; estimated?: boolean }, reserva: string) => {
      ultimoUsd = u.costUsd;
      this.lancar(mes, dono, driver.model, u, reserva);
    };
    return {
      get model() {
        return driver.model;
      },
      turn: async (ctx, t) => {
        const reserva = dono.reservaMes ?? this.reservarTurno(mes, dono, provider, driver.model, ultimoUsd);
        try {
          const r = await driver.turn(ctx, t).catch((e: unknown) => {
            // o provedor cobrou e falhou: o laço só recebe o erro, então é aqui que o valor não se perde
            if (e instanceof ProviderError && e.usage) lancar({ costUsd: e.usage.costUsd, estimated: e.usage.costSource === "estimated" }, reserva);
            throw e;
          });
          lancar(r.usage, reserva);
          return r;
        } finally {
          if (!dono.reservaMes) mes.soltar(reserva);
        }
      },
    };
  }

  /** Reserva um turno. Sem saldo no mês, a chamada nem sai. */
  private reservarTurno(mes: ContaDoMes, dono: DonoDoGasto, provider: string, model: string, ultimoUsd = 0): string {
    // vai junto o modo deste Llm: a chave pode ter entrado ou saído do app com ele ainda trabalhando
    const pedido = { usd: estimarTurno(this.precoDe(provider, model), ultimoUsd), agente: dono.agente, projeto: dono.projeto, simulado: this.mode === "demo" };
    const r = mes.reservar(pedido);
    if (!r.ok) throw new LimiteMensalError(r.motivo);
    return r.id;
  }

  private lancar(mes: ContaDoMes, dono: DonoDoGasto, modelo: string, u: { costUsd: number; estimated?: boolean }, reserva: string) {
    mes.registrar({ usd: u.costUsd, agente: dono.agente, modelo, projeto: dono.projeto, reserva, estimado: !!u.estimated, simulado: this.mode === "demo" });
  }

  private precoDe(provider: string, model: string): PrecoPorMilhao | undefined {
    const p = lookupPrice(this.prices, [`${provider}/${model}`, `${profilesOf(this.cfg)[provider]?.type}/${model}`])?.price;
    return p && { input: p.input, output: p.output, cacheRead: p.cacheRead ?? p.input, cacheWrite: p.cacheWrite ?? p.input };
  }

  async run(call: LlmCall): Promise<LlmResult> {
    const role = call.role ?? inferRole(call.agent);
    const rodar = (c: LlmCall) => (this.chain ? this.runLive(c, role) : this.runDemo(c, this.demoTier(c.tier, role)));
    const mes = this.mes;
    if (!mes) return rodar(call);
    const dono: DonoDoGasto = { agente: call.agent, projeto: call.projeto };
    const modelo = this.modelFor(call.tier, role);
    const reserva = this.reservarTurno(mes, dono, this.chain?.preview(call.tier, role)?.provider ?? this.cfg.provider, modelo);
    let saiu = 0;
    const onDelta = (d: string) => {
      saiu += d.length;
      call.onDelta?.(d);
    };
    try {
      const r = await rodar({ ...call, onDelta }).catch((e: unknown) => {
        if (e instanceof LlmAbortError) this.lancar(mes, dono, e.partial.model, e.partial.usage, reserva);
        else if (e instanceof ProviderChainError) {
          // caiu com o texto já saindo e sem contagem do provedor: foi cobrado, então entra estimado (a cadeia não repete depois disso)
          const estimated = saiu > 0 && !e.last?.usage;
          const ultima = e.attempts.at(-1);
          const semContagem = estimated ? this.estimateCost(call.tier, estTokens(call.system.length + call.prompt.length), estTokens(saiu), ultima?.provider, ultima?.model) : 0;
          const costUsd = e.failedCostUsd + semContagem;
          if (costUsd > 0) this.lancar(mes, dono, ultima?.model ?? modelo, { costUsd, estimated }, reserva);
        }
        throw e;
      });
      this.lancar(mes, dono, r.model, r.usage, reserva);
      return r;
    } finally {
      mes.soltar(reserva);
    }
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
        usage: this.liveUsage(call, r.usage, r.text, r.provider, r.resolved.model, r.failedCostUsd),
      };
    } catch (err) {
      if (err instanceof ProviderAbortError || call.signal?.aborted) {
        const partial = err instanceof ProviderAbortError ? err.partialText : "";
        const preview = chain.preview(call.tier, role);
        const model = preview?.resolved.model ?? this.cfg.tiers[call.tier].model;
        const usage = this.liveUsage(call, err instanceof ProviderAbortError ? err.usage : undefined, partial, preview?.provider, model, err instanceof ProviderChainError ? err.failedCostUsd : 0);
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
