export type Tier = "heavy" | "medium" | "light";
export type AgentStatus = "idle" | "running" | "waiting" | "done" | "error" | "stopped";
/** Papel do agente na execução (métricas de coordenação × execução, HANDOFF 4.6). */
export type Papel = "orquestrador" | "executor" | "revisor" | "junção";

export interface Usage {
  input: number;
  output: number;
  costUsd: number;
  /** true quando tokens ou custo foram estimados (ex.: chamada interrompida sem contagem do provedor). */
  estimated?: boolean;
}

export interface AgentInfo {
  id: string;
  runId: string;
  name: string;
  role: string;
  tier: Tier;
  model: string;
  status: AgentStatus;
  stepId?: string;
  output?: string;
  error?: string;
  usage: Usage;
  startedAt?: number;
  endedAt?: number;
  /** papel para as métricas de 4.6 (orquestrador, executor, revisor, junção) */
  papel?: Papel;
  /** ramo paralelo (`<nó parallel>/<ramo>`); ausente fora de ramos */
  ramo?: string;
}

export type RunStatus = "running" | "waiting_approval" | "done" | "stopped" | "interrupted" | "rejected" | "error";

export const FINAL_RUN: RunStatus[] = ["done", "stopped", "interrupted", "rejected", "error"];

export interface RunInfo {
  id: string;
  task: string;
  workflow: string;
  status: RunStatus;
  stopReason?: string;
  iterations: number;
  totalUsd: number;
  /** true se parte do custo é estimada. */
  costEstimated?: boolean;
  /** Tempo ativo (só o trabalho dos agentes; a espera pela aprovação não conta). */
  activeMs: number;
  startedAt: number;
  endedAt?: number;
}

export type ArmesEvent =
  | { type: "message"; id: string; role: "user" | "commander" | "system"; text: string; streaming?: boolean }
  | { type: "delta"; target: "message" | "agent"; id: string; text: string }
  | { type: "agent"; agent: AgentInfo }
  | { type: "run"; run: RunInfo }
  | { type: "conversation" }
  | { type: "chat"; usage: Usage; model: string }
  | {
      type: "approval";
      runId: string;
      stepId: string;
      message: string;
      content?: string;
      status: "pending" | "approved" | "revised" | "rejected";
    }
  | {
      /** ciclo de vida de um nó do grafo (T9); a UI atual ignora */
      type: "node";
      runId: string;
      nodeId: string;
      nodeType: string;
      status: "started" | "done" | "failed" | "waiting";
      ramo?: string;
      /** detalhe curto: rota escolhida, iteração do loop, ramos que falharam... */
      detail?: string;
    };

export type StoredEvent = ArmesEvent & { seq: number; ts: number };

export interface TierConfig {
  model: string;
  reasoning?: "minimal" | "low" | "medium" | "high";
}

export interface StopRules {
  maxIterations: number;
  maxUsd: number;
  maxSeconds: number;
  repeatWindow: number;
}

/** Papéis dos agentes. Um papel pode sobrescrever o nível pedido (ver `RoleOverride`). */
export type Role = "planner" | "implementer" | "reviewer" | "verifier" | "commander" | "judge";
export const ROLES: Role[] = ["planner", "implementer", "reviewer", "verifier", "commander", "judge"];

export type ProviderType = "openrouter" | "anthropic" | "openai-compatible" | "ollama" | "claude-cli";
export const PROVIDER_TYPES: ProviderType[] = ["openrouter", "anthropic", "openai-compatible", "ollama", "claude-cli"];

/** Sobrescrita por papel: `model` fixa o modelo; `tier` troca o nível pedido pelo chamador. */
export interface RoleOverride {
  tier?: Tier;
  model?: string;
  reasoning?: TierConfig["reasoning"];
}

/**
 * Perfil de provedor. Nunca guarda a chave: só o NOME da variável de ambiente (`apiKeyEnv`).
 * `tiers` ausente herda os `tiers` do topo da config.
 */
