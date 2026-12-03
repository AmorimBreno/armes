import { randomUUID } from "node:crypto";
import { runCascade } from "../commander/cascade.js";
import { JUDGE_SYSTEM_V2, judgePrompt, parseJudge } from "./loop/judge.js";
import { StopGuard } from "./guard.js";
import {
  compileGraph,
  GraphRun,
  newFrame,
  text,
  type ApprovalDecision,
  type ApprovalRequest,
  type Checkpoint,
  type CompiledGraph,
  type Frame,
  type GraphHost,
  type TaskRequest,
  type TaskResult,
} from "./graph/index.js";
import { LlmAbortError, type Llm, type LlmCall, type LlmResult } from "./llm.js";
import type { Store } from "./store.js";
import type { AgentInfo, ArmesConfig, ArmesEvent, Papel, RunInfo, RunStatus, StoredEvent, Tier, Usage, WorkflowDef } from "./types.js";

type Decision = ApprovalDecision;

/** Estado para retomar uma execução aberta quando o app fechou (a partir do checkpoint do grafo). */
interface Resume {
  run: RunInfo;
  checkpoint: Checkpoint;
  commander: AgentInfo;
  agents: AgentInfo[];
  /** a execução foi cortada no meio de um nó: confirmar com o humano antes de gastar de novo */
  confirm?: boolean;
}

/** stepId da aprovação que confirma a retomada de uma execução cortada no meio. */
const RESUME_STEP = "$retomar";

const usd = (n: number, est = false) => `${est ? "~" : ""}US$ ${n.toFixed(n < 0.001 ? 5 : n < 0.01 ? 4 : 3)}`;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "\n[…cortado]" : s);

const ROUTER_SYSTEM = `Você é o Commander do Armes, orquestrador de agentes de código. Responda em português, de forma curta e direta.
REGRA: se a mensagem do usuário pedir um trabalho concreto (criar, implementar, corrigir, planejar ou projetar algo), responda SOMENTE com "TAREFA:" seguido de um resumo de uma linha, e nada mais.
Para qualquer outra coisa (cumprimentos, perguntas, dúvidas, ideias, conversa), responda normalmente e NÃO abra tarefa.
Como o Armes funciona, se perguntarem: o Planner (modelo pesado) faz o plano, o usuário aprova, e o Implementer (modelo leve) implementa.`;

/**
 * Uma sessão = o chat com o Commander + a execução atual do workflow.
 * O Commander é o orquestrador: conversa, escolhe o modelo de cada agente pelo nível (tier),
 * conduz o grafo (src/core/graph), aplica as regras de parada e resume o resultado.
 */
export class Session {
  private listeners = new Set<(e: StoredEvent | (ArmesEvent & { seq?: undefined })) => void>();
  private run?: RunInfo;
  private guard?: StopGuard;
  private pending?: { resolve: (d: Decision) => void };
  private abort?: AbortController;
  private busy = false;
  private commander!: AgentInfo;
  private runAgents = new Map<string, AgentInfo>();
  private convo: { role: "user" | "commander"; text: string }[] = [];
  private chatUsage: Usage = { input: 0, output: 0, costUsd: 0 };
  private now: () => number;
  private graph: CompiledGraph;
  /** chamadas ao modelo em andamento (ramos paralelos), para o teto de iterações não estourar */
  private inflight = 0;
  /** no modo demo o provedor falso guarda uma resposta por vez: as chamadas começam uma de cada vez */
  private demoGate: Promise<void> = Promise.resolve();

  constructor(
    private cfg: ArmesConfig,
    private wf: WorkflowDef,
    private llm: Llm,
    private store: Store,
    opts: { now?: () => number } = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.graph = compileGraph(wf);
  }

  get mode() {
    return this.llm.mode;
  }

  info() {
    const nodes = this.wf.nodes;
    return {
      mode: this.llm.mode,
      workflow: this.wf.name,
      // faixa de passos da UI atual: agentes e aprovações, na ordem do arquivo
      steps: nodes.flatMap((n): { id: string; type: "agent" | "approval"; label: string; tier?: Tier }[] =>
        n.type === "task"
          ? [{ id: n.id, type: "agent" as const, label: n.agent, tier: n.tier }]
          : n.type === "join" && n.agent
            ? [{ id: n.id, type: "agent" as const, label: n.agent, tier: n.tier ?? ("medium" as Tier) }]
            : n.type === "approval"
              ? [{ id: n.id, type: "approval" as const, label: "Aprovação" }]
              : [],
      ),
      // grafo completo para a futura tela de grafo
      graph: {
        start: this.wf.start,
        nodes: nodes.map((n) => ({
          id: n.id,
          type: n.type,
          label: n.label ?? (n.type === "task" ? n.agent : n.type === "join" && n.agent ? n.agent : n.id),
          ...(n.type === "task" ? { tier: n.tier, papel: n.papel } : {}),
          next: edgesOf(n),
        })),
      },
      tiers: Object.fromEntries((["heavy", "medium", "light"] as Tier[]).map((t) => [t, this.cfg.tiers[t].model])),
      stop: this.cfg.stop,
      busy: this.busy,
    };
  }

