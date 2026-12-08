import type { Papel, Tier } from "../types.js";
import type { CompiledGraph } from "./validate.js";
import type { ApprovalNode, BranchDef, Cond, JoinNode, NodeDef, ParallelNode, StateType, TaskNode } from "./types.js";

/**
 * Motor de grafo do Armes (T9). Executa um `CompiledGraph` nó a nó, guarda um checkpoint a cada nó
 * concluído e retoma de um checkpoint (execução interrompida ou parada em aprovação).
 *
 * O motor cuida do fluxo de controle e do estado; o "mundo" (chamar modelos, pedir decisão humana,
 * gravar eventos e checkpoints) é do `GraphHost`, que a `Session` implementa.
 */

// ---------------------------------------------------------------- tipos públicos

/** Posição de execução de um escopo (raiz, ramo paralelo ou subfluxo). Serializável. */
export interface Frame {
  /** próximo nó a executar; null = o escopo terminou */
  at: string | null;
  /** último nó concluído (o loop usa para saber se voltou do próprio corpo) */
  prev?: string;
  /** escritas deste escopo: na raiz é o estado inteiro; num ramo, só o que o ramo escreveu */
  local: Record<string, unknown>;
  loops: Record<string, number>;
  revisions: Record<string, number>;
  failed: Record<string, string[]>;
  /** ajustes pedidos na última aprovação (vão para o próximo task e depois somem) */
  feedback?: string;
  status: "running" | "waiting" | "done" | "failed";
  error?: string;
  /** saída do último nó que escreveu (é o resultado do ramo) */
  result?: string;
  /** consumo do escopo (orçamento por ramo) */
  spent: { usd: number; calls: number };
  par?: { node: string; branches: Record<string, Frame> };
  sub?: { node: string; frame: Frame };
}

export interface Checkpoint {
  v: 1;
  graph: string;
  seq: number;
  root: Frame;
  /** contador de tentativas por nó (nomes dos agentes: plan-1, plan-2...) */
  attempts: Record<string, number>;
}

export interface BudgetHandle {
  /** motivo para não chamar o modelo (orçamento de algum ramo esgotado) ou null */
  check(): string | null;
  /** registra o custo de uma chamada em todos os ramos da cadeia */
  charge(costUsd: number): void;
}

export interface TaskRequest {
  kind: "task" | "join";
  node: TaskNode | JoinNode;
  /** id do nó com o prefixo do subfluxo (`sub/no`); vira o stepId do agente */
  path: string;
  agent: string;
  tier: Tier;
  papel: Papel;
  ramo?: string;
  system: string;
  prompt: string;
  /** especificação para o juiz da cascata (só task com cascade) */
  spec?: string;
  feedback?: string;
  attempts: Record<string, number>;
  signal: AbortSignal;
  budget: BudgetHandle;
}

export type TaskResult = { kind: "ok"; text: string } | { kind: "failed" | "stopped"; reason: string } | { kind: "aborted" };

export type ApprovalDecision = { kind: "approve" } | { kind: "revise"; feedback: string } | { kind: "reject" };

export interface ApprovalRequest {
  node: ApprovalNode;
  path: string;
  content?: string;
  /** "ok" pode refazer; "limit" estourou maxRevisions; "none" o nó não tem revise (ajuste = rejeitar) */
  revise: "ok" | "limit" | "none";
  revisions: number;
  signal: AbortSignal;
}

export interface NodeEvent {
  nodeId: string;
  nodeType: NodeDef["type"];
  status: "started" | "done" | "failed" | "waiting";
  ramo?: string;
  detail?: string;
}

export interface GraphHost {
  task(req: TaskRequest): Promise<TaskResult>;
  approval(req: ApprovalRequest): Promise<ApprovalDecision>;
  /** chamado a cada nó concluído (e ao parar numa aprovação); o objeto já é uma cópia */
  checkpoint(cp: Checkpoint): void;
  event?(e: NodeEvent): void;
}

export type GraphStatus = "done" | "rejected" | "stopped" | "failed" | "aborted";
export interface GraphOutcome {
  status: GraphStatus;
  reason?: string;
  state: Record<string, unknown>;
}

