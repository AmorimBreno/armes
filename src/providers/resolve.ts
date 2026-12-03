/** Resolução papel + nível -> modelo para um perfil de provedor. */
import type { ArmesConfig, ProviderProfile, Role, Tier, TierConfig } from "../core/types.js";
import type { Reasoning } from "./types.js";

export interface ResolvedModel {
  model: string;
  reasoning?: Reasoning;
  /** Nível efetivamente usado (pode diferir do pedido quando o papel sobrescreve). */
  tier: Tier;
  /** Por que este modelo: "role.model", "role.tier", "roles(global)" ou "tier". */
  via: "role.model" | "role.tier" | "roles(global)" | "tier";
}

const ROLE_BY_AGENT: [RegExp, Role][] = [
  [/^commander/i, "commander"],
  [/^planner|^planej/i, "planner"],
  [/^implement/i, "implementer"],
  [/^review|^revis/i, "reviewer"],
  [/^verif/i, "verifier"],
  [/^judge|^juiz/i, "judge"],
];

/** Papel a partir do nome do agente (`Planner`, `Implementer #2`, `Commander-router`...). */
export function inferRole(agent: string | undefined): Role | undefined {
  if (!agent) return undefined;
  const name = agent.trim();
  return ROLE_BY_AGENT.find(([re]) => re.test(name))?.[1];
}

/** Tiers do perfil, herdando os do topo da config quando o perfil não define um nível. */
export function profileTiers(cfg: ArmesConfig, profile: ProviderProfile): Record<Tier, TierConfig | undefined> {
  return {
    heavy: profile.tiers?.heavy ?? (profile.tiers ? undefined : cfg.tiers.heavy),
    medium: profile.tiers?.medium ?? (profile.tiers ? undefined : cfg.tiers.medium),
    light: profile.tiers?.light ?? (profile.tiers ? undefined : cfg.tiers.light),
  };
}

/**
 * Ordem: `profile.roles[role].model` > `profile.roles[role].tier` > `cfg.roles[role]` (nível global) >
 * nível pedido. Devolve undefined se o perfil não tem modelo para o nível resultante.
 */
export function resolveModel(cfg: ArmesConfig, profile: ProviderProfile, tier: Tier, role?: Role): ResolvedModel | undefined {
  const over = role ? profile.roles?.[role] : undefined;
  const tiers = profileTiers(cfg, profile);
  if (over?.model) {
    const t = over.tier ?? tier;
    return { model: over.model, reasoning: over.reasoning ?? tiers[t]?.reasoning, tier: t, via: "role.model" };
  }
  let t = tier;
  let via: ResolvedModel["via"] = "tier";
  if (over?.tier) {
    t = over.tier;
    via = "role.tier";
  } else if (role && cfg.roles?.[role]) {
    t = cfg.roles[role]!;
    via = "roles(global)";
  }
  const tc = tiers[t];
  if (!tc?.model) return undefined;
  return { model: tc.model, reasoning: over?.reasoning ?? tc.reasoning, tier: t, via };
}
