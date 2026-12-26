import type { Tier } from "./types.js";

/**
 * Multiagente (T10): o Commander divide a tarefa em subtarefas com arquivos próprios, executores de contexto isolado
 * rodam em paralelo e a junção reúne os arquivos. Tudo é injetado (`MultiDeps`), então o mesmo código roda com agentes
 * Claude via CLI no bench e com provedores falsos nos testes.
 * Mede o que HANDOFF 4.6 pede: tokens/US$ por papel, tokens de coordenação, subtarefas, retrabalho, conflitos na junção,
 * releituras e fração do tempo com >= 2 agentes ativos.
 */
export interface Subtask {
  id: string;
  title: string;
  /** arquivos que SÓ esta subtarefa pode escrever */
  files: string[];
  /** o que fazer, incluindo a interface que os outros esperam */
  spec: string;
}
export interface Plan {
  /** contrato compartilhado: interfaces entre módulos, convenções */
  contract: string;
  subtasks: Subtask[];
}

export type Role = "orquestrador" | "executor" | "revisor" | "junção";
export interface Usage { costUsd: number; inTok: number; outTok: number; cacheRead?: number; cacheWrite?: number }
export interface AgentLog extends Usage { role: Role; id: string; tier: Tier; startMs: number; endMs: number; ok: boolean; note?: string }

export type ContextMode = "minimal" | "summary" | "full";

export interface BranchResult extends Usage { files: Record<string, string>; summary: string; ok: boolean; startMs?: number; endMs?: number }

export interface MultiDeps {
  decompose(task: string, opts: { maxBranches: number }): Promise<{ plan: Plan } & Usage>;
  /** `context` já vem montado pelo modo de contexto escolhido */
  execute(sub: Subtask, ctx: { task: string; contract: string; context: string; tier: Tier; handoff?: string }): Promise<BranchResult>;
  /** roda os testes visíveis na árvore reunida */
  verify(files: Record<string, string>): Promise<{ ok: boolean; feedback: string; costUsd?: number }>;
  /** um passe de reparo com o resultado reprovado (opcional) */
  repair?(files: Record<string, string>, feedback: string, plan: Plan): Promise<{ files: Record<string, string>; ok: boolean } & Usage>;
}

export interface MultiOptions {
  maxBranches: number;
  contextMode: ContextMode;
  executorTier: Tier;
  orchestratorTier: Tier;
  /** teto de US$ por ramo (o executor deve respeitar; aqui só registra estouro) */
  branchBudgetUsd?: number;
  /** o que fazer quando um ramo falha */
  onBranchFailure: "fail-fast" | "continue";
  /** reexecuta um ramo reprovado até N vezes (retrabalho) */
  maxRetriesPerBranch: number;
  /** número máximo de reparos pós-junção */
  maxRepairs: number;
  now?: () => number;
}

export const DEFAULT_MULTI: MultiOptions = {
  maxBranches: 4, contextMode: "minimal", executorTier: "light", orchestratorTier: "medium",
  onBranchFailure: "continue", maxRetriesPerBranch: 0, maxRepairs: 1,
};

export interface MultiMetrics {
  nSubtasks: number;
  filesPerSubtask: number[];
  /** arquivos escritos por mais de um ramo, ou fora dos permitidos */
  conflicts: string[];
  outOfScope: string[];
  reworkBranches: number;
  repairs: number;
  costByRole: Record<Role, number>;
  tokensByRole: Record<Role, number>;
  /** (orquestrador + junção) / total */
  coordinationShare: number;
  totalCostUsd: number;
  wallMs: number;
  /** fração do tempo de parede com >= 2 agentes ativos */
  parallelFraction: number;
  agents: AgentLog[];
}

export interface MultiOutcome { ok: boolean; files: Record<string, string>; plan?: Plan; metrics: MultiMetrics; stop: "passed" | "verify-failed" | "branch-failed" | "decompose-failed" }

const emptyRole = (): Record<Role, number> => ({ orquestrador: 0, executor: 0, revisor: 0, "junção": 0 });