type ScopeResult = { kind: "done" } | { kind: "rejected" } | { kind: "stopped" | "failed"; reason: string } | { kind: "aborted" };

interface ScopeCtx {
  ramo?: string;
  prefix: string;
  stopAt: string | null;
  signal: AbortSignal;
  budgets: { name: string; limits: NonNullable<BranchDef["budget"]>; spent: Frame["spent"] }[];
}

export function newFrame(at: string | null, local: Record<string, unknown> = {}): Frame {
  return { at, local, loops: {}, revisions: {}, failed: {}, status: "running", spent: { usd: 0, calls: 0 } };
}

const DEFAULT_JOIN_PROMPT = "Tarefa: {{task}}\n\n{{branches}}";
const JOIN_SYSTEM: Record<JoinNode["policy"], string> = {
  all: "Você é o integrador do Armes. Junte os resultados dos ramos paralelos numa entrega única e coerente, em português, sem repetir conteúdo e apontando conflitos entre os ramos.",
  best: 'Você é o juiz da junção do Armes. Compare as opções e escolha a melhor para a tarefa. Responda SOMENTE com JSON: {"best": <número da opção>, "reason": "<motivo curto>"}.',
};

// ---------------------------------------------------------------- execução

export class GraphRun {
  readonly root: Frame;
  readonly attempts: Record<string, number>;
  private seq: number;

  constructor(
    private g: CompiledGraph,
    private host: GraphHost,
    private opts: { task: string; signal: AbortSignal; checkpoint?: Checkpoint },
  ) {
    const cp = opts.checkpoint;
    this.root = cp ? cp.root : newFrame(g.def.start);
    this.attempts = cp ? cp.attempts : {};
    this.seq = cp?.seq ?? 0;
  }

  async run(): Promise<GraphOutcome> {
    // checkpoint inicial: uma queda dentro do primeiro nó também permite retomar (o laço com ferramentas guarda o próprio histórico)
    if (!this.opts.checkpoint) this.save();
    const r = await this.exec(this.g, this.root, [], { prefix: "", stopAt: null, signal: this.opts.signal, budgets: [] });
    this.root.status = r.kind === "done" ? "done" : "failed";
    if (r.kind !== "done") this.root.error = "reason" in r ? r.reason : r.kind;
    this.save();
    const state = this.root.local;
    switch (r.kind) {
      case "done":
        return { status: "done", state };
      case "rejected":
        return { status: "rejected", state };
      case "aborted":
        return { status: "aborted", state };
      default:
        return { status: r.kind, reason: r.reason, state };
    }
  }

  private save() {
    this.host.checkpoint(JSON.parse(JSON.stringify({ v: 1, graph: this.g.def.name, seq: ++this.seq, root: this.root, attempts: this.attempts })));
  }

  private async exec(g: CompiledGraph, f: Frame, parents: Frame[], sc: ScopeCtx): Promise<ScopeResult> {
    f.status = "running";
    while (f.at !== null && f.at !== sc.stopAt) {
      if (sc.signal.aborted) return { kind: "aborted" };
      const n = g.byId.get(f.at);
      if (!n) return { kind: "failed", reason: `nó "${f.at}" não existe no grafo` };
      const r = await this.step(g, n, f, parents, sc);
      if (r) return r;
      this.save();
    }
    f.status = "done";
    return { kind: "done" };
  }

  private emit(sc: ScopeCtx, n: NodeDef, status: NodeEvent["status"], detail?: string) {
    this.host.event?.({ nodeId: sc.prefix + n.id, nodeType: n.type, status, ...(sc.ramo ? { ramo: sc.ramo } : {}), ...(detail ? { detail } : {}) });
  }

  private budget(sc: ScopeCtx): BudgetHandle {
    return {
      check: () => {
        for (const b of sc.budgets) {
          if (b.limits.iterations !== undefined && b.spent.calls >= b.limits.iterations)
            return `orçamento do ramo ${b.name} esgotado (${b.limits.iterations} chamadas)`;
          if (b.limits.usd !== undefined && b.spent.usd >= b.limits.usd)
            return `orçamento do ramo ${b.name} esgotado (US$ ${b.spent.usd.toFixed(4)} de US$ ${b.limits.usd})`;
        }
        return null;
      },
      charge: (usd: number) => {
        for (const b of sc.budgets) {
          b.spent.calls++;
          b.spent.usd += usd;
        }
      },
    };
  }

