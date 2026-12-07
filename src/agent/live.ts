import { type AssistantMessage, type Context, type Model, type Tool } from "@earendil-works/pi-ai";
import { runAgentLoop, type TurnDriver } from "./loop.js";
import { dynamicBlock } from "./prefix.js";
import { Workspace } from "./tools.js";

/**
 * Agente de verdade (loop gather-act-verify) sobre o pi-ai: ferramentas reais, camadas de contexto reais e
 * uso de tokens/custo informado pelo PROVEDOR. Usado por bench/run-live.ts com OPENROUTER_API_KEY.
 * Sem chave, o mesmo código roda contra o provedor falso do pi-ai (teste do loop, sem números de modelo).
 * O loop em si está em loop.ts (`runAgentLoop`), compartilhado com o app (nós `task` com `tools`, L1).
 */
export interface LiveOptions {
  system: string;
  task: string;
  maxTurns: number;
  maxUsd: number;
  repeatWindow: number;
  /** trunca saídas de bash maiores que isto (caracteres); 0 = desliga */
  truncateChars: number;
  /** poda resultados de ferramentas mais velhos que N turnos quando o contexto passa de pruneAboveTokens; 0 = desliga */
  pruneKeep: number;
  pruneAboveTokens: number;
  /** coloca o bloco dinâmico no fim (estável para cache) em vez de no início do sistema */
  stablePrefix: boolean;
  reasoning?: "minimal" | "low" | "medium" | "high";
  /** ver AgentLoopOptions.verifyBeforeStop */
  verifyBeforeStop?: number;
  /** ver AgentLoopOptions.requireOwnCheck */
  requireOwnCheck?: number;
  /** ver AgentLoopOptions.showBudget */
  showBudget?: boolean;
  /** descrições de ferramenta com regras de uso (como o Claude Code) */
  richTools?: boolean;
  /** ver AgentLoopOptions.maxRetries e retryBaseMs */
  maxRetries?: number;
  retryBaseMs?: number;
}

export const TOOLS: Tool[] = [
  { name: "read_file", description: "Lê um arquivo de texto.", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "write_file", description: "Grava (cria ou sobrescreve) um arquivo.", parameters: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] } },
  { name: "edit_file", description: "Substitui um trecho único de um arquivo.", parameters: { type: "object", properties: { path: { type: "string" }, old: { type: "string" }, new: { type: "string" } }, required: ["path", "old", "new"] } },
  { name: "list_dir", description: "Lista um diretório.", parameters: { type: "object", properties: { path: { type: "string" } } } },
  { name: "bash", description: "Executa um comando no espaço de trabalho.", parameters: { type: "object", properties: { command: { type: "string" } }, required: ["command"] } },
];

const RICH: Record<string, string> = {
  read_file: "Lê um arquivo de texto. Leia um arquivo antes de editá-lo. Prefira ler vários arquivos de uma vez com `bash` (cat) no reconhecimento inicial.",
  write_file: "Grava (cria ou sobrescreve) um arquivo inteiro. Use para arquivos novos ou reescritas completas; para mudanças pequenas prefira edit_file. Não grave nos arquivos de teste visíveis.",
  edit_file: "Substitui um trecho de um arquivo. O trecho `old` precisa existir exatamente uma vez no arquivo (inclua contexto para torná-lo único); se falhar, leia o arquivo de novo antes de tentar outra vez.",
  list_dir: "Lista um diretório. Para ver a árvore inteira de uma vez, prefira `bash` com `find`.",
  bash: "Executa um comando no espaço de trabalho (bash). Use para rodar testes, scripts de verificação próprios (por exemplo em /tmp), conferir versões e inspecionar vários arquivos de uma vez. Encadeie comandos relacionados numa única chamada e leia a saída com atenção: uma falha pode estar escondida no meio dela.",
};
export const RICH_TOOLS: Tool[] = TOOLS.map((t) => ({ ...t, description: RICH[t.name] ?? t.description }));

export interface LiveResult {
  turns: number; toolCalls: number; input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number;
  stopReason: string; wallMs: number; prunedResults: number; truncatedResults: number;
  apiRetries: number; apiErrorCostUsd: number;
}

export interface Streamer {
  streamSimple(model: Model<any>, ctx: Context, opts?: Record<string, unknown>): AsyncIterable<unknown> & { result(): Promise<AssistantMessage> };
}

/** Adapta um `Streamer` do pi-ai (ou o falso dos testes) ao `TurnDriver` do loop. */
export function streamerDriver(models: Streamer, model: Model<any>, reasoning?: LiveOptions["reasoning"]): TurnDriver {
  return {
    model: model?.id ?? "?",
    async turn(ctx, t) {
      const stream = models.streamSimple(model, ctx, { reasoning, cacheRetention: "short", ...(t.signal ? { signal: t.signal } : {}) });
      for await (const ev of stream) if (t.onDelta && (ev as { type?: string }).type === "text_delta") t.onDelta((ev as { delta: string }).delta);
      const a = await stream.result();
      return { message: a, usage: { input: a.usage.input, output: a.usage.output, cacheRead: a.usage.cacheRead, cacheWrite: a.usage.cacheWrite, costUsd: a.usage.cost.total } };
    },
  };
}

/** Loop do bench: o mesmo `runAgentLoop` do app, com as ferramentas síncronas do Workspace e o bloco dinâmico sintético. */
export async function runLive(models: Streamer, model: Model<any>, ws: Workspace, o: LiveOptions): Promise<LiveResult> {
  const r = await runAgentLoop(
    streamerDriver(models, model, o.reasoning),
    {
      system: o.system, prompt: `Tarefa: ${o.task}`, tools: o.richTools ? RICH_TOOLS : TOOLS, maxTurns: o.maxTurns, maxUsd: o.maxUsd, repeatWindow: o.repeatWindow,
      truncateChars: o.truncateChars, pruneKeep: o.pruneKeep, pruneAboveTokens: o.pruneAboveTokens, stablePrefix: o.stablePrefix, dynamic: dynamicBlock, verifyBeforeStop: o.verifyBeforeStop, requireOwnCheck: o.requireOwnCheck, showBudget: o.showBudget,
      maxRetries: o.maxRetries, retryBaseMs: o.retryBaseMs,
    },
    { exec: async (c) => ws.exec(c.name, c.arguments as Record<string, unknown>) },
  );
  return {
    turns: r.turns, toolCalls: r.toolCalls, input: r.input, output: r.output, cacheRead: r.cacheRead, cacheWrite: r.cacheWrite, costUsd: r.costUsd,
    stopReason: r.stopReason, wallMs: r.wallMs, prunedResults: r.prunedResults, truncatedResults: r.truncatedResults,
    apiRetries: r.apiRetries, apiErrorCostUsd: r.apiErrorCostUsd,
  };
}