/** Fração do intervalo total coberta por >= 2 intervalos simultâneos. */
export function parallelFraction(iv: { s: number; e: number }[]): number {
  if (iv.length < 2) return 0;
  const ev = iv.flatMap((x) => [[x.s, 1], [x.e, -1]] as [number, number][]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let active = 0, last = ev[0][0], two = 0;
  for (const [t, d] of ev) { if (active >= 2) two += t - last; active += d; last = t; }
  const span = ev[ev.length - 1][0] - ev[0][0];
  return span > 0 ? two / span : 0;
}

function contextFor(mode: ContextMode, task: string, plan: Plan, sub: Subtask): string {
  if (mode === "minimal") return "";
  if (mode === "full") return `Tarefa completa:\n${task}\n\nTodas as subtarefas:\n${plan.subtasks.map((s) => `- ${s.id} (${s.files.join(", ")}): ${s.title}`).join("\n")}`;
  return `Resumo da tarefa: ${task.slice(0, 600)}\nOutras subtarefas: ${plan.subtasks.filter((s) => s.id !== sub.id).map((s) => `${s.id}: ${s.title}`).join("; ")}`;
}

export async function runMulti(task: string, deps: MultiDeps, o: Partial<MultiOptions> = {}): Promise<MultiOutcome> {
  const opt = { ...DEFAULT_MULTI, ...o };
  const now = opt.now ?? Date.now;
  const t0 = now();
  const agents: AgentLog[] = [];
  const log = (role: Role, id: string, tier: Tier, u: Usage, s: number, e: number, ok: boolean, note?: string) => agents.push({ role, id, tier, startMs: s, endMs: e, ok, note, ...u });
  const finish = (ok: boolean, files: Record<string, string>, plan: Plan | undefined, stop: MultiOutcome["stop"], extra: Partial<MultiMetrics> = {}): MultiOutcome => {
    const costByRole = emptyRole(), tokensByRole = emptyRole();
    for (const a of agents) { costByRole[a.role] += a.costUsd; tokensByRole[a.role] += a.inTok + a.outTok + (a.cacheRead ?? 0) + (a.cacheWrite ?? 0); }
    const total = Object.values(costByRole).reduce((s, x) => s + x, 0);
    const wallMs = now() - t0;
    return {
      ok, files, plan, stop,
      metrics: {
        nSubtasks: plan?.subtasks.length ?? 0, filesPerSubtask: plan?.subtasks.map((s) => s.files.length) ?? [],
        conflicts: [], outOfScope: [], reworkBranches: 0, repairs: 0, ...extra,
        costByRole, tokensByRole, totalCostUsd: total, coordinationShare: total ? (costByRole.orquestrador + costByRole["junção"]) / total : 0,
        wallMs, parallelFraction: parallelFraction(agents.map((a) => ({ s: a.startMs, e: a.endMs }))), agents,
      },
    };
  };

  // 1) divisão
  let plan: Plan;
  const ds = now();
  try {
    const d = await deps.decompose(task, { maxBranches: opt.maxBranches });
    plan = d.plan;
    log("orquestrador", "decompose", opt.orchestratorTier, d, ds, now(), true);
  } catch (e) {
    log("orquestrador", "decompose", opt.orchestratorTier, { costUsd: 0, inTok: 0, outTok: 0 }, ds, now(), false, String(e));
    return finish(false, {}, undefined, "decompose-failed");
  }
  // valida a divisão: arquivos sem dono duplicado; limite de ramos
  const owner = new Map<string, string>();
  const conflicts: string[] = [];
  for (const s of plan.subtasks) for (const f of s.files) { if (owner.has(f)) conflicts.push(f); else owner.set(f, s.id); }
  if (plan.subtasks.length > opt.maxBranches) plan = { ...plan, subtasks: plan.subtasks.slice(0, opt.maxBranches) };

  // 2) ramos em paralelo (contexto isolado), com retrabalho opcional
  let rework = 0;
  const runBranch = async (sub: Subtask): Promise<{ sub: Subtask; r: BranchResult }> => {
    let handoff: string | undefined;
    let r!: BranchResult;
    for (let attempt = 0; attempt <= opt.maxRetriesPerBranch; attempt++) {
      const s = now();
      r = await deps.execute(sub, { task: sub.spec, contract: plan.contract, context: contextFor(opt.contextMode, task, plan, sub), tier: opt.executorTier, handoff }).catch((e) => ({ files: {}, summary: String(e), ok: false, costUsd: 0, inTok: 0, outTok: 0 }) as BranchResult);
      const startMs = r.startMs ?? s, endMs = r.endMs ?? now();
      log("executor", `${sub.id}${attempt ? `#${attempt + 1}` : ""}`, opt.executorTier, r, startMs, endMs, r.ok, r.ok ? undefined : r.summary);
      if (r.ok) break;
      if (attempt < opt.maxRetriesPerBranch) { rework++; handoff = `Tentativa anterior falhou: ${r.summary.slice(0, 500)}`; }
    }
    return { sub, r };
  };
  const results = await Promise.all(plan.subtasks.map(runBranch));
  const failed = results.filter((x) => !x.r.ok);
  if (failed.length && opt.onBranchFailure === "fail-fast") return finish(false, {}, plan, "branch-failed", { conflicts, reworkBranches: rework });

  // 3) junção: só aceita arquivos do dono; conflito = mesmo arquivo em dois ramos ou fora do escopo
  const js = now();
  const files: Record<string, string> = {};
  const outOfScope: string[] = [];
  for (const { sub, r } of results) for (const [f, c] of Object.entries(r.files)) {
    if (!sub.files.includes(f)) { outOfScope.push(`${sub.id}:${f}`); continue; }
    if (f in files) { conflicts.push(f); continue; }
    files[f] = c;
  }
  let v = await deps.verify(files);
  log("junção", "verify", opt.orchestratorTier, { costUsd: v.costUsd ?? 0, inTok: 0, outTok: 0 }, js, now(), v.ok);
  let repairs = 0;
  while (!v.ok && deps.repair && repairs < opt.maxRepairs) {
    repairs++;
    const rs = now();
    const rp = await deps.repair(files, v.feedback, plan);
    log("junção", `repair${repairs}`, opt.orchestratorTier, rp, rs, now(), rp.ok);
    Object.assign(files, rp.files);
    const vs = now();
    v = await deps.verify(files);
    log("junção", `verify${repairs + 1}`, opt.orchestratorTier, { costUsd: v.costUsd ?? 0, inTok: 0, outTok: 0 }, vs, now(), v.ok);
  }
  return finish(v.ok, files, plan, v.ok ? "passed" : "verify-failed", { conflicts, outOfScope, reworkBranches: rework, repairs });
}
