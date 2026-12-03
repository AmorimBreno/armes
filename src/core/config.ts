import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { PROVIDER_TYPES, ROLES, type ArmesConfig, type ProviderProfile, type StepDef, type Tier, type WorkflowDef } from "./types.js";

const here = dirname(fileURLToPath(import.meta.url));
/** Raiz do repositório (src/core ou dist/src/core, ambos dois níveis acima de src). */
export const ROOT = resolve(here, here.includes("dist") ? "../../.." : "../..");

const TIERS: Tier[] = ["heavy", "medium", "light"];
/** Campos que indicam chave colada no YAML (proibido: a chave vem sempre do ambiente). */
const SECRET_FIELD = /^(api[_-]?key|key|token|secret|password|auth)$/i;
const SECRET_VALUE = /^(sk-|sk_|AIza|ghp_|xox[bp]-)/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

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

export function loadWorkflow(cfg: ArmesConfig): WorkflowDef {
  const file = resolve(ROOT, cfg.workflow);
  const wf = parse(readFileSync(file, "utf8")) as WorkflowDef;
  const ids = new Set<string>();
  for (const s of wf.steps as StepDef[]) {
    if (ids.has(s.id)) throw new Error(`Workflow inválido: passo repetido "${s.id}"`);
    ids.add(s.id);
    if (s.type === "agent" && !TIERS.includes(s.tier)) throw new Error(`Passo ${s.id}: tier inválido`);
    if (s.type === "agent" && s.cascade) {
      if (!s.cascade.tiers?.length || s.cascade.tiers.some((t) => !TIERS.includes(t))) throw new Error(`Passo ${s.id}: cascade.tiers inválido`);
    }
    if (s.type === "approval" && s.revise && !ids.has(s.revise))
      throw new Error(`Passo ${s.id}: revise deve apontar para um passo anterior`);
  }
  return wf;
}
