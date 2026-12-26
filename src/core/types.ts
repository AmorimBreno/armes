export type Tier = "heavy" | "medium" | "light";
/** O que um especialista é: escolhe o rosto na tela e o papel na resolução do modelo. */
export const PAPEIS_AGENTE = ["planejador", "implementador", "verificador", "pesquisador", "revisor"] as const;
export type PapelAgente = (typeof PAPEIS_AGENTE)[number];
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
 * Versão do protocolo núcleo↔tela (`GET /api/versao` → `protocol`). Dentro da mesma versão só há mudanças aditivas (evento
 * novo, campo opcional novo, rota nova); a tela ignora o que não conhece.
 */
export const PROTOCOL_VERSION = 2;

/** Modo de permissão das ferramentas (equivalentes do Claude Code: default, acceptEdits, plan; `autonomous` ≈ bypass com as proibições). */
export type PermissionMode = "default" | "acceptEdits" | "plan" | "autonomous";
export const PERMISSION_MODES: PermissionMode[] = ["default", "acceptEdits", "plan", "autonomous"];

/** Ferramentas do agente com ferramentas (L1). */
export type ToolName = "read_file" | "write_file" | "edit_file" | "list_dir" | "bash";
export const TOOL_NAMES: ToolName[] = ["read_file", "write_file", "edit_file", "list_dir", "bash"];
export const READ_TOOLS: ToolName[] = ["read_file", "list_dir"];

/** por que um agente parou antes do fim */
export type StopKind = "maxTurns" | "iterations" | "time" | "usd" | "repeat" | "provider" | "check-fail" | "contexto" | "mes" | "error" | "user";

export interface TierConfig {
  model: string;
  reasoning?: "minimal" | "low" | "medium" | "high";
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
  /** Permissões das ferramentas no app (L1/T15). */
  permissions?: {
    /** modo inicial (padrão `default`: edições e comandos sensíveis pedem aprovação) */
    mode?: PermissionMode;
    /** quanto esperar a resposta humana antes de negar (padrão 300000 = 5 min) */
    askTimeoutMs?: number;
  };
}
