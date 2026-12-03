import type { TokenUse } from "./pricing.js";

export interface ToolUse { id: string; name: string; args: Record<string, unknown> }
export interface ToolResult { id: string; tool: string; content: string; pinned?: boolean; pruned?: boolean }
export interface Msg {
  role: "user" | "assistant";
  text?: string;
  toolUse?: ToolUse;
  result?: ToolResult;
  /** mensagem de resumo produzida pela compactação */
  summary?: boolean;
  /** índice do turno do agente em que a mensagem nasceu */
  turn: number;
}

/** Um passo do roteiro determinístico do agente simulado. */
export interface Step {
  say: string;
  tool: { name: string; args: Record<string, unknown> };
  /** fatos (trechos de texto) que o passo precisa ter no contexto; se faltarem o agente tem de reler a fonte */
  needs?: string[];
  /** passo só possível carregando esta skill (carregamento sob demanda) */
  skill?: string;
  phase?: "explore" | "work";
}

export interface Scenario {
  name: string;
  title: string;
  /** diretório que contém o espaço de trabalho inicial (copiado para uma pasta temporária) */
  workspace: string;
  task: string;
  steps: Step[];
  /** como recuperar cada fato perdido: qual leitura refaz */
  needSource: Record<string, { name: string; args: Record<string, unknown> }>;
  /** tarefa do verificador (bench/verify.mjs) para checar o resultado final do roteiro, se houver */
  verifyTask?: "basic" | "medium";
  /** roteiro que deveria ser interrompido pelas regras de parada */
  stuck?: boolean;
}

export interface Layers {
  /** usa cache de prompt do provedor (cache_control) */
  cache: boolean;
  /** ordem estável: ferramentas e prompt fixos primeiro, bloco dinâmico (hora, estado) no fim da última mensagem */
  stablePrefix: boolean;
  /** trunca saídas de ferramentas maiores que maxChars (cabeça + cauda) */
  truncate?: { maxChars: number };
  /** poda resultados antigos de ferramentas */
  prune?: { keep: number; mode: "perTurn" | "batch"; batchTokens: number };
  /** não poda nem compacta resultados fixados (ex.: a especificação lida) */
  pin: boolean;
  /** compacta o histórico em resumo quando passa do gatilho */
  compact?: { trigger: number; keepRecent: number; /** turnos mínimos entre compactações (histerese) */ cooldown?: number };
  /** ferramentas e skills carregadas sob demanda */
  lazy: boolean;
  /** passos de exploração rodam em subagente de contexto isolado que devolve resumo */
  subagents?: { tier: "same" | "haiku" };
  /** regras de parada */
  stop?: { maxTurns: number; maxUsd: number; repeatWindow: number };
}

export interface SessionMetrics {
  turns: number;
  toolCalls: number;
  use: TokenUse;
  /** custo do agente principal por nível de preço (US$) */
  costUsd: { opus: number; sonnet: number; haiku: number };
  /** custo extra de resumos e subagentes (US$ em preço haiku) e tokens dele */
  sideUse: TokenUse;
  sideCostUsd: number;
  peakRequestTokens: number;
  finalRequestTokens: number;
  recallFailures: number;
  recoveryTurns: number;
  compactions: number;
  prunedResults: number;
  truncatedResults: number;
  stopReason?: string;
  layerOverheadMs: number;
  toolMs: number;
  verifyScore?: number;
  verifyFailures?: string[];
}