  /** Executa um nó. Devolve null para seguir (f.at já aponta o próximo) ou o resultado que encerra o escopo. */
  private async step(g: CompiledGraph, n: NodeDef, f: Frame, parents: Frame[], sc: ScopeCtx): Promise<ScopeResult | null> {
    const get = getter(f, parents);
    const go = (next: string | null | undefined) => {
      f.prev = n.id;
      f.at = next ?? null;
      return null;
    };

    switch (n.type) {
      case "task": {
        const budget = this.budget(sc);
        const why = budget.check();
        if (why) {
          this.emit(sc, n, "failed", why);
          return { kind: "failed", reason: why };
        }
        const ctx = { task: this.opts.task, feedback: f.feedback, get, g };
        this.emit(sc, n, "started");
        const res = await this.host.task({
          kind: "task",
          node: n,
          path: sc.prefix + n.id,
          agent: n.agent,
          tier: n.tier,
          papel: n.papel ?? "executor",
          ramo: sc.ramo,
          system: n.system.includes("{{") ? render(n.system, ctx, false) : n.system,
          prompt: render(n.prompt, ctx),
          spec: n.cascade ? (n.cascade.spec ? render(n.cascade.spec, ctx) : `${this.opts.task}\n\nPlano aprovado:\n${text(get("plan"))}`) : undefined,
          feedback: f.feedback,
          attempts: this.attempts,
          signal: sc.signal,
          budget,
        });
        if (n.cascade) f.feedback = undefined; // a cascata consome o ajuste mesmo sem terminar
        if (res.kind !== "ok") {
          this.emit(sc, n, "failed", "reason" in res ? res.reason : res.kind);
          return res;
        }
        write(f, n.writes ?? n.id, coerce(res.text, g.def.state[n.writes ?? n.id]?.type));
        f.result = res.text;
        f.feedback = undefined;
        this.emit(sc, n, "done");
        return go(n.next);
      }

      case "route": {
        const hit = n.cases.find((c) => evalCond(c.when as Cond, get));
        const to = hit ? hit.to : n.else;
        this.emit(sc, n, "done", `→ ${to}`);
        return go(to);
      }

      case "loop": {
        const back = f.prev !== undefined && g.scopeOf.get(f.prev) === `loop:${n.id}`;
        if (!back) f.loops[n.id] = 0;
        const count = f.loops[n.id] ?? 0;
        const until = n.until !== undefined && evalCond(n.until as Cond, get);
        if (until || count >= n.max) {
          this.emit(sc, n, "done", until ? `condição de saída após ${count} iteração(ões)` : `limite de ${n.max} iterações`);
          return go(n.next);
        }
        f.loops[n.id] = count + 1;
        this.emit(sc, n, "started", `iteração ${count + 1}/${n.max}`);
        return go(n.body);
      }

      case "approval": {
        const content = n.show ? text(get(n.show)) : undefined;
        const revisions = f.revisions[n.id] ?? 0;
        f.status = "waiting";
        this.save();
        this.emit(sc, n, "waiting");
        const d = await this.host.approval({
          node: n,
          path: sc.prefix + n.id,
          content,
          revise: !n.revise ? "none" : revisions >= (n.maxRevisions ?? 5) ? "limit" : "ok",
          revisions,
          signal: sc.signal,
        });
        f.status = "running";
        if (d.kind === "approve") {
          delete f.revisions[n.id];
          this.emit(sc, n, "done", "aprovado");
          return go(n.next);
        }
        if (d.kind === "revise" && n.revise) {
          if (revisions >= (n.maxRevisions ?? 5)) return null; // o host avisou; pergunta de novo
          f.revisions[n.id] = revisions + 1;
          f.feedback = d.feedback;
          this.emit(sc, n, "done", `ajustes → ${n.revise}`);
          return go(n.revise);
        }
        this.emit(sc, n, "failed", "rejeitado");
        return { kind: "rejected" };
      }

      case "parallel":
        return this.parallel(g, n, f, parents, sc);

      case "join":
        return this.join(g, n, f, parents, sc);

      case "subflow": {
        const sub = g.flows[n.flow];
        if (!f.sub || f.sub.node !== n.id) {
          const local: Record<string, unknown> = {};
          for (const [child, parent] of Object.entries(n.inputs ?? {})) local[child] = get(parent);
          f.sub = { node: n.id, frame: newFrame(sub.def.start, local) };
          this.save();
        }
        this.emit(sc, n, "started");
        const r = await this.exec(sub, f.sub.frame, [], { ...sc, prefix: `${sc.prefix}${n.id}/`, stopAt: null });
        if (r.kind !== "done") {
          this.emit(sc, n, "failed");
          return r;
        }
        for (const [parent, child] of Object.entries(n.outputs ?? {})) write(f, parent, f.sub.frame.local[child]);
        f.result = f.sub.frame.result;
        delete f.sub;
        this.emit(sc, n, "done");
        return go(n.next);
      }

      case "end":
        this.emit(sc, n, "done");
        return go(null);
    }
  }