  history(afterSeq = 0) {
    return this.store.events(afterSeq);
  }

  subscribe(fn: (e: any) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: ArmesEvent, persist = e.type !== "delta") {
    const out = persist ? this.store.appendEvent(this.run?.id, e) : e;
    for (const l of this.listeners) l(out);
  }

  private say(role: "commander" | "system", text: string) {
    this.emit({ type: "message", id: randomUUID(), role, text });
    if (role === "commander") this.remember("commander", text);
  }

  private remember(role: "user" | "commander", text: string) {
    this.convo.push({ role, text: clip(text, 600) });
    if (this.convo.length > 8) this.convo.shift();
  }

  private setAgent(a: AgentInfo, patch: Partial<AgentInfo>) {
    Object.assign(a, patch);
    this.runAgents.set(a.id, a);
    this.emit({ type: "agent", agent: { ...a, usage: { ...a.usage } } });
    if (this.run) this.store.saveStep(this.run.id, a); // inclui o Commander
  }

  private setRun(patch: Partial<RunInfo>) {
    const r = this.run!;
    Object.assign(r, patch);
    if (this.guard) {
      r.iterations = this.guard.calls;
      r.totalUsd = this.guard.spent;
      r.activeMs = Math.round(this.guard.activeMs);
      r.costEstimated = this.guard.costEstimated || undefined;
    }
    this.store.saveRun(r);
    this.emit({ type: "run", run: { ...r } });
  }

  private addChatUsage(u: Usage, model: string) {
    const c = this.chatUsage;
    this.chatUsage = {
      input: c.input + u.input,
      output: c.output + u.output,
      costUsd: c.costUsd + u.costUsd,
      ...(c.estimated || u.estimated ? { estimated: true } : {}),
    };
    this.emit({ type: "chat", usage: this.chatUsage, model });
  }

  /**
   * Chamada ao modelo. No modo demo, o provedor falso do pi-ai guarda só a próxima resposta, então duas
   * chamadas simultâneas (ramos paralelos) trocariam as respostas: cada chamada só começa depois que a
   * anterior começou a responder (primeiro trecho, fim ou erro). Com modelos reais não há fila.
   */
  private call(c: LlmCall): Promise<LlmResult> {
    if (this.llm.mode !== "demo") return this.llm.run(c);
    const prev = this.demoGate;
    let release!: () => void;
    this.demoGate = new Promise<void>((r) => (release = r));
    return prev.then(() => {
      let p: Promise<LlmResult>;
      try {
        p = this.llm.run({
          ...c,
          onDelta: (d) => {
            release();
            c.onDelta?.(d);
          },
        });
      } catch (err) {
        release(); // nunca deixar a fila presa
        throw err;
      }
      p.then(release, release);
      return p;
    });
  }

  // ---------------------------------------------------------------- entrada

  /** Mensagem do usuário no chat. */
  send(text: string) {
    const t = text.trim();
    if (!t) return;
    this.emit({ type: "message", id: randomUUID(), role: "user", text: t });
    if (this.busy) {
      this.say(
        "commander",
        this.pending
          ? "Há um plano aguardando sua aprovação. Use os botões de aprovação, ou peça ajustes no campo do plano."
          : "Ainda estou trabalhando. Espere terminar ou clique em Parar.",
      );
      return;
    }
    this.busy = true;
    void this.handle(t).finally(() => {
      this.busy = false;
      this.pending = undefined;
    });
  }

  /** Começa o fluxo direto, sem passar pela conversa (usado pela CLI, onde tudo é tarefa). */
  startTask(text: string) {
    const t = text.trim();
    if (!t || this.busy) return false;
    this.emit({ type: "message", id: randomUUID(), role: "user", text: t });
    this.busy = true;
    void this.execute(t).finally(() => {
      this.busy = false;
      this.pending = undefined;
    });
    return true;
  }

  /** Nova conversa: limpa o chat (o histórico das execuções continua guardado). */
  newConversation() {
    if (this.busy) return false;
    this.convo = [];
    this.emit({ type: "conversation" });
    return true;
  }

