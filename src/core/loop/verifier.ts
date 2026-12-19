import { runFunnel, type FunnelDeps, type FunnelVerdict } from "./funnel.js";

/**
 * Interface única de verificação (T4). Cada verificador declara seu nível de custo para o Commander escolher
 * o funil: barato (hash, sintaxe), médio (testes), caro (juiz LLM, testes gerados).
 */
export type VerifierCost = "free" | "cheap" | "medium" | "expensive";
export type VerifierVeredito = "pass" | "fail" | "inconclusive" | "warn";

export interface VerifierResult {
  ok: boolean;
  feedback: string;
  costUsd: number;
  detail?: unknown;
  /** Default `true` quando `!ok`. Se `false`, registra aviso e não interrompe o funil (EXEC-02). */
  bloqueante?: boolean;
  veredito?: VerifierVeredito;
}

export interface VerifierOutcome {
  name: string;
  cost: VerifierCost;
  ok: boolean;
  passed: boolean;
  feedback: string;
  costUsd: number;
  bloqueante: boolean;
  veredito: VerifierVeredito;
  detail?: unknown;
}

export interface FunnelResult extends VerifierResult {
  passed: boolean;
  failedAt?: string;
  ran: string[];
  outcomes: VerifierOutcome[];
  avisos: VerifierOutcome[];
}

export interface Verifier {
  name: string;
  cost: VerifierCost;
  verify(): Promise<VerifierResult>;
}

const ORDER: VerifierCost[] = ["free", "cheap", "medium", "expensive"];

/**
 * Executa do mais barato ao mais caro e para no primeiro verificador bloqueante que reprova.
 * Verificadores que retornam `!ok && bloqueante === false` (avisos) são registrados em `avisos` sem interromper o funil.
 * `maxCost` corta os verificadores mais caros.
 */
export async function runVerifiers(vs: Verifier[], maxCost: VerifierCost = "expensive"): Promise<FunnelResult> {
  const sorted = [...vs]
    .filter((v) => ORDER.indexOf(v.cost) <= ORDER.indexOf(maxCost))
    .sort((a, b) => ORDER.indexOf(a.cost) - ORDER.indexOf(b.cost));
  let total = 0;
  const ran: string[] = [];
  const outcomes: VerifierOutcome[] = [];
  const avisos: VerifierOutcome[] = [];

  for (const v of sorted) {
    const r = await v.verify();
    total += r.costUsd;
    ran.push(v.name);

    if (r.ok) {
      const veredito: VerifierVeredito = r.veredito ?? "pass";
      const outcome: VerifierOutcome = {
        name: v.name,
        cost: v.cost,
        ok: true,
        passed: true,
        feedback: r.feedback,
        costUsd: r.costUsd,
        bloqueante: r.bloqueante ?? false,
        veredito,
        ...(r.detail !== undefined ? { detail: r.detail } : {}),
      };
      outcomes.push(outcome);
      if (veredito === "warn") avisos.push(outcome);
      continue;
    }

    const bloqueante = r.bloqueante !== false;
    if (!bloqueante) {
      const veredito: VerifierVeredito = r.veredito ?? "warn";
      const outcome: VerifierOutcome = {
        name: v.name,
        cost: v.cost,
        ok: false,
        passed: false,
        feedback: r.feedback,
        costUsd: r.costUsd,
        bloqueante: false,
        veredito,
        ...(r.detail !== undefined ? { detail: r.detail } : {}),
      };
      outcomes.push(outcome);
      avisos.push(outcome);
      continue;
    }

    const veredito: VerifierVeredito = r.veredito ?? "fail";
    const outcome: VerifierOutcome = {
      name: v.name,
      cost: v.cost,
      ok: false,
      passed: false,
      feedback: r.feedback,
      costUsd: r.costUsd,
      bloqueante: true,
      veredito,
      ...(r.detail !== undefined ? { detail: r.detail } : {}),
    };
    outcomes.push(outcome);
    return {
      ok: false,
      passed: false,
      bloqueante: true,
      veredito,
      feedback: `[${v.name}] ${r.feedback}`,
      costUsd: total,
      failedAt: v.name,
      ran,
      outcomes,
      avisos,
    };
  }

  const vereditoFinal: VerifierVeredito = outcomes.some((o) => o.veredito === "inconclusive")
    ? "inconclusive"
    : avisos.length > 0
      ? "warn"
      : "pass";
  const feedback =
    avisos.length > 0
      ? `todos os verificadores passaram (${avisos.length} aviso${avisos.length === 1 ? "" : "s"})`
      : "todos os verificadores passaram";

  return {
    ok: true,
    passed: true,
    bloqueante: false,
    veredito: vereditoFinal,
    feedback,
    costUsd: total,
    ran,
    outcomes,
    avisos,
  };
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