  private async parallel(g: CompiledGraph, p: ParallelNode, f: Frame, parents: Frame[], sc: ScopeCtx): Promise<ScopeResult | null> {
    if (!f.par || f.par.node !== p.id) {
      f.par = { node: p.id, branches: Object.fromEntries(p.branches.map((b) => [b.name, newFrame(b.start)])) };
      this.save();
    }
    const par = f.par;
    this.emit(sc, p, "started", `${p.branches.length} ramos`);
    // cada ramo tem seu próprio sinal: fail-fast cancela os irmãos sem parar a execução inteira
    const ctrl = new AbortController();
    const relay = () => ctrl.abort();
    sc.signal.addEventListener("abort", relay, { once: true });
    if (sc.signal.aborted) ctrl.abort();
    const results = new Map<string, ScopeResult>();
    await Promise.all(
      p.branches.map(async (b) => {
        const bf = par.branches[b.name];
        if (bf.status === "done" || bf.status === "failed") return; // retomada: ramo já resolvido
        const ramo = `${sc.ramo ? `${sc.ramo}>` : ""}${p.id}/${b.name}`;
        const r = await this.exec(g, bf, [f, ...parents], {
          ramo,
          prefix: sc.prefix,
          stopAt: p.join,
          signal: ctrl.signal,
          budgets: [...sc.budgets, ...(b.budget ? [{ name: b.name, limits: b.budget, spent: bf.spent }] : [])],
        });
        results.set(b.name, r);
        if (r.kind === "done") bf.status = "done";
        else {
          bf.status = "failed";
          bf.error = "reason" in r ? r.reason : r.kind === "aborted" ? "cancelado" : r.kind;
          if (r.kind === "stopped" || (r.kind === "failed" && p.onFailure !== "continue")) ctrl.abort();
        }
        this.save();
      }),
    );
    sc.signal.removeEventListener("abort", relay);

    if (sc.signal.aborted) return { kind: "aborted" };
    const stopped = [...results.values()].find((r) => r.kind === "stopped");
    if (stopped) return stopped;
    const failed = p.branches.filter((b) => par.branches[b.name].status === "failed");
    if (failed.length && p.onFailure !== "continue") {
      const first = failed.find((b) => results.get(b.name)?.kind === "failed") ?? failed[0];
      const reason = `ramo ${first.name} falhou: ${par.branches[first.name].error}`;
      this.emit(sc, p, "failed", reason);
      return { kind: "failed", reason };
    }
    if (failed.length === p.branches.length) {
      const reason = `todos os ramos de ${p.id} falharam (${failed.map((b) => `${b.name}: ${par.branches[b.name].error}`).join("; ")})`;
      this.emit(sc, p, "failed", reason);
      return { kind: "failed", reason };
    }
    f.failed[p.join] = failed.map((b) => b.name);
    this.emit(sc, p, "done", failed.length ? `ramos com falha: ${failed.map((b) => b.name).join(", ")}` : undefined);
    f.prev = p.id;
    f.at = p.join;
    return null;
  }