  decide(d: Decision) {
    if (!this.pending) return false;
    const p = this.pending;
    this.pending = undefined;
    p.resolve(d);
    return true;
  }

  stop() {
    this.abort?.abort();
    this.decide({ kind: "reject" });
  }

  // ---------------------------------------------------------------- recuperação ao abrir

  /**
   * Chame ao subir. Execuções que ficaram abertas porque o app fechou e têm checkpoint do grafo:
   * - paradas numa aprovação voltam com os botões ativos (nada do que já foi pago é refeito);
   * - cortadas no meio de um nó pedem confirmação (aprovar = retomar do nó que estava rodando).
   * As demais (sem checkpoint) são encerradas como "interrompidas", com aviso no chat.
   */
  recover() {
    const chat = this.store.lastEvent("chat") as any;
    if (chat) this.chatUsage = chat.usage;
    let resumed = false;
    for (const run of this.store.openRuns()) {
      const r = !resumed && !this.busy ? this.tryResume(run) : undefined;
      if (r) {
        resumed = true;
        this.busy = true;
        this.run = r.run;
        this.say(
          "commander",
          r.confirm
            ? `O app foi fechado no meio da execução “${clip(run.task, 80)}”. Posso retomar de onde parou (${cursorOf(r.checkpoint.root)}): o que já foi concluído não é refeito. Custo até aqui: ${usd(run.totalUsd, run.costEstimated)}. Aprove para retomar ou rejeite para encerrar.`
            : `Retomei a execução “${clip(run.task, 80)}”: o plano já está pronto e aguarda a sua aprovação. Nada foi gasto de novo.`,
        );
        this.run = undefined;
        void this.execute(run.task, r).finally(() => {
          this.busy = false;
          this.pending = undefined;
        });
      } else {
        this.interruptOrphan(run);
      }
    }
  }

  private tryResume(run: RunInfo): Resume | undefined {
    const events = this.store.eventsOf(run.id);
    const latest = new Map<string, AgentInfo>();
    for (const e of events) if (e.type === "agent") latest.set(e.agent.id, e.agent);
    const commander = latest.get("commander");
    if (!commander) return;
    const lastAp = [...events].reverse().find((e) => e.type === "approval") as Extract<ArmesEvent, { type: "approval" }> | undefined;

    let cp = this.store.loadCheckpoint<Checkpoint>(run.id);
    if (cp && (cp.v !== 1 || cp.graph !== this.wf.name)) return; // workflow trocado desde então
    let confirm = false;
    if (run.status === "waiting_approval") {
      if (lastAp?.status !== "pending") return;
      if (lastAp.stepId === RESUME_STEP) confirm = true;
      else {
        cp ??= this.legacyCheckpoint(run, lastAp.stepId);
        if (!cp || !waitingAt(cp.root, this.graph)) return;
      }
    } else confirm = true; // estava rodando um nó
    if (!cp || cp.root.status === "done" || cp.root.status === "failed") return;

    // tentativas já usadas (inclusive as que não chegaram ao checkpoint): os nomes dos agentes não se repetem
    for (const a of latest.values()) {
      const m = a.id.match(/^(.*)-(\d+)$/);
      if (m && a.id !== "commander") cp.attempts[m[1]] = Math.max(cp.attempts[m[1]] ?? 0, Number(m[2]));
    }
    return { run, checkpoint: cp, commander, agents: [...latest.values()], ...(confirm ? { confirm } : {}) };
  }

  /** Execução gravada antes do motor de grafo (sem checkpoint) parada numa aprovação da raiz. */
  private legacyCheckpoint(run: RunInfo, approvalId: string): Checkpoint | undefined {
    const ap = this.graph.byId.get(approvalId);
    if (ap?.type !== "approval" || this.graph.scopeOf.get(ap.id) !== "root") return;
    const local: Record<string, unknown> = {};
    const attempts: Record<string, number> = {};
    for (const s of this.store.stepsOf(run.id)) {
      if (s.step_id === "commander") continue;
      attempts[s.step_id] = (attempts[s.step_id] ?? 0) + 1;
      const n = this.graph.byId.get(s.step_id);
      if (n?.type === "task" && s.status === "done" && s.output) local[n.writes ?? n.id] = s.output;
    }
    for (const n of this.wf.nodes.slice(0, this.wf.nodes.indexOf(ap))) if (n.type === "task" && local[n.writes ?? n.id] === undefined) return;
    return { v: 1, graph: this.wf.name, seq: 0, attempts, root: { ...newFrame(ap.id, local), status: "waiting" } };
  }

