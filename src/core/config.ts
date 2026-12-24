import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { loadGraphFile } from "./graph/load.js";
import { PROVIDER_TYPES, ROLES, type ArmesConfig, type ProviderProfile, type StopRules, type Tier, type WorkflowDef } from "./types.js";

const here = dirname(fileURLToPath(import.meta.url));
/** Raiz do repositório (src/core ou dist/src/core, ambos dois níveis acima de src). */
export const ROOT = resolve(here, here.includes("dist") ? "../../.." : "../..");

const TIERS: Tier[] = ["heavy", "medium", "light"];
/** Campos que indicam chave colada no YAML (proibido: a chave vem sempre do ambiente). */
const SECRET_FIELD = /^(api[_-]?key|key|token|secret|password|auth)$/i;
const SECRET_VALUE = /^(sk-|sk_|AIza|ghp_|xox[bp]-)/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PAPEIS_DA_CONVERSA = ["chefe", "segundo_revisor"];
const REASONING = ["minimal", "low", "medium", "high"];

function checkProfile(name: string, p: ProviderProfile, where = `providers.${name}`): void {
  if (!p || typeof p !== "object") throw new Error(`Config inválida: ${where} deve ser um objeto`);
  for (const [k, v] of Object.entries(p)) {
    if (SECRET_FIELD.test(k) || (typeof v === "string" && SECRET_VALUE.test(v)))
      throw new Error(`Config inválida: ${where}.${k} parece uma chave. Chaves ficam só no ambiente: use apiKeyEnv com o NOME da variável`);
  }
  if (!PROVIDER_TYPES.includes(p.type)) throw new Error(`Config inválida: ${where}.type deve ser um de ${PROVIDER_TYPES.join(", ")}`);
  if (p.apiKeyEnv !== undefined && !ENV_NAME.test(p.apiKeyEnv)) throw new Error(`Config inválida: ${where}.apiKeyEnv deve ser o nome de uma variável de ambiente`);
  if (p.type === "openai-compatible" && !p.baseUrl) throw new Error(`Config inválida: ${where}.baseUrl é obrigatório para openai-compatible`);
  for (const [t, tc] of Object.entries(p.tiers ?? {})) {
    if (!TIERS.includes(t as Tier)) throw new Error(`Config inválida: ${where}.tiers.${t} não é um nível (heavy, medium, light)`);
    if (!tc?.model) throw new Error(`Config inválida: ${where}.tiers.${t}.model ausente`);
  }
  for (const [r, ov] of Object.entries(p.roles ?? {})) {
    if (!ROLES.includes(r as never)) throw new Error(`Config inválida: ${where}.roles.${r} não é um papel (${ROLES.join(", ")})`);
    if (ov?.tier && !TIERS.includes(ov.tier)) throw new Error(`Config inválida: ${where}.roles.${r}.tier inválido`);
    if (!ov?.tier && !ov?.model) throw new Error(`Config inválida: ${where}.roles.${r} precisa de tier ou model`);
  }
  if (p.conversa !== undefined) {
    if (!p.conversa || typeof p.conversa !== "object" || Array.isArray(p.conversa)) throw new Error(`Config inválida: ${where}.conversa deve ser um objeto (${PAPEIS_DA_CONVERSA.join(", ")})`);
    for (const [k, m] of Object.entries(p.conversa)) {
      if (!PAPEIS_DA_CONVERSA.includes(k)) throw new Error(`Config inválida: ${where}.conversa.${k} não existe (use ${PAPEIS_DA_CONVERSA.join(", ")})`);
      if (typeof m?.model !== "string" || !m.model) throw new Error(`Config inválida: ${where}.conversa.${k}.model ausente`);
      if (m.reasoning !== undefined && !REASONING.includes(m.reasoning)) throw new Error(`Config inválida: ${where}.conversa.${k}.reasoning deve ser um de ${REASONING.join(", ")}`);
    }
  }
  if (p.maxBudgetUsd !== undefined && !(p.maxBudgetUsd > 0)) throw new Error(`Config inválida: ${where}.maxBudgetUsd deve ser > 0`);
  if (p.cache !== undefined && !["none", "short", "long"].includes(p.cache)) throw new Error(`Config inválida: ${where}.cache deve ser none, short ou long`);
  if (p.cacheBreakpoints !== undefined && !["system", "system+prompt"].includes(p.cacheBreakpoints))
    throw new Error(`Config inválida: ${where}.cacheBreakpoints deve ser system ou system+prompt`);
}

