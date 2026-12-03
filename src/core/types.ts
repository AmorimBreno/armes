export type Tier = "heavy" | "medium" | "light";
export type AgentStatus = "idle" | "running" | "waiting" | "done" | "error" | "stopped";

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

export interface ArmesConfig {
  provider: string;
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

export type StepDef =
  | { id: string; type: "agent"; agent: string; tier: Tier; system: string; prompt: string; cascade?: CascadeDef }
  | { id: string; type: "approval"; message: string; show?: string; revise?: string };

export interface WorkflowDef {
  name: string;
  steps: StepDef[];
}