  private interruptOrphan(run: RunInfo) {
    this.run = run;
    const latest = new Map<string, AgentInfo>();
    for (const e of this.store.eventsOf(run.id)) if (e.type === "agent") latest.set(e.agent.id, e.agent);
    this.stopOrphanAgents(latest.values());
    this.setRun({
      status: "interrupted",
      stopReason: "o app foi fechado durante a execução",
      endedAt: this.now(),
    });
    this.say("system", this.interruptedText(run));
    this.run = undefined;
  }

  private stopOrphanAgents(agents: Iterable<AgentInfo>) {
    for (const a of agents) {
      if (a.status === "running" || a.status === "waiting") {
        this.setAgent(a, { status: a.id === "commander" ? "idle" : "stopped", endedAt: this.now() });
      }
    }
  }

  private interruptedText(run: RunInfo) {
    return `A execução “${clip(run.task, 80)}” foi interrompida porque o app foi fechado enquanto ela rodava. O que já foi gerado ficou no histórico (custo até ali: ${usd(run.totalUsd, run.costEstimated)}). Envie a tarefa de novo para refazer.`;
  }

  // ---------------------------------------------------------------- conversa e roteamento

  /** O Commander lê a mensagem: conversa (barato) ou abre o fluxo do workflow. */
  private async handle(text: string) {
    this.abort = new AbortController();
    const history = this.convo.map((m) => `${m.role === "user" ? "Usuário" : "Commander"}: ${m.text}`).join("\n");
    this.remember("user", text);
    const id = randomUUID();
    let acc = "";
    let mode = "?" as "?" | "chat" | "task";
    const decide = () => {
      const head = acc.trimStart().toUpperCase();
      if (head.startsWith("TAREFA:")) mode = "task";
      else if (head.length >= 7 || !"TAREFA:".startsWith(head)) {
        mode = "chat";
        this.emit({ type: "message", id, role: "commander", text: "", streaming: true }, false);
        this.emit({ type: "delta", target: "message", id, text: acc });
      }
    };
    try {
      const res = await this.call({
        agent: "Commander-router",
        tier: "medium",
        system: ROUTER_SYSTEM,
        prompt: `${history ? `Conversa recente:\n${history}\n\n` : ""}Mensagem do usuário: ${text}`,
        demoTask: text,
        signal: this.abort.signal,
        onDelta: (d) => {
          acc += d;
          if (mode === "?") decide();
          else if (mode === "chat") this.emit({ type: "delta", target: "message", id, text: d });
        },
      });
      this.addChatUsage(res.usage, res.model);
      if (res.text.trimStart().toUpperCase().startsWith("TAREFA:")) {
        await this.execute(text);
        return;
      }
      this.emit({ type: "message", id, role: "commander", text: res.text });
      this.remember("commander", res.text);
    } catch (err) {
      if (err instanceof LlmAbortError) {
        this.addChatUsage(err.partial.usage, err.partial.model);
        const partial = err.partial.text.trim();
        if (mode !== "task") this.emit({ type: "message", id, role: "commander", text: `${partial}${partial ? " " : ""}_(interrompido)_` });
        return;
      }
      this.say("system", `Não consegui falar com o modelo: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // ---------------------------------------------------------------- execução

  private newAgent(runId: string, id: string, name: string, role: string, tier: Tier, papel: Papel, ramo?: string): AgentInfo {
    return {
      id,
      runId,
      name,
      role,
      tier,
      model: this.llm.modelFor(tier),
      status: "idle",
      usage: { input: 0, output: 0, costUsd: 0 },
      papel,
      ...(ramo ? { ramo } : {}),
    };
  }

  private async execute(task: string, resume?: Resume) {
    this.abort = new AbortController();
    this.runAgents = new Map();
    let runId: string;

    if (resume) {
      runId = resume.run.id;
      this.run = resume.run;
      this.guard = new StopGuard(this.cfg.stop, this.now, {
        iterations: resume.run.iterations,
        usd: resume.run.totalUsd,
        activeMs: resume.run.activeMs,
      });
      this.guard.pause(); // quem esperava a aprovação não gasta tempo ativo
      for (const a of resume.agents) this.runAgents.set(a.id, a);
      this.commander = resume.commander;
      if (resume.confirm) this.stopOrphanAgents(resume.agents.filter((a) => a.id !== "commander"));
    } else {
      runId = randomUUID().slice(0, 8);
      this.guard = new StopGuard(this.cfg.stop, this.now);
      this.run = {
        id: runId,
        task,
        workflow: this.wf.name,
        status: "running",
        iterations: 0,
        totalUsd: 0,
        activeMs: 0,
        startedAt: this.now(),
      };
      this.setRun({});
      this.commander = this.newAgent(runId, "commander", "Commander", "orquestrador", "medium", "orquestrador");
      this.setAgent(this.commander, { status: "running", startedAt: this.now() });
      const route = this.wf.nodes
        .flatMap((n) => (n.type === "task" ? [[n.agent, n.tier] as const] : n.type === "join" && n.agent ? [[n.agent, n.tier ?? "medium"] as const] : []))
        .map(([a, t]) => `**${a}** → \`${this.llm.modelFor(t)}\` (${t})`)
        .join(" · ");
      const approval = this.wf.nodes.some((n) => n.type === "approval") ? " Antes de implementar, você aprova o plano." : "";
      this.say("commander", `Entendi como uma tarefa. Vou rodar o workflow \`${this.wf.name}\`: ${route}.${approval}`);
    }

    const guard = this.guard;
    let finalStatus = "done" as RunStatus;
    let stopReason: string | undefined;
    let quiet = false; // já avisou o motivo no chat
    const userStop = () => {
      finalStatus = "interrupted";
      stopReason = "interrompido pelo usuário";
    };

    try {
      let go = true;
      if (resume?.confirm) {
        const d = await this.ask(runId, {
          stepId: RESUME_STEP,
          message: "Retomar a execução interrompida?",
          content: `O app foi fechado no meio da execução. Ela continua de: ${cursorOf(resume.checkpoint.root)}. Os nós já concluídos não são refeitos.`,
        });
        this.emit({ type: "approval", runId, stepId: RESUME_STEP, message: "Retomar a execução interrompida?", status: d.kind === "approve" ? "approved" : "rejected" });
        if (d.kind === "approve") this.say("commander", "Retomando de onde parou.");
        else {
          go = false;
          finalStatus = "interrupted";
          stopReason = "o app foi fechado durante a execução";
          quiet = true;
          this.say("system", this.interruptedText(this.run!));
        }
      }

      let state: Record<string, unknown> = {};
      if (go) {
        const runner = new GraphRun(this.graph, this.host(runId, task), { task, signal: this.abort.signal, checkpoint: resume?.checkpoint });
        const out = await runner.run();
        state = out.state;
        if (out.status === "aborted") userStop();
        else if (out.status === "rejected") {
          if (this.abort.signal.aborted) userStop();
          else {
            finalStatus = "rejected";
            stopReason = "plano rejeitado";
          }
        } else if (out.status === "stopped") {
          finalStatus = "stopped";
          stopReason = out.reason;
        } else if (out.status === "failed") {
          finalStatus = this.abort.signal.aborted ? "interrupted" : "error";
          stopReason = this.abort.signal.aborted ? "interrompido pelo usuário" : out.reason;
        }
      }

      this.setRun({});
      if (quiet) {
        /* motivo já está no chat */
      } else if (finalStatus === "done") await this.summarize(task, state);
      else if (finalStatus === "interrupted") {
        this.say("commander", `Você interrompeu a execução. Custo até aqui: ${usd(guard.spent, guard.costEstimated)}${guard.costEstimated ? " (estimado, pois a chamada foi cortada)" : ""}.`);
      } else this.say("commander", `Execução encerrada: ${stopReason}.`);
    } catch (err) {
      finalStatus = "error";
      stopReason = err instanceof Error ? err.message : String(err);
      this.say("system", `Erro no Commander: ${stopReason}`);
    }

    this.setAgent(this.commander, { status: finalStatus === "done" ? "done" : "idle", endedAt: this.now() });
    this.setRun({ status: finalStatus, stopReason, endedAt: this.now() });
    this.run = undefined;
    this.guard = undefined;
  }

