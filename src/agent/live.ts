import { type AssistantMessage, type Context, type Model, type Tool } from "@earendil-works/pi-ai";
import { mkdirSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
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
  /** v17, paridade de ambiente: sem `<estado>`, cwd no sistema, pasta .scratch/, timeout_ms, replace_all, saída completa em arquivo, x-session-id */
  parity?: boolean;
  /** v18, ver AgentLoopOptions.verifyResult */
  verifyResult?: boolean;
  /** v19: antes de encerrar, um verificador de contexto limpo testa o código e devolve divergências ao agente (uma vez) */
  verifier?: boolean;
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

const EXTRA_PARAMS: Record<string, Record<string, unknown>> = {
  bash: { timeout_ms: { type: "number", description: "Tempo limite em ms (padrão 120000, máximo 600000)." } },
  edit_file: { replace_all: { type: "boolean", description: "Troca todas as ocorrências." } },
};
/** As mesmas ferramentas com os parâmetros novos e a pasta de rascunho no lugar de /tmp. */
const parityTools = (tools: Tool[]): Tool[] => tools.map((t) => {
  const p = t.parameters as unknown as { properties: Record<string, unknown> };
  return { ...t, description: t.description.replace("em /tmp", "em .scratch/"), parameters: { ...p, properties: { ...p.properties, ...EXTRA_PARAMS[t.name] } } as unknown as Tool["parameters"] };
});

const VERIFIER_SYSTEM = "Você é um verificador independente. Outra pessoa já implementou o enunciado no diretório atual. Não altere src/ nem test/. Escreva em .scratch/ testes próprios (casos de borda, propriedades e fuzz, comparando com um oráculo local ou uma versão por força bruta quando fizer sentido, e medindo o tempo em entradas grandes quando o enunciado citar limites) e rode. Não faça perguntas. Termine com `SEM DIVERGÊNCIAS` ou com `DIVERGÊNCIAS:` seguido de cada caso mínimo que reproduz o problema, o que o enunciado exige e o que o código fez.";

export interface LiveResult {
  turns: number; toolCalls: number; input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number;
  stopReason: string; wallMs: number; prunedResults: number; truncatedResults: number;
  verifierTurns?: number; verifierFound?: boolean | null;
  apiRetries: number; apiErrorCostUsd: number;
}

export interface Streamer {
  streamSimple(model: Model<any>, ctx: Context, opts?: Record<string, unknown>): AsyncIterable<unknown> & { result(): Promise<AssistantMessage> };
}

/** Adapta um `Streamer` do pi-ai (ou o falso dos testes) ao `TurnDriver` do loop. */
export function streamerDriver(models: Streamer, model: Model<any>, reasoning?: LiveOptions["reasoning"], sessionId?: string): TurnDriver {
  return {
    model: model?.id ?? "?",
    async turn(ctx, t) {
      const stream = models.streamSimple(model, ctx, { reasoning, cacheRetention: "short", ...(sessionId ? { sessionId } : {}), ...(t.signal ? { signal: t.signal } : {}) });
      for await (const ev of stream) if (t.onDelta && (ev as { type?: string }).type === "text_delta") t.onDelta((ev as { delta: string }).delta);
      const a = await stream.result();
      return { message: a, usage: { input: a.usage.input, output: a.usage.output, cacheRead: a.usage.cacheRead, cacheWrite: a.usage.cacheWrite, costUsd: a.usage.cost.total } };
    },
  };
}

/** Loop do bench: o mesmo `runAgentLoop` do app, com as ferramentas do Workspace. */
export async function runLive(models: Streamer, model: Model<any>, ws: Workspace, o: LiveOptions): Promise<LiveResult> {
  const base = o.richTools ? RICH_TOOLS : TOOLS;
  const tools = o.parity ? parityTools(base) : base;
  const env = o.parity ? `\n<ambiente>\ndiretório atual: ${ws.root.split("\\").join("/")}\nsistema: ${process.platform} (bash)\ndata: ${new Date().toISOString().slice(0, 10)}\n</ambiente>` : "";
  if (o.parity) mkdirSync(`${ws.root}/.scratch`, { recursive: true });
  let saved = 0;
  const spill = o.parity ? (out: string) => { const f = `.scratch/saida-${++saved}.txt`; mkdirSync(`${ws.root}/.scratch`, { recursive: true }); writeFileSync(`${ws.root}/${f}`, out); return f; } : undefined;
  const exec = (c: { name: string; arguments: unknown }) => ws.execAsync(c.name, c.arguments as Record<string, unknown>);
  const common = {
    tools, repeatWindow: o.repeatWindow, truncateChars: o.truncateChars, pruneKeep: o.pruneKeep, pruneAboveTokens: o.pruneAboveTokens,
    stablePrefix: o.stablePrefix, dynamic: o.parity ? undefined : dynamicBlock,
    maxRetries: o.maxRetries, retryBaseMs: o.retryBaseMs,
  };
  let verifier: { turns: number; toolCalls: number; input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number } | null = null;
  let verifierFound: boolean | null = null;
  const review = async () => {
    if (verifier) return null;
    const v = await runAgentLoop(
      streamerDriver(models, model, o.reasoning, o.parity ? randomUUID() : undefined),
      { ...common, system: VERIFIER_SYSTEM + env, prompt: `Enunciado:\n${o.task}`, maxTurns: 30, maxUsd: o.maxUsd },
      {
        spill,
        exec: async (c) => {
          const path = String((c.arguments as { path?: string }).path ?? "");
          if ((c.name === "write_file" || c.name === "edit_file") && !/(^|\/)\.scratch\//.test(path.split("\\").join("/"))) return "erro: o verificador só grava em .scratch/";
          return exec(c);
        },
      },
    );
    verifier = v;
    verifierFound = /DIVERGÊNCIAS:/.test(v.text);
    return verifierFound ? `Um verificador independente testou o código e encontrou o seguinte. Confira cada caso contra o enunciado, corrija o que proceder e rode os testes de novo.\n\n${v.text.slice(v.text.indexOf("DIVERGÊNCIAS:"), v.text.indexOf("DIVERGÊNCIAS:") + 6000)}` : null;
  };
  const r = await runAgentLoop(
    streamerDriver(models, model, o.reasoning, o.parity ? randomUUID() : undefined),
    {
      ...common, system: o.system + env, prompt: `Tarefa: ${o.task}`, maxTurns: o.maxTurns, maxUsd: o.maxUsd,
      verifyBeforeStop: o.verifyBeforeStop, verifyResult: o.verifyResult, requireOwnCheck: o.requireOwnCheck, showBudget: o.showBudget,
    },
    { exec, spill, ...(o.verifier ? { review } : {}) },
  );
  const v = verifier as null | LiveResult;
  const sum = (k: "turns" | "toolCalls" | "input" | "output" | "cacheRead" | "cacheWrite" | "costUsd") => r[k] + (v?.[k] ?? 0);
  return {
    turns: sum("turns"), toolCalls: sum("toolCalls"), input: sum("input"), output: sum("output"), cacheRead: sum("cacheRead"), cacheWrite: sum("cacheWrite"), costUsd: sum("costUsd"),
    stopReason: r.stopReason, wallMs: r.wallMs, prunedResults: r.prunedResults, truncatedResults: r.truncatedResults,
    ...(o.verifier ? { verifierTurns: v?.turns ?? 0, verifierFound } : {}),
    apiRetries: r.apiRetries + (v?.apiRetries ?? 0), apiErrorCostUsd: r.apiErrorCostUsd + (v?.apiErrorCostUsd ?? 0),
  };
}
