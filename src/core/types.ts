import type { Falha } from "./falhas.js";
export type Tier = "heavy" | "medium" | "light";
export type AgentStatus = "idle" | "running" | "waiting" | "done" | "error" | "stopped";
/** Papel do agente na execução (métricas de coordenação × execução, HANDOFF 4.6). */
export type Papel = "orquestrador" | "executor" | "revisor" | "junção";

export interface Usage {
  /** tokens de prompt (sem cache + leitura de cache + escrita de cache) */
  input: number;
  output: number;
  costUsd: number;
  /** true quando tokens ou custo foram estimados (ex.: chamada interrompida sem contagem do provedor). */
  estimated?: boolean;
  /** tokens de prompt lidos do cache (já contados em `input`); ausente quando o provedor não informa */
  cacheRead?: number;
  /** tokens de prompt gravados no cache (já contados em `input`) */
  cacheWrite?: number;
  /** parte de `costUsd` que o próprio provedor informou (o resto veio da tabela de preços ou é estimativa) */
  providerUsd?: number;
  /** de onde veio o custo da última chamada somada aqui */
  costSource?: "provider" | "table" | "catalog" | "estimated";
}

/**
 * Versão do protocolo núcleo↔UI (`GET /api/info` → `protocol`). Dentro da mesma versão só há mudanças
 * aditivas (evento novo, campo opcional novo, rota nova); a UI ignora o que não conhece. Remover ou mudar o
 * sentido de um campo exige versão nova. Regras e lista de recursos: docs/NUCLEO.md.
 */
export const PROTOCOL_VERSION = 1;

/** Recursos anunciados em `GET /api/info` → `features` (detecção de recurso, sem depender da versão). */
export type CoreFeature = "tools" | "permission" | "permission-mode" | "sessions" | "queue" | "graph-events";

/** Modo de permissão das ferramentas (equivalentes do Claude Code: default, acceptEdits, plan; `autonomous` ≈ bypass com as proibições). */
export type PermissionMode = "default" | "acceptEdits" | "plan" | "autonomous";
export const PERMISSION_MODES: PermissionMode[] = ["default", "acceptEdits", "plan", "autonomous"];

/** Ferramentas do agente com ferramentas (L1). */
export type ToolName = "read_file" | "write_file" | "edit_file" | "list_dir" | "bash";
export const TOOL_NAMES: ToolName[] = ["read_file", "write_file", "edit_file", "list_dir", "bash"];
export const READ_TOOLS: ToolName[] = ["read_file", "list_dir"];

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
  /** ferramentas que o agente pode usar (só agentes com `tools`, L1) */
  tools?: ToolName[];
  /** turnos (chamadas ao modelo) do agente com ferramentas */
  turns?: number;
}

export type RunStatus = "running" | "waiting_approval" | "done" | "stopped" | "interrupted" | "rejected" | "error";

export const FINAL_RUN: RunStatus[] = ["done", "stopped", "interrupted", "rejected", "error"];

export type StopKind = "maxTurns" | "iterations" | "time" | "usd" | "repeat" | "provider" | "check-fail" | "contexto" | "mes" | "error" | "user";

export interface VerificacaoResultado {
  veredito: "pass" | "fail" | "inconclusive";
  comando?: string;
  tentativas?: number;
  saida?: string;
  resultado?: string;
  esgotado?: boolean;
}

export interface RunInfo {
  id: string;
  task: string;
  workflow: string;
  status: RunStatus;
  stopReason?: string;
  /** motivo estruturado de parada (INC-21) */
  stopKind?: StopKind;
  /** resultado da conferência automática (check / portões, INC-04) */
  verificacao?: VerificacaoResultado;
  iterations: number;
  totalUsd: number;
  /** true se parte do custo é estimada. */
  costEstimated?: boolean;
  /** Tempo ativo (só o trabalho dos agentes; a espera pela aprovação não conta). */
  activeMs: number;
  startedAt: number;
  endedAt?: number;
  /** sessão (conversa) a que a execução pertence (T16) */
  session?: string;
}

/**
 * Eventos do protocolo 1 que a UI protótipo (`ui/src/state.ts`) trata com `switch` exaustivo. Os eventos
 * acrescentados depois (T16/L1) ficam em `CoreEvent`, para não quebrar a checagem de tipos da UI atual;
 * no fio (SSE) chegam todos. UI nova: use `CoreEvent` e ignore `type` desconhecido.
 */
export type ArmesEvent =
  | {
      type: "message";
      id: string;
      role: "user" | "commander" | "system";
      text: string;
      streaming?: boolean;
      /** mensagem do usuário que chegou durante uma execução e espera na fila (T16); o mesmo id volta sem `queued` quando é atendida */
      queued?: boolean;
      /** mensagem da fila descartada pelo botão Parar */
      discarded?: boolean;
      /** imagens que o usuário colou na mensagem (caminhos em referencias/) */
      anexos?: string[];
      /** a execução parou por erro ou limite: a falha legível (src/core/falhas.ts); o chat mostra como cartão */
      falha?: Falha;
    }
  | { type: "delta"; target: "message" | "agent"; id: string; text: string }
  | { type: "agent"; agent: AgentInfo }
  | { type: "run"; run: RunInfo }
  | { type: "conversation" }
  /** `usage` é o acumulado da conversa; `turno`, só esta resposta */
  | { type: "chat"; usage: Usage; model: string; turno?: Usage }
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

export type ToolStatus = "running" | "ok" | "error" | "denied";