  /** Pausa para o humano: relógio parado, execução em "aguardando aprovação", botões ativos na UI. */
  private async ask(runId: string, a: { stepId: string; message: string; content?: string }): Promise<Decision> {
    const guard = this.guard!;
    // O tempo que o humano leva para ler e decidir não conta no limite de tempo.
    guard.pause();
    this.setRun({ status: "waiting_approval" });
    this.setAgent(this.commander, { status: "waiting" });
    // a promessa precisa existir antes do emit: um ouvinte síncrono (CLI --yes) pode decidir na hora
    const waiting = new Promise<Decision>((resolve) => (this.pending = { resolve }));
    this.emit({ type: "approval", runId, stepId: a.stepId, message: a.message, content: a.content, status: "pending" });
    const d = await waiting;
    guard.resume();
    this.setRun({ status: "running" });
    this.setAgent(this.commander, { status: "running" });
    return d;
  }

  /** O que o motor de grafo pede ao mundo: agentes, aprovações, eventos de nó e checkpoints. */
  private host(runId: string, task: string): GraphHost {
    return {
      task: (req) => (req.node.type === "task" && req.node.cascade ? this.cascadeTask(req, runId, task) : this.agentTask(req, runId, task)),
      approval: (req) => this.approval(req, runId),
      checkpoint: (cp) => this.store.saveCheckpoint(runId, cp),
      event: (e) => this.emit({ type: "node", runId, ...e }),
    };
  }

