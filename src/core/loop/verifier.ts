import { runFunnel, type FunnelDeps, type FunnelVerdict } from "./funnel.js";

/**
 * Interface única de verificação (T4). Cada verificador declara seu nível de custo para o Commander escolher
 * o funil: barato (hash, sintaxe), médio (testes), caro (juiz LLM, testes gerados).
 */
export type VerifierCost = "free" | "cheap" | "medium" | "expensive";
export interface VerifierResult { ok: boolean; feedback: string; costUsd: number; detail?: unknown }
export interface Verifier {
  name: string;
  cost: VerifierCost;
  verify(): Promise<VerifierResult>;
}

const ORDER: VerifierCost[] = ["free", "cheap", "medium", "expensive"];

/** Executa do mais barato ao mais caro e para no primeiro que reprova. `maxCost` corta os verificadores mais caros. */
export async function runVerifiers(vs: Verifier[], maxCost: VerifierCost = "expensive"): Promise<VerifierResult & { failedAt?: string; ran: string[] }> {
  const sorted = [...vs].filter((v) => ORDER.indexOf(v.cost) <= ORDER.indexOf(maxCost)).sort((a, b) => ORDER.indexOf(a.cost) - ORDER.indexOf(b.cost));
  let total = 0;
  const ran: string[] = [];
  for (const v of sorted) {
    const r = await v.verify();
    total += r.costUsd; ran.push(v.name);
    if (!r.ok) return { ok: false, feedback: `[${v.name}] ${r.feedback}`, costUsd: total, failedAt: v.name, ran };
  }
  return { ok: true, feedback: "todos os verificadores passaram", costUsd: total, ran };
}

/** Adapta o funil existente (protegidos, sintaxe, testes, trapaça, juiz) à interface `Verifier`. */
export function funnelVerifier(d: FunnelDeps, cost: VerifierCost = "medium"): Verifier {
  return {
    name: "funil", cost,
    async verify() {
      const v: FunnelVerdict = await runFunnel(d);
      return { ok: v.ok, feedback: v.feedback, costUsd: 0, detail: v };
    },
  };
}
