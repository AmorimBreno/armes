export type Tier = "heavy" | "medium" | "light";
export type AgentStatus = "idle" | "running" | "waiting" | "done" | "error";

export interface Usage {
  input: number;
  output: number;
  costUsd: number;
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

export type RunStatus = "running" | "waiting_approval" | "done" | "stopped" | "rejected" | "error";

export interface RunInfo {
  id: string;
  task: string;
  workflow: string;
  status: RunStatus;
  stopReason?: string;
  iterations: number;
  totalUsd: number;
  startedAt: number;
  endedAt?: number;
}

export type ArmesEvent =
  | { type: "message"; id: string; role: "user" | "commander" | "system"; text: string; streaming?: boolean }
  | { type: "delta"; target: "message" | "agent"; id: string; text: string }
  | { type: "agent"; agent: AgentInfo }
  | { type: "run"; run: RunInfo }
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

export type StepDef =
  | { id: string; type: "agent"; agent: string; tier: Tier; system: string; prompt: string }
  | { id: string; type: "approval"; message: string; show?: string; revise?: string };

export interface WorkflowDef {
  name: string;
  steps: StepDef[];
}