  private async approval(req: ApprovalRequest, runId: string): Promise<Decision> {
    const n = req.node;
    const base = { type: "approval" as const, runId, stepId: req.path, message: n.message, content: req.content };
    for (;;) {
      const d = await this.ask(runId, base);
      if (d.kind === "approve") {
        this.emit({ ...base, status: "approved" });
        this.say("commander", n.approvedMessage ?? "Plano aprovado. Passando para a implementação.");
        return d;
      }
      if (d.kind === "revise" && req.revise === "limit" && !this.abort?.signal.aborted) {
        this.say("commander", `Já foram ${req.revisions} rodadas de ajustes neste passo (limite do workflow). Aprove ou rejeite.`);
        continue;
      }
      if (d.kind === "revise" && req.revise === "ok") {
        this.emit({ ...base, status: "revised" });
        this.say("commander", `Entendi, vou refazer o plano com seus ajustes: “${d.feedback}”.`);
        return d;
      }
      this.emit({ ...base, status: "rejected" });
      return { kind: "reject" };
    }
  }

  /** Regras globais de parada, contando as chamadas ainda em voo dos ramos paralelos. */
  private guardCheck(): string | null {
    const g = this.guard!;
    const why = g.check();
    if (why) return why;
    const max = this.cfg.stop.maxIterations;
    if (this.inflight > 0 && g.calls + this.inflight >= max) return `limite de ${max} iterações`;
    return null;
  }

  /** Registra uma chamada paga: agente na UI e no SQLite, regras globais e orçamento do ramo. */
  private paid(a: AgentInfo, res: LlmResult, req: TaskRequest, status: "done" | "stopped" = "done") {
    this.setAgent(a, { status, output: res.text, usage: res.usage, model: res.model, endedAt: this.now() });
    const rep = this.guard!.record(res.text, res.usage.costUsd, res.usage.estimated);
    req.budget.charge(res.usage.costUsd);
    this.setRun({});
    return rep;
  }

  private startAgent(req: TaskRequest, runId: string, key: string, name: string, tier: Tier, papel: Papel, role: string) {
    const n = (req.attempts[key] = (req.attempts[key] ?? 0) + 1);
    const agent = this.newAgent(runId, `${key}-${n}`, n > 1 ? `${name} #${n}` : name, role, tier, papel, req.ramo);
    agent.stepId = req.path;
    this.setAgent(agent, { status: "running", startedAt: this.now(), output: "" });
    return { agent, n };
  }

  /** Nó task (ou agente de junção) com uma chamada ao modelo. */
  private async agentTask(req: TaskRequest, runId: string, task: string): Promise<TaskResult> {
    const why = this.guardCheck();
    if (why) return { kind: "stopped", reason: why };
    const { agent, n } = this.startAgent(req, runId, req.path, req.agent, req.tier, req.papel, req.path);
    this.inflight++;
    try {
      const res = await this.call({
        agent: req.agent,
        tier: req.tier,
        system: req.system,
        prompt: req.prompt,
        demoTask: task,
        demoFacts: { feedback: req.feedback || undefined, attempt: n },
        signal: req.signal,
        onDelta: (text) => {
          agent.output = (agent.output ?? "") + text;
          this.emit({ type: "delta", target: "agent", id: agent.id, text });
        },
      });
      const rep = this.paid(agent, res, req);
      return rep ? { kind: "stopped", reason: rep } : { kind: "ok", text: res.text };
    } catch (err) {
      if (err instanceof LlmAbortError) {
        // Parou no meio: o que já foi gerado e o custo da chamada interrompida contam.
        this.paid(agent, err.partial, req, "stopped");
        return { kind: "aborted" };
      }
      const msg = err instanceof Error ? err.message : String(err);
      this.setAgent(agent, { status: "error", error: msg, endedAt: this.now() });
      return req.signal.aborted ? { kind: "aborted" } : { kind: "failed", reason: `${req.agent} falhou: ${msg}` };
    } finally {
      this.inflight--;
    }
  }

