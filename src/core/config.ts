import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import type { ArmesConfig, StepDef, Tier, WorkflowDef } from "./types.js";

const here = dirname(fileURLToPath(import.meta.url));
/** Raiz do repositório (src/core ou dist/src/core, ambos dois níveis acima de src). */
export const ROOT = resolve(here, here.includes("dist") ? "../../.." : "../..");

const TIERS: Tier[] = ["heavy", "medium", "light"];

export function loadConfig(path = resolve(ROOT, process.env.ARMES_CONFIG ?? "armes.config.yaml")): ArmesConfig {
  const cfg = parse(readFileSync(path, "utf8")) as ArmesConfig;
  for (const t of TIERS) {
    if (!cfg.tiers?.[t]?.model) throw new Error(`Config inválida: tiers.${t}.model ausente`);
    if (!cfg.demoPricing?.[t]) throw new Error(`Config inválida: demoPricing.${t} ausente`);
  }
  if (!cfg.stop) throw new Error("Config inválida: bloco stop ausente");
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