/** Valida provedores, papéis, fallback e retentativas. Config antiga (sem `providers`) continua valendo. */
export function validateProviders(cfg: ArmesConfig): void {
  for (const [k, v] of Object.entries(cfg))
    if (/api[_-]?key|token|secret|password/i.test(k) || (typeof v === "string" && SECRET_VALUE.test(v)))
      throw new Error(`Config inválida: ${k} parece uma chave. Chaves ficam só no ambiente`);
  const profiles = cfg.providers ?? {};
  for (const [name, p] of Object.entries(profiles)) checkProfile(name, p);
  const known = (n: string) => n in profiles || (Object.keys(profiles).length === 0 && PROVIDER_TYPES.includes(n as never));
  if (!known(cfg.provider)) throw new Error(`Config inválida: provider "${cfg.provider}" não existe em providers`);
  if (cfg.fallback !== undefined && !Array.isArray(cfg.fallback)) throw new Error("Config inválida: fallback deve ser uma lista de perfis");
  for (const f of cfg.fallback ?? []) if (!(f in profiles)) throw new Error(`Config inválida: fallback "${f}" não existe em providers`);
  for (const [r, t] of Object.entries(cfg.roles ?? {})) {
    if (!ROLES.includes(r as never)) throw new Error(`Config inválida: roles.${r} não é um papel (${ROLES.join(", ")})`);
    if (!TIERS.includes(t as Tier)) throw new Error(`Config inválida: roles.${r} deve ser um nível (heavy, medium, light)`);
  }
  if (cfg.retry) {
    const { attempts, baseMs, maxMs } = cfg.retry;
    if (!(attempts >= 1) || !(baseMs >= 0) || !(maxMs >= baseMs)) throw new Error("Config inválida: retry precisa de attempts >= 1 e 0 <= baseMs <= maxMs");
  }
}

/** Teto padrão das bancadas: um passo de fase tem vários agentes em turnos de ferramenta (ler, gravar, rodar, conferir). */
export const BANCADA_PADRAO = {
  maxIterations: 60,
  maxSeconds: 1800,
  maxUsd: { light: 0.5, medium: 1.5, heavy: 3.0 } as Record<Tier, number>,
} as const;

/** Teto padrão do chat do projeto (workflow TAREFA: Planner 6 + Implementer 12 + folga, INC-13). */
export const CHAT_PADRAO = { maxIterations: 24, maxSeconds: 600, maxUsd: 2.0 } as const;

/**
 * Regras de parada de uma execução de bancada: chamadas, tempo ativo e trava de segurança por tier (ECON-22).
 * Se o usuário fixou `userMaxUsd` em Configurações, esse limite vence a trava padrão por tier.
 */
export function limitesDaBancada(stop: StopRules, tier?: Tier, userMaxUsd?: number): StopRules {
  let maxUsd = stop.maxUsd;
  if (userMaxUsd !== undefined) {
    maxUsd = userMaxUsd;
  } else if (stop.bancada?.maxUsd !== undefined) {
    if (typeof stop.bancada.maxUsd === "number") maxUsd = stop.bancada.maxUsd;
    else if (tier && stop.bancada.maxUsd[tier] !== undefined) maxUsd = stop.bancada.maxUsd[tier]!;
    else if (tier) maxUsd = BANCADA_PADRAO.maxUsd[tier];
  } else if (tier) {
    maxUsd = BANCADA_PADRAO.maxUsd[tier];
  }
  return {
    ...stop,
    maxIterations: stop.bancada?.maxIterations ?? BANCADA_PADRAO.maxIterations,
    maxSeconds: stop.bancada?.maxSeconds ?? BANCADA_PADRAO.maxSeconds,
    maxUsd,
  };
}

/** Regras de parada do chat do projeto (TAREFA): não herda o teto curto de 8 chamadas (INC-13). */
export function limitesDoChat(stop: StopRules, userMaxUsd?: number): StopRules {
  return {
    ...stop,
    maxIterations: Math.max(stop.maxIterations, stop.chat?.maxIterations ?? CHAT_PADRAO.maxIterations),
    maxSeconds: Math.max(stop.maxSeconds, stop.chat?.maxSeconds ?? CHAT_PADRAO.maxSeconds),
    maxUsd: userMaxUsd !== undefined ? userMaxUsd : (stop.chat?.maxUsd ?? Math.max(stop.maxUsd, CHAT_PADRAO.maxUsd)),
  };
}

export function loadConfig(path = resolve(ROOT, process.env.ARMES_CONFIG ?? "armes.config.yaml")): ArmesConfig {
  const cfg = parse(readFileSync(path, "utf8")) as ArmesConfig;
  for (const t of TIERS) {
    if (!cfg.tiers?.[t]?.model) throw new Error(`Config inválida: tiers.${t}.model ausente`);
    if (!cfg.demoPricing?.[t]) throw new Error(`Config inválida: demoPricing.${t} ausente`);
  }
  if (!cfg.stop) throw new Error("Config inválida: bloco stop ausente");
  if (process.env.ARMES_PROVIDER) cfg.provider = process.env.ARMES_PROVIDER;
  validateProviders(cfg);
  return cfg;
}

/**
 * Carrega o workflow da config como grafo (T9): aceita o formato `nodes:` e o antigo `steps:`,
 * normaliza e passa pelo validador estático (lança com a lista de problemas). Ver docs/GRAFO.md.
 */
export function loadWorkflow(cfg: ArmesConfig): WorkflowDef {
  return loadGraphFile(resolve(ROOT, cfg.workflow));
}