  /**
   * Nó task com cascata (T7): usa a mesma `runCascade` do bench. Cada tentativa vira um agente na UI
   * ("Implementer", "Implementer #2"...) e o juiz aparece como agente "Verifier" (papel revisor);
   * tudo passa pelo StopGuard e pelo orçamento do ramo.
   */
  private async cascadeTask(req: TaskRequest, runId: string, task: string): Promise<TaskResult> {
    const node = req.node.type === "task" ? req.node : undefined;
    const cd = node!.cascade!;
    const signal = req.signal;
    const verifyMode = cd.verify ?? "judge";
    let halt: TaskResult | undefined;
    let lastText = "";
    const spec = req.spec ?? task;

    const fail = (a: AgentInfo, err: unknown) => {
      if (err instanceof LlmAbortError) {
        this.paid(a, err.partial, req, "stopped");
        halt = { kind: "aborted" };
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        this.setAgent(a, { status: "error", error: msg, endedAt: this.now() });
        halt = signal.aborted ? { kind: "aborted" } : { kind: "failed", reason: `${a.name} falhou: ${msg}` };
      }
    };
    const blocked = () => {
      const why = this.guardCheck();
      if (why) return { kind: "stopped", reason: why } as TaskResult;
      const b = req.budget.check();
      return b ? ({ kind: "failed", reason: b } as TaskResult) : undefined;
    };

    const out = await runCascade<string>(
      task,
      cd.tiers,
      async (ctx) => {
        halt ??= blocked();
        if (halt) throw new Error("halt");
        const { agent } = this.startAgent(req, runId, req.path, req.agent, ctx.tier, req.papel, req.path);
        if (ctx.attempt > 1) this.say("commander", `O verificador reprovou a tentativa anterior. Subindo para o nível ${ctx.tier} (\`${this.llm.modelFor(ctx.tier)}\`).`);
        this.inflight++;
        try {
          const res = await this.call({
            agent: req.agent,
            tier: ctx.tier,
            system: req.system,
            prompt: `${req.prompt}${ctx.handoff ? `\n\n${ctx.handoff}` : ""}`,
            demoTask: task,
            demoFacts: { feedback: req.feedback || undefined, attempt: ctx.attempt },
            signal,
            onDelta: (text) => {
              agent.output = (agent.output ?? "") + text;
              this.emit({ type: "delta", target: "agent", id: agent.id, text });
            },
          });
          lastText = res.text;
          const rep = this.paid(agent, res, req);
          if (rep) halt = { kind: "stopped", reason: rep };
          return { output: res.text, costUsd: res.usage.costUsd, summary: res.text.slice(0, 200) };
        } catch (err) {
          if (!halt) fail(agent, err);
          throw err;
        } finally {
          this.inflight--;
        }
      },
      async (output) => {
        if (halt) return { ok: true }; // parada pendente: não gasta com juiz
        if (verifyMode === "none") return { ok: true };
        halt = blocked();
        if (halt) return { ok: true };
        const { agent: v } = this.startAgent(req, runId, `${req.path}-verifier`, "Verifier", "medium", "revisor", "verificador");
        this.inflight++;
        try {
          const res = await this.call({
            agent: "Verifier",
            tier: "medium",
            system: JUDGE_SYSTEM_V2,
            prompt: judgePrompt(spec, output),
            demoTask: task,
            signal,
          });
          this.paid(v, res, req);
          const j = parseJudge(res.text);
          // resposta ilegível reprova (falha segura), como no judge.ts
          return { ok: j?.accept ?? false, feedback: j ? j.reason : "resposta do juiz ilegível", costUsd: res.usage.costUsd };
        } catch (err) {
          fail(v, err);
          throw err;
        } finally {
          this.inflight--;
        }
      },
      { maxAttempts: cd.maxAttempts ?? cd.tiers.length, repeatWindow: 2 },
    ).catch((err) => {
      if (halt) return undefined;
      throw err;
    });

    if (halt) return halt;
    if (!out) return { kind: "failed", reason: "cascata sem resultado" };
    if (!out.passed) {
      // última tentativa vale, mas o usuário precisa saber que o verificador não aprovou
      this.say("commander", `O verificador não aprovou nenhuma tentativa (${out.stop}). Entrego a última (nível ${out.finalTier}); confira com cuidado.`);
    }
    return { kind: "ok", text: out.output ?? lastText };
  }