  private async join(g: CompiledGraph, n: JoinNode, f: Frame, parents: Frame[], sc: ScopeCtx): Promise<ScopeResult | null> {
    const par = f.par;
    const p = par && (g.byId.get(par.node) as ParallelNode | undefined);
    if (!par || !p || p.join !== n.id) return { kind: "failed", reason: `join "${n.id}" alcançado sem o seu parallel` };
    const ok = p.branches.filter((b) => par.branches[b.name].status === "done").map((b) => ({ name: b.name, frame: par.branches[b.name] }));
    const options = ok.map((o, i) => `### ${i + 1}. ramo ${o.name}\n${o.frame.result ?? ""}`).join("\n\n");
    // o agente da junção enxerga o que todos os ramos concluídos escreveram
    const get = getter({ ...newFrame(null, Object.assign({}, ...ok.map((o) => o.frame.local))) }, [f, ...parents]);
    const ctx = { task: this.opts.task, feedback: undefined, get, g, branches: options };
    this.emit(sc, n, "started", `${ok.length} ramo(s)`);

    const callAgent = async () => {
      const budget = this.budget(sc);
      const why = budget.check();
      if (why) return { kind: "failed", reason: why } as TaskResult;
      return this.host.task({
        kind: "join",
        node: n,
        path: sc.prefix + n.id,
        agent: n.agent!,
        tier: n.tier ?? "medium",
        papel: "junção",
        ramo: sc.ramo,
        system: n.system ?? JOIN_SYSTEM[n.policy],
        prompt: render(n.prompt ?? DEFAULT_JOIN_PROMPT, ctx),
        attempts: this.attempts,
        signal: sc.signal,
        budget,
      });
    };

    let value: string;
    let detail: string;
    if (n.policy === "best") {
      let pick = 0;
      if (ok.length > 1) {
        const res = await callAgent();
        if (res.kind !== "ok") {
          this.emit(sc, n, "failed", "reason" in res ? res.reason : res.kind);
          return res;
        }
        pick = pickBest(res.text, ok.map((o) => o.name));
      }
      const w = ok[pick];
      Object.assign(f.local, w.frame.local);
      value = w.frame.result ?? "";
      detail = `melhor: ${w.name}`;
    } else {
      for (const o of ok) Object.assign(f.local, o.frame.local);
      if (n.agent) {
        const res = await callAgent();
        if (res.kind !== "ok") {
          this.emit(sc, n, "failed", "reason" in res ? res.reason : res.kind);
          return res;
        }
        value = res.text;
      } else value = ok.map((o) => `## ${o.name}\n${o.frame.result ?? ""}`).join("\n\n");
      detail = `juntou ${ok.map((o) => o.name).join(", ")}`;
    }
    write(f, n.writes ?? n.id, coerce(value, g.def.state[n.writes ?? n.id]?.type));
    f.result = value;
    delete f.par;
    this.emit(sc, n, "done", detail);
    f.prev = n.id;
    f.at = n.next ?? null;
    return null;
  }
}

// ---------------------------------------------------------------- estado, modelos de texto e condições

function write(f: Frame, key: string, value: unknown) {
  f.local[key] = value;
}

type Get = (path: string) => unknown;

function getter(f: Frame, parents: Frame[]): Get {
  const chain = [f, ...parents];
  return (path: string) => {
    const [head, ...rest] = path.split(".");
    if (head.startsWith("$")) {
      const [id, ...more] = rest;
      const field = head === "$loop" ? "loops" : head === "$revisoes" ? "revisions" : head === "$falhas" ? "failed" : undefined;
      if (!field) return undefined;
      for (const fr of chain) if (id in fr[field]) return dig((fr[field] as any)[id], more);
      return undefined;
    }
    for (const fr of chain) if (head in fr.local) return dig(fr.local[head], rest);
    return undefined;
  };
}

function dig(v: unknown, path: string[]): unknown {
  let cur: any = v;
  for (const p of path) {
    if (cur == null) return undefined;
    cur = cur[p];
  }
  return cur;
}

export function text(v: unknown): string {
  if (v == null) return "";
  return typeof v === "string" ? v : JSON.stringify(v);
}

