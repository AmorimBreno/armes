/** Fábrica de provedores a partir dos perfis de `armes.config.yaml`. */
import type { ArmesConfig, ProviderProfile, ProviderType, Role, Tier } from "../core/types.js";
import { PROVIDER_TYPES, ROLES } from "../core/types.js";
import { ProviderChain, DEFAULT_RETRY, type ChainEntry, type Sleep } from "./chain.js";
import { ClaudeCliProvider, type CliRunner } from "./claude-cli.js";
import { keyEnvOf, PiProvider, requiresKey } from "./pi.js";
import type { PriceTable } from "./pricing.js";
import { profileTiers, resolveModel } from "./resolve.js";
import type { Provider } from "./types.js";

export * from "./types.js";
export { ProviderChain, ProviderChainError, backoffMs, type AttemptLog, type ChainResult } from "./chain.js";
export { inferRole, resolveModel } from "./resolve.js";
export { keyEnvOf, requiresKey } from "./pi.js";

/** Perfis efetivos. Config antiga (sem `providers`) vira um perfil do tipo `provider` com os `tiers` do topo. */
export function profilesOf(cfg: ArmesConfig): Record<string, ProviderProfile> {
  if (cfg.providers && Object.keys(cfg.providers).length > 0) return cfg.providers;
  if (PROVIDER_TYPES.includes(cfg.provider as ProviderType)) return { [cfg.provider]: { type: cfg.provider as ProviderType } };
  throw new Error(`Config inválida: provedor "${cfg.provider}" sem perfil em providers`);
}

/** Ordem da cadeia: principal e depois o fallback, sem repetir. */
export function chainNames(cfg: ArmesConfig): string[] {
  return [...new Set([cfg.provider, ...(cfg.fallback ?? [])])];
}

/** Todos os ids de modelo que o perfil pode pedir (níveis e papéis). */
export function profileModelIds(cfg: ArmesConfig, profile: ProviderProfile): string[] {
  const ids = new Set<string>();
  const tiers = profileTiers(cfg, profile);
  for (const t of ["heavy", "medium", "light"] as Tier[]) if (tiers[t]?.model) ids.add(tiers[t]!.model);
  for (const r of ROLES) if (profile.roles?.[r]?.model) ids.add(profile.roles[r]!.model!);
  return [...ids];
}

/** O perfil tem o que precisa no ambiente (chave, quando exige)? */
export function profileReady(profile: ProviderProfile, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!requiresKey(profile)) return true;
  const k = keyEnvOf(profile);
  return !!(k && env[k]);
}

export interface BuildOptions {
  env?: NodeJS.ProcessEnv;
  prices?: PriceTable;
  /** HTTP falso para os provedores pi-ai (testes). */
  fetch?: typeof globalThis.fetch;
  /** Execução falsa da CLI (testes). */
  runner?: CliRunner;
  /** Provedores prontos por nome de perfil (testes ou integrações). */
  overrides?: Record<string, Provider>;
  sleep?: Sleep;
}

export function createProviderFor(name: string, profile: ProviderProfile, cfg: ArmesConfig, opts: BuildOptions = {}): Provider {
  if (opts.overrides?.[name]) return opts.overrides[name];
  if (profile.type === "claude-cli") return new ClaudeCliProvider(name, profile, { runner: opts.runner, env: opts.env, prices: opts.prices });
  return new PiProvider(name, profile, profileModelIds(cfg, profile), { env: opts.env, fetch: opts.fetch, prices: opts.prices });
}

export function buildChain(cfg: ArmesConfig, opts: BuildOptions = {}): ProviderChain {
  const profiles = profilesOf(cfg);
  const entries: ChainEntry[] = chainNames(cfg).map((name) => {
    const profile = profiles[name];
    if (!profile) throw new Error(`Config inválida: perfil "${name}" não existe em providers`);
    const provider = createProviderFor(name, profile, cfg, opts);
    return { provider, resolve: (tier: Tier, role?: Role) => resolveModel(cfg, profile, tier, role) };
  });
  return new ProviderChain(entries, cfg.retry ?? DEFAULT_RETRY, opts.sleep);
}