  /** O Commander sintetiza o resultado no chat (nível medium), com os modelos e custos reais. */
  private async summarize(task: string, state: Record<string, unknown>) {
    const guard = this.guard!;
    const why = guard.check();
    if (why) {
      this.say("commander", `Execução concluída, mas sem orçamento para o resumo (${why}).`);
      return;
    }
    const worked = [...this.runAgents.values()].filter((a) => a.id !== "commander" && (a.status === "done" || a.status === "stopped"));
    const total = worked.reduce((s, a) => s + a.usage.costUsd, 0);
    const anyEst = worked.some((a) => a.usage.estimated);
    const rows = worked.map(
      (a) =>
        `- ${a.name} · modelo ${a.model} · nível ${a.tier} · ${a.usage.input + a.usage.output} tokens (${a.usage.input} entrada, ${a.usage.output} saída) · ${usd(a.usage.costUsd, a.usage.estimated)}`,
    );
    const facts = `Dados reais da execução (cite exatamente estes modelos e custos, não invente):\n${rows.join("\n")}\nCusto total dos agentes: ${usd(total, anyEst)}\nTempo ativo: ${(guard.activeMs / 1000).toFixed(0)}s`;
    const sections = Object.entries(this.wf.state)
      .filter(([k, d]) => d.type === "text" && state[k] != null)
      .map(([k, d]) => `${d.label ?? k}:\n${clip(text(state[k]), 2000)}`)
      .join("\n\n");

    const id = randomUUID();
    this.emit({ type: "message", id, role: "commander", text: "", streaming: true }, false);
    const base = { agent: "Commander", tier: "medium" as Tier };
    try {
      const res = await this.call({
        ...base,
        system: "Você é o Commander do Armes. Resuma a execução em português, curto (até 6 linhas), citando os modelos e custos de cada agente e o total, usando só os dados informados.",
        prompt: `Tarefa: ${task}\n\n${facts}\n\n${sections}`,
        demoTask: task,
        demoFacts: {
          agents: worked.map((a) => ({ name: a.name, model: a.model, cost: usd(a.usage.costUsd, a.usage.estimated) })),
          total: usd(total, anyEst),
          outcome: "plano aprovado e código entregue",
        },
        signal: this.abort?.signal,
        onDelta: (t) => this.emit({ type: "delta", target: "message", id, text: t }),
      });
      this.emit({ type: "message", id, role: "commander", text: res.text });
      this.remember("commander", res.text);
      this.commanderPaid(res.usage, res.text);
    } catch (err) {
      if (!(err instanceof LlmAbortError)) throw err;
      const t = err.partial.text.trim();
      this.emit({ type: "message", id, role: "commander", text: `${t}${t ? " " : ""}_(resumo interrompido)_` });
      this.commanderPaid(err.partial.usage, err.partial.text);
    }
  }

  private commanderPaid(u: Usage, text: string) {
    this.guard!.record(text, u.costUsd, u.estimated);
    const c = this.commander.usage;
    this.setAgent(this.commander, {
      usage: {
        input: c.input + u.input,
        output: c.output + u.output,
        costUsd: c.costUsd + u.costUsd,
        ...(c.estimated || u.estimated ? { estimated: true } : {}),
      },
    });
    this.setRun({});
  }
}

/** Arestas de saída de um nó (para a UI desenhar o grafo). */
function edgesOf(n: WorkflowDef["nodes"][number]): string[] {
  switch (n.type) {
    case "route":
      return [...n.cases.map((c) => c.to), n.else];
    case "parallel":
      return [...n.branches.map((b) => b.start), n.join];
    case "loop":
      return [n.body, ...(n.next ? [n.next] : [])];
    case "approval":
      return [...(n.next ? [n.next] : []), ...(n.revise ? [n.revise] : [])];
    case "end":
      return [];
    default:
      return n.next ? [n.next] : [];
  }
}

/** Onde a execução continua (nó atual de cada ramo/subfluxo em andamento). */
function cursorOf(f: Frame, prefix = ""): string {
  if (f.sub) return cursorOf(f.sub.frame, `${prefix}${f.sub.node}/`);
  if (f.par) {
    const open = Object.entries(f.par.branches).filter(([, b]) => b.status !== "done" && b.status !== "failed");
    return open.length ? open.map(([name, b]) => `ramo ${name}: ${cursorOf(b, prefix)}`).join("; ") : `nó ${prefix}${f.at}`;
  }
  return f.at ? `nó ${prefix}${f.at}` : "fim";
}

/** O checkpoint está parado numa aprovação (na raiz ou dentro de subfluxos)? */
function waitingAt(f: Frame, g: CompiledGraph): boolean {
  if (f.sub) {
    const n = g.byId.get(f.sub.node);
    return n?.type === "subflow" ? waitingAt(f.sub.frame, g.flows[n.flow]) : false;
  }
  return !!f.at && g.byId.get(f.at)?.type === "approval";
}
