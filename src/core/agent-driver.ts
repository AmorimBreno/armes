import { randomUUID } from "node:crypto";
import {
  createModels,
  fauxAssistantMessage,
  fauxProvider,
  type AssistantMessage,
  type Context,
  type FauxContentBlock,
} from "@earendil-works/pi-ai";
import type { TurnDriver, TurnUsage } from "../agent/loop.js";

/**
 * Motoristas de turno (`TurnDriver`) para o agente com ferramentas sem chave de API: o provedor falso do
 * pi-ai com um roteiro determinístico (modo demo e testes). O modo live usa `PiProvider.turn` (ver llm.ts).
 */

/** O que o roteiro devolve num turno: texto, blocos (texto e chamadas de ferramenta) ou a mensagem pronta. */
export type ScriptReply = string | FauxContentBlock | FauxContentBlock[] | AssistantMessage;
/** Roteiro: recebe o contexto do pedido (histórico com os resultados das ferramentas) e o número do turno. */
export type TurnScript = (ctx: Context, turn: number) => ScriptReply | Promise<ScriptReply>;

export interface FauxDriverOptions {
  /** id do modelo exibido (o do nível na config) */
  model: string;
  /** US$ por milhão de tokens (demoPricing do nível); cache: leitura 0,1x e escrita 1,25x a entrada */
  price: { input: number; output: number };
  /** velocidade simulada do streaming (padrão `ritmoDoDemo`; 0 = sem atraso) */
  tokensPerSecond?: number;
}

/** Tokens por segundo do modo demo, lido a cada uso. `ARMES_DEMO_RITMO=0` tira a espera, para os testes que passam pelo app inteiro. */
export const ritmoDoDemo = (): number => Number(process.env.ARMES_DEMO_RITMO ?? 90);

const est = (chars: number) => Math.ceil(chars / 4);
const textOf = (m: AssistantMessage) => m.content.map((c) => (c.type === "text" ? c.text : "")).join("");

/** Custo de um turno simulado com os preços do nível (cache como na Anthropic: leitura 0,1x, escrita 1,25x). */
export function demoTurnCost(u: Omit<TurnUsage, "costUsd">, price: FauxDriverOptions["price"]): number {
  return (u.input * price.input + u.cacheWrite * price.input * 1.25 + u.cacheRead * price.input * 0.1 + u.output * price.output) / 1e6;
}

/**
 * Motorista com o provedor falso do pi-ai: cada turno pede ao roteiro a próxima resposta. Tem a própria
 * instância do provedor (não disputa a fila de respostas do `Llm`) e um `sessionId` próprio, então o pi-ai
 * simula o cache de prompt (leitura do prefixo repetido, escrita do resto).
 */
export function fauxDriver(script: TurnScript, o: FauxDriverOptions): TurnDriver {
  const id = `armes-tools/${o.model}`;
  const faux = fauxProvider({ provider: "armes-tools", tokensPerSecond: o.tokensPerSecond ?? ritmoDoDemo(), models: [{ id, name: o.model, reasoning: false }] });
  const models = createModels();
  models.setProvider(faux.provider);
  const model = faux.getModel(id)!;
  const sessionId = randomUUID();
  let turn = 0;
  return {
    model: o.model,
    async turn(ctx, t) {
      const n = turn++;
      faux.setResponses([
        async () => {
          // o roteiro vê o contexto inteiro do pedido (inclusive as ferramentas oferecidas)
          const r = await script(ctx, n);
          return typeof r === "object" && r !== null && "role" in r ? r : fauxAssistantMessage(r as string | FauxContentBlock | FauxContentBlock[]);
        },
      ]);
      const stream = models.streamSimple(model, ctx, { signal: t.signal, sessionId, cacheRetention: "short" });
      for await (const ev of stream) {
        t.onActivity?.();
        if (ev.type === "text_delta") t.onDelta?.(ev.delta);
      }
      const message = await stream.result();
      const u = message.usage;
      const aborted = message.stopReason === "aborted";
      const base = { input: u.input, output: aborted ? est(textOf(message).length) : u.output, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite };
      const usage: TurnUsage = { ...base, costUsd: demoTurnCost(base, o.price), ...(aborted ? { estimated: true } : {}) };
      return { message, usage };
    },
  };
}

/** Roteiro fixo, um passo por turno (testes): o último passo se repete se o agente pedir mais turnos. */
export function scriptDriver(steps: (ScriptReply | TurnScript)[], o: Partial<FauxDriverOptions> = {}): TurnDriver {
  return fauxDriver(
    (ctx, n) => {
      const s = steps[Math.min(n, steps.length - 1)];
      return typeof s === "function" ? (s as TurnScript)(ctx, n) : s;
    },
    { model: o.model ?? "roteiro", price: o.price ?? { input: 1, output: 5 }, tokensPerSecond: o.tokensPerSecond ?? 0 },
  );
}

/** Texto do último resultado de ferramenta no contexto (o roteiro decide o próximo passo a partir dele). */
export function lastToolResult(ctx: Context): string | undefined {
  const m = ctx.messages[ctx.messages.length - 1];
  return m?.role === "toolResult" ? m.content.map((c) => (c.type === "text" ? c.text : "")).join("") : undefined;
}