/** Converte a saída do modelo para o tipo declarado da chave. Falha de conversão vira null. */
export function coerce(raw: string, type?: StateType): unknown {
  switch (type) {
    case "number": {
      const m = raw.match(/-?\d+(?:[.,]\d+)?/);
      return m ? Number(m[0].replace(",", ".")) : null;
    }
    case "boolean":
      if (/^\s*["'`*]*(true|sim|yes|ok|aprovad[oa]|aceit[oa])/i.test(raw)) return true;
      if (/^\s*["'`*]*(false|n[ãa]o|no|reprovad[oa]|rejeitad[oa])/i.test(raw)) return false;
      return null;
    case "json": {
      const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
      const body = fenced ? fenced[1] : raw;
      for (const cand of [body, body.slice(body.indexOf("{"), body.lastIndexOf("}") + 1), body.slice(body.indexOf("["), body.lastIndexOf("]") + 1)]) {
        try {
          if (cand.trim()) return JSON.parse(cand);
        } catch {
          /* tenta o próximo recorte */
        }
      }
      return null;
    }
    default:
      return raw;
  }
}

interface RenderCtx {
  task: string;
  feedback?: string;
  get: Get;
  g: CompiledGraph;
  branches?: string;
}

/** Substitui {{task}}, {{feedback}}, {{state.chave}}, {{steps.no.output}} e {{branches}} numa passada só. */
export function render(tpl: string, c: RenderCtx, trim = true): string {
  const out = tpl.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (all, key: string) => {
    if (key === "task") return c.task;
    if (key === "feedback") return c.feedback ? `\nAjustes pedidos pelo humano (leve em conta): ${c.feedback}` : "";
    if (key === "branches") return c.branches ?? "";
    if (key.startsWith("state.")) return text(c.get(key.slice(6)));
    const st = key.match(/^steps\.([\w-]+)\.output$/);
    if (st) {
      const n = c.g.byId.get(st[1]);
      const k = n && (n.type === "task" || n.type === "join") ? (n.writes ?? n.id) : st[1];
      return text(c.get(k));
    }
    return all;
  });
  return trim ? out.trim() : out;
}

const isEmpty = (v: unknown) => v == null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Object.keys(v as object).length);
const same = (a: unknown, b: unknown) => (a !== null && typeof a === "object") || (b !== null && typeof b === "object") ? JSON.stringify(a) === JSON.stringify(b) : String(a) === String(b);

export function evalCond(c: Cond, get: Get): boolean {
  if ("all" in c) return c.all.every((x) => evalCond(x, get));
  if ("any" in c) return c.any.some((x) => evalCond(x, get));
  if ("not" in c) return !evalCond(c.not, get);
  const v = get(c.key);
  const num = typeof v === "number" ? v : Number(v);
  const checks: boolean[] = [];
  if ("exists" in c) checks.push((v != null) === !!c.exists);
  if ("empty" in c) checks.push(isEmpty(v) === !!c.empty);
  if ("eq" in c) checks.push(same(v, c.eq));
  if ("ne" in c) checks.push(!same(v, c.ne));
  if (c.gt !== undefined) checks.push(v != null && num > c.gt);
  if (c.gte !== undefined) checks.push(v != null && num >= c.gte);
  if (c.lt !== undefined) checks.push(v != null && num < c.lt);
  if (c.lte !== undefined) checks.push(v != null && num <= c.lte);
  if (c.contains !== undefined) checks.push(Array.isArray(v) ? v.some((x) => same(x, c.contains)) : text(v).includes(String(c.contains)));
  if (c.matches !== undefined) checks.push(new RegExp(c.matches, "i").test(text(v)));
  return checks.length > 0 && checks.every(Boolean);
}

/** Lê a escolha do juiz da junção: {"best": 2} (1 = primeira opção) ou {"best": "nome-do-ramo"}; ilegível = primeira. */
export function pickBest(raw: string, names: string[]): number {
  const j = coerce(raw, "json") as { best?: unknown } | null;
  const b = j && typeof j === "object" ? j.best : undefined;
  if (typeof b === "number" && Number.isInteger(b) && b >= 1 && b <= names.length) return b - 1;
  if (typeof b === "string") {
    const byName = names.indexOf(b.replace(/^ramo\s+/i, ""));
    if (byName >= 0) return byName;
    const n = Number(b);
    if (Number.isInteger(n) && n >= 1 && n <= names.length) return n - 1;
  }
  return 0;
}