/** Chamada de ferramenta de um agente (L1). Upsert por `callId`: sai com `running` e de novo com o resultado. */
export interface ToolEvent {
  type: "tool";
  runId: string;
  agentId: string;
  /** nó do grafo (stepId do agente) */
  stepId?: string;
  callId: string;
  name: ToolName | string;
  /** argumentos resumidos: textos longos cortados (ver `argsTruncated`) */
  args: Record<string, unknown>;
  argsTruncated?: boolean;
  status: ToolStatus;
  /** saída cortada (início e fim) */
  output?: string;
  /** a saída original era maior que `output` */
  truncated?: boolean;
  /** tamanho da saída original, em caracteres */
  outputChars?: number;
  ms?: number;
  /** arquivo tocado (ferramentas de arquivo), relativo à pasta do projeto */
  path?: string;
  /** a chamada foi cortada pelo botão Parar (processo do bash morto) */
  interrupted?: boolean;
}

export type PermissionStatus = "pending" | "allowed" | "denied" | "expired";

/** Pedido de aprovação de ferramenta (T15 ponta a ponta). Upsert por `id`; responder com `POST /api/permission`. */
export interface PermissionEvent {
  type: "permission";
  /** id do AskRequest (o mesmo da auditoria `tool_calls.ask_id`) */
  id: string;
  runId: string;
  agentId: string;
  stepId?: string;
  callId?: string;
  tool: string;
  args: Record<string, unknown>;
  reason: string;
  createdAt: number;
  timeoutMs: number;
  status: PermissionStatus;
  /** quem fechou: human (POST), timeout (expirou e negou), stop (botão Parar), remembered (regra lembrada na sessão) */
  decidedBy?: "human" | "timeout" | "stop" | "remembered";
  /** a decisão foi lembrada para a sessão (`remember: "session"`) */
  remember?: "session";
}

/** Resumo de uma sessão (conversa) para a lista de sessões (T16). */
export interface SessionInfo {
  id: string;
  /** primeira mensagem do usuário (cortada) */
  title: string;
  startedAt: number;
  lastEventAt: number;
  /** execuções + conversa com o Commander */
  totalUsd: number;
  /** running/waiting só na sessão atual com execução em andamento */
  status: "running" | "waiting" | "idle";
  current: boolean;
  runs: number;
  /** pasta do projeto onde as ferramentas rodam */
  project?: string;
}

/** A sessão atual mudou (retomada de uma sessão antiga). */
export interface SessionEvent {
  type: "session";
  action: "resumed";
  /** a sessão retomada (o campo `session` do evento gravado é só o id) */
  info: SessionInfo;
}

/** Todos os eventos do núcleo (protocolo 1): os do protótipo + ferramentas, permissões e sessões. */
/** O que o agente escreveu antes de um grupo de ferramentas ("vou ler o contrato e ajustar a rota"): a narração do turno. */
export interface NarrationEvent {
  type: "narration";
  runId: string;
  agentId: string;
  stepId?: string;
  text: string;
}

export type CoreEvent = ArmesEvent | ToolEvent | PermissionEvent | SessionEvent | NarrationEvent;

/**
 * Evento persistido. `seq` é o número global do log (ou o número na sessão, no SSE com `?session=`);
 * `session` e `sseq` (número dentro da sessão) existem desde T16.
 */
export type StoredEvent = CoreEvent & { seq: number; ts: number; session?: string; sseq?: number };

export interface TierConfig {
  model: string;
  reasoning?: "minimal" | "low" | "medium" | "high";
}

export interface StopRules {
  maxIterations: number;
  maxUsd: number;
  maxSeconds: number;
  repeatWindow: number;
  /** teto próprio das execuções das bancadas (cada turno de ferramenta de cada agente é uma chamada); ver limitesDaBancada */
  bancada?: { maxIterations?: number; maxSeconds?: number; maxUsd?: number | Partial<Record<Tier, number>> };
  /** teto próprio do chat do projeto (workflow TAREFA); ver limitesDoChat */
  chat?: { maxIterations?: number; maxSeconds?: number; maxUsd?: number };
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
  /** chat simples: modelo do Chefe e do segundo revisor; ausente = o app pede ao usuário, não troca por outro */
  conversa?: { chefe?: TierConfig; segundo_revisor?: TierConfig };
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
  /** teto de tokens de uma resposta (todos os perfis do pi-ai; padrão 32 mil, nunca acima do máximo do modelo) */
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
  /** Pasta do projeto onde os agentes com ferramentas trabalham (relativa à raiz do Armes). `ARMES_PROJECT` sobrescreve. Padrão: `.armes/projeto`. */
  project?: string;
  /** Permissões das ferramentas no app (L1/T15). */
  permissions?: {
    /** modo inicial (padrão `default`: edições e comandos sensíveis pedem aprovação) */
    mode?: PermissionMode;
    /** quanto esperar a resposta humana antes de negar (padrão 300000 = 5 min) */
    askTimeoutMs?: number;
  };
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
  | { id: string; type: "agent"; agent: string; tier: Tier; system: string; prompt: string; cascade?: CascadeDef; papel?: Papel; tools?: true | "all" | "read" | ToolName[]; maxTurns?: number; mode?: PermissionMode; writePaths?: string[]; check?: { command: string; maxAttempts?: number } }
  | { id: string; type: "approval"; message: string; show?: string; revise?: string };

/** Workflow carregado: sempre um grafo normalizado e validado (src/core/graph). */
export type { GraphDef as WorkflowDef } from "./graph/types.js";
