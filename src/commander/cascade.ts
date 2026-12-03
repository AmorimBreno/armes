import { TIERS, tierRank, type Tier } from "./types.js";

/**
 * Cascata única do Armes (T3): tenta no nível inicial, verifica, e sobe de nível quando o verificador reprova.
 * Substitui as três variantes antigas (commander, agent/router, escalonamento por parada no loop).
 * O que foi tentado e por que falhou é repassado ao nível seguinte (`CascadeContext.handoff`), e o custo é
 * contabilizado por nível, incluindo o do verificador.
 */
export interface AttemptRecord {
  tier: Tier;
  passed: boolean;
  /** custo do executor + do verificador nesta tentativa */
  costUsd: number;
  /** resumo curto do que o executor fez (vai para o próximo nível) */
  summary?: string;
  /** motivo da reprovação, devolvido pelo verificador */
  feedback?: string;
}

export interface CascadeContext {
  task: string;
  tier: Tier;
  attempt: number;
  previous: AttemptRecord[];
  /** texto pronto para anexar ao prompt do próximo nível; vazio na 1ª tentativa */
  handoff: string;
}

export interface RunResult<O> { output: O; costUsd: number; summary?: string }
export interface Verdict { ok: boolean; feedback?: string; costUsd?: number }

export interface StopRules {
  /** teto de tentativas (padrão: uma por nível restante) */
  maxAttempts?: number;
  /** teto de gasto acumulado em US$ */
  maxUsd?: number;
  /** para quando as últimas N reprovações têm o mesmo feedback (falha que não depende do modelo); 0 = desliga */
  repeatWindow?: number;
}

export type CascadeStop = "passed" | "exhausted" | "budget" | "repetition" | "attempts";

export interface CascadeOutcome<O> {
  passed: boolean;
  stop: CascadeStop;
  finalTier: Tier;
  output?: O;
  attempts: AttemptRecord[];
  costUsd: number;
  costByTier: Record<Tier, number>;
}

export function buildHandoff(previous: AttemptRecord[]): string {
  if (!previous.length) return "";
  const lines = previous.map((a, i) => `Tentativa ${i + 1} (${a.tier}) reprovada.${a.summary ? ` Feito: ${a.summary}` : ""}${a.feedback ? ` Falha: ${a.feedback.slice(0, 600)}` : ""}`);
  return `Tentativas anteriores com modelos menores falharam. Não repita o mesmo caminho.\n${lines.join("\n")}`;
}

export async function runCascade<O>(
  task: string,
  tiers: Tier[],
  run: (ctx: CascadeContext) => Promise<RunResult<O>>,
  verify: (output: O, ctx: CascadeContext) => Promise<Verdict>,
  stop: StopRules = {},
): Promise<CascadeOutcome<O>> {
  const order = [...tiers].sort((a, b) => tierRank(a) - tierRank(b));
  if (!order.length) throw new Error("runCascade: lista de níveis vazia");
  const attempts: AttemptRecord[] = [];
  const costByTier: Record<Tier, number> = { light: 0, medium: 0, heavy: 0 };
  const maxAttempts = stop.maxAttempts ?? order.length;
  const window = stop.repeatWindow ?? 0;
  let spent = 0;
  let last: { tier: Tier; output?: O } = { tier: order[0] };
  const done = (passed: boolean, why: CascadeStop): CascadeOutcome<O> => ({ passed, stop: why, finalTier: last.tier, output: passed ? last.output : undefined, attempts, costUsd: spent, costByTier });

  for (const tier of order) {
    if (attempts.length >= maxAttempts) return done(false, "attempts");
    if (spent >= (stop.maxUsd ?? Infinity)) return done(false, "budget");
    const ctx: CascadeContext = { task, tier, attempt: attempts.length + 1, previous: [...attempts], handoff: buildHandoff(attempts) };
    const r = await run(ctx);
    const v = await verify(r.output, ctx);
    const cost = r.costUsd + (v.costUsd ?? 0);
    spent += cost; costByTier[tier] += cost;
    attempts.push({ tier, passed: v.ok, costUsd: cost, summary: r.summary, feedback: v.feedback });
    last = { tier, output: r.output };
    if (v.ok) return done(true, "passed");
    if (window > 1 && attempts.length >= window) {
      const w = attempts.slice(-window);
      if (w.every((a) => a.feedback && a.feedback === w[0].feedback)) return done(false, "repetition");
    }
  }
  return done(false, "exhausted");
}

/** Compatível com o uso antigo: níveis de `start` até o mais alto, verificação embutida em `attempt`. */
export interface Attempt { tier: Tier; passed: boolean; costUsd: number }
export async function cascade(
  start: Tier,
  attempt: (tier: Tier) => Promise<Attempt>,
  opts: { maxAttempts?: number; maxUsd?: number } = {},
): Promise<{ attempts: Attempt[]; passed: boolean; finalTier: Tier; costUsd: number }> {
  const res = await runCascade<Attempt>(
    "",
    TIERS.slice(tierRank(start)),
    async (c) => { const a = await attempt(c.tier); return { output: a, costUsd: a.costUsd }; },
    async (a) => ({ ok: a.passed }),
    { maxAttempts: opts.maxAttempts ?? 3, maxUsd: opts.maxUsd },
  );
  // o custo já está em RunResult; reconstrói as tentativas no formato antigo
  return { attempts: res.attempts.map((a) => ({ tier: a.tier, passed: a.passed, costUsd: a.costUsd })), passed: res.passed, finalTier: res.finalTier, costUsd: res.costUsd };
}