export interface ProviderProfile {
  type: ProviderType;
  apiKeyEnv?: string;
  baseUrl?: string;
  tiers?: Partial<Record<Tier, TierConfig>>;
  roles?: Partial<Record<Role, RoleOverride>>;
  /** Anthropic direto: retenção do cache de prompt (none, short = 5 min, long = 1 h). */
  cache?: "none" | "short" | "long";
  /** Anthropic direto: onde pôr `cache_control` (só no system, ou no system e no prompt). */
  cacheBreakpoints?: "system" | "system+prompt";
  /** claude-cli: teto de gasto por chamada, repassado em `--max-budget-usd`. */
  maxBudgetUsd?: number;
  /** claude-cli: executável (padrão `claude`). */
  command?: string;
  /** Tempo máximo de uma chamada, em ms. */
  timeoutMs?: number;
  /** openai-compatible/ollama: limites do modelo local. */
  contextWindow?: number;
  maxTokens?: number;
}

/** Preço em US$ por milhão de tokens. `cacheWrite` = escrita de 5 min; `cacheWrite1h` = escrita de 1 h. */
export interface PriceEntry {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
  cacheWrite1h?: number;
  /** Preço acima de `above` tokens de prompt (entrada + cache), quando o provedor cobra diferente. */
  longContext?: { above: number; input: number; output: number; cacheRead?: number; cacheWrite?: number; cacheWrite1h?: number };
  /** Outra entrada da tabela com o mesmo preço (ex.: claude-cli/haiku -> anthropic/claude-haiku-5-5). */
  alias?: string;
  source?: string;
}

export interface PricingTableConfig {
  /** Data de referência dos preços (AAAA-MM-DD). */
  asOf?: string;
  source?: string;
  /** Chave: `<perfil ou tipo>/<modelo>`. */
  models?: Record<string, PriceEntry>;
}

export interface RetryConfig {
  /** Tentativas por provedor (1 = sem nova tentativa). */
  attempts: number;
  baseMs: number;
  maxMs: number;
}

export interface ArmesConfig {
  /** Perfil principal (nome de um item de `providers`). `ARMES_PROVIDER` no ambiente sobrescreve. */
  provider: string;
  /** Perfis tentados em ordem quando o anterior falha por erro transitório, limite ou indisponibilidade. */
  fallback?: string[];
  providers?: Record<string, ProviderProfile>;
  /** Papel -> nível, para todos os perfis (opcional; o perfil pode refinar em `roles`). */
  roles?: Partial<Record<Role, Tier>>;
  retry?: RetryConfig;
  /** Sobrescritas da tabela de preços (`src/providers/pricing.yaml`). */
  pricing?: PricingTableConfig;
  tiers: Record<Tier, TierConfig>;
  demoPricing: Record<Tier, { input: number; output: number }>;
  stop: StopRules;
  workflow: string;
}

/** Cascata do passo (T7): começa em `tiers[0]`, verifica e sobe de nível quando o verificador reprova. */
export interface CascadeDef {
  /** níveis em ordem de tentativa (do mais barato ao mais forte) */
  tiers: Tier[];
  /** "judge" = juiz LLM do Verifier (nível medium) com tarefa + plano como especificação; "none" = aceita a 1ª saída */
  verify?: "judge" | "none";
  maxAttempts?: number;
}

/** Formato antigo e linear (`steps:`); o carregador converte para o grafo (src/core/graph/normalize.ts). */
export type StepDef =
  | { id: string; type: "agent"; agent: string; tier: Tier; system: string; prompt: string; cascade?: CascadeDef; papel?: Papel }
  | { id: string; type: "approval"; message: string; show?: string; revise?: string };

/** Workflow carregado: sempre um grafo normalizado e validado (src/core/graph). */
export type { GraphDef as WorkflowDef } from "./graph/types.js";
