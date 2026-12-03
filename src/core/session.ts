import { randomUUID } from "node:crypto";
import { runCascade } from "../commander/cascade.js";
import { JUDGE_SYSTEM_V2, judgePrompt, parseJudge } from "./loop/judge.js";
import { StopGuard } from "./guard.js";
import { LlmAbortError, type Llm } from "./llm.js";
import type { Store } from "./store.js";
import type { AgentInfo, ArmesConfig, ArmesEvent, RunInfo, StepDef, StoredEvent, Tier, Usage, WorkflowDef } from "./types.js";

type Decision = { kind: "approve" } | { kind: "revise"; feedback: string } | { kind: "reject" };
type AgentStep = Extract<StepDef, { type: "agent" }>;

/** Estado para retomar uma execução que ficou esperando aprovação quando o app fechou. */
interface Resume {
  run: RunInfo;
  outputs: Record<string, string>;
  attempts: Record<string, number>;
  approvalIndex: number;
  commander: AgentInfo;
  agents: AgentInfo[];
}

const usd = (n: number, est = false) => `${est ? "~" : ""}US$ ${n.toFixed(n < 0.001 ? 5 : n < 0.01 ? 4 : 3)}`;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "\n[…cortado]" : s);

const ROUTER_SYSTEM = `Você é o Commander do Armes, orquestrador de agentes de código. Responda em português, de forma curta e direta.
REGRA: se a mensagem do usuário pedir um trabalho concreto (criar, implementar, corrigir, planejar ou projetar algo), responda SOMENTE com "TAREFA:" seguido de um resumo de uma linha, e nada mais.
Para qualquer outra coisa (cumprimentos, perguntas, dúvidas, ideias, conversa), responda normalmente e NÃO abra tarefa.
Como o Armes funciona, se perguntarem: o Planner (modelo pesado) faz o plano, o usuário aprova, e o Implementer (modelo leve) implementa.`;

/**
 * Uma sessão = o chat com o Commander + a execução atual do workflow.
 * O Commander é o orquestrador: conversa, escolhe o modelo de cada agente pelo nível (tier),
 * conduz os passos do grafo, aplica as regras de parada e resume o resultado.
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

  constructor(
    private cfg: ArmesConfig,
    private wf: WorkflowDef,
    private llm: Llm,
    private store: Store,
    opts: { now?: () => number } = {},
  ) {
    this.now = opts.now ?? Date.now;
  }

  get mode() {
    return this.llm.mode;
  }

  info() {
    return {
      mode: this.llm.mode,
      workflow: this.wf.name,
      steps: this.wf.steps.map((s) => ({
        id: s.id,
        type: s.type,
        label: s.type === "agent" ? s.agent : "Aprovação",
        tier: s.type === "agent" ? s.tier : undefined,
      })),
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
   * Chame ao subir. Execuções que ficaram abertas porque o app fechou: se esperavam a aprovação do
   * plano, voltam com os botões ativos (o plano e o custo já pagos não se perdem); as demais
   * (agente no meio da chamada) são encerradas como "interrompidas", com aviso no chat.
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
        this.say("commander", `Retomei a execução “${clip(run.task, 80)}”: o plano já está pronto e aguarda a sua aprovação. Nada foi gasto de novo.`);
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
    if (run.status !== "waiting_approval") return;
    const events = this.store.eventsOf(run.id);
    const lastAp = [...events].reverse().find((e) => e.type === "approval") as Extract<ArmesEvent, { type: "approval" }> | undefined;
    if (lastAp?.status !== "pending") return;
    const approvalIndex = this.wf.steps.findIndex((s) => s.id === lastAp.stepId && s.type === "approval");
    if (approvalIndex < 0) return;

    const latest = new Map<string, AgentInfo>();
    for (const e of events) if (e.type === "agent") latest.set(e.agent.id, e.agent);
    const commander = latest.get("commander");
    if (!commander) return;

    const outputs: Record<string, string> = {};
    const attempts: Record<string, number> = {};
    for (const s of this.store.stepsOf(run.id)) {
      if (s.step_id === "commander") continue;
      attempts[s.step_id] = (attempts[s.step_id] ?? 0) + 1;
      if (s.status === "done" && s.output) outputs[s.step_id] = s.output;
    }
    for (const s of this.wf.steps.slice(0, approvalIndex)) if (s.type === "agent" && !outputs[s.id]) return;
    return { run, outputs, attempts, approvalIndex, commander, agents: [...latest.values()] };
  }

  private interruptOrphan(run: RunInfo) {
    this.run = run;
    const latest = new Map<string, AgentInfo>();
    for (const e of this.store.eventsOf(run.id)) if (e.type === "agent") latest.set(e.agent.id, e.agent);
    for (const a of latest.values()) {
      if (a.status === "running" || a.status === "waiting") {
        this.setAgent(a, { status: a.id === "commander" ? "idle" : "stopped", endedAt: this.now() });
      }
    }
    this.setRun({
      status: "interrupted",
      stopReason: "o app foi fechado durante a execução",
      endedAt: this.now(),
    });
    this.say(
      "system",
      `A execução “${clip(run.task, 80)}” foi interrompida porque o app foi fechado enquanto ela rodava. O que já foi gerado ficou no histórico (custo até ali: ${usd(run.totalUsd, run.costEstimated)}). Envie a tarefa de novo para refazer.`,
    );
    this.run = undefined;
  }

  // ---------------------------------------------------------------- conversa e roteamento

  /** O Commander lê a mensagem: conversa (barato) ou abre o fluxo plano → aprovação → implementação. */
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
      const res = await this.llm.run({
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

  private render(tpl: string, task: string, outputs: Record<string, string>, feedback: string) {
    return tpl
      .replaceAll("{{task}}", task)
      .replaceAll("{{feedback}}", feedback ? `\nAjustes pedidos pelo humano (leve em conta): ${feedback}` : "")
      .replace(/\{\{steps\.([\w-]+)\.output\}\}/g, (_, id) => outputs[id] ?? "")
      .trim();
  }

  private newAgent(runId: string, id: string, name: string, role: string, tier: Tier): AgentInfo {
    return {
      id,
      runId,
      name,
      role,
      tier,
      model: this.llm.modelFor(tier),
      status: "idle",
      usage: { input: 0, output: 0, costUsd: 0 },
    };
  }

  private async execute(task: string, resume?: Resume) {
    this.abort = new AbortController();
    this.runAgents = new Map();
    let runId: string;
    const outputs: Record<string, string> = resume?.outputs ?? {};
    const attempts: Record<string, number> = resume?.attempts ?? {};
    let feedback = "";
    let i = 0;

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
      i = resume.approvalIndex;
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
      this.commander = this.newAgent(runId, "commander", "Commander", "orquestrador", "medium");
      this.setAgent(this.commander, { status: "running", startedAt: this.now() });
      const agents = this.wf.steps.filter((s): s is AgentStep => s.type === "agent");
      const route = agents.map((s) => `**${s.agent}** → \`${this.llm.modelFor(s.tier)}\` (${s.tier})`).join(" · ");
      this.say("commander", `Entendi como uma tarefa. Vou rodar o workflow \`${this.wf.name}\`: ${route}. Antes de implementar, você aprova o plano.`);
    }

    const guard = this.guard;
    let finalStatus = "done" as RunInfo["status"];
    let stopReason: string | undefined;
    const userStop = () => {
      finalStatus = "interrupted";
      stopReason = "interrompido pelo usuário";
    };

    try {
      while (i < this.wf.steps.length) {
        const step = this.wf.steps[i];
        if (this.abort.signal.aborted) {
          userStop();
          break;
        }

        if (step.type === "approval") {
          const content = step.show ? outputs[step.show] : undefined;
          // O tempo que o humano leva para ler e decidir não conta no limite de tempo.
          guard.pause();
          this.setRun({ status: "waiting_approval" });
          this.setAgent(this.commander, { status: "waiting" });
          // a promessa precisa existir antes do emit: um ouvinte síncrono (CLI --yes) pode decidir na hora
          const waiting = new Promise<Decision>((resolve) => (this.pending = { resolve }));
          this.emit({ type: "approval", runId, stepId: step.id, message: step.message, content, status: "pending" });
          const d = await waiting;
          guard.resume();
          this.setRun({ status: "running" });
          this.setAgent(this.commander, { status: "running" });
          if (d.kind === "approve") {
            this.emit({ type: "approval", runId, stepId: step.id, message: step.message, content, status: "approved" });
            this.say("commander", "Plano aprovado. Passando para a implementação.");
            i++;
          } else if (d.kind === "revise" && step.revise) {
            feedback = d.feedback;
            this.emit({ type: "approval", runId, stepId: step.id, message: step.message, content, status: "revised" });
            this.say("commander", `Entendi, vou refazer o plano com seus ajustes: “${d.feedback}”.`);
            i = this.wf.steps.findIndex((s) => s.id === step.revise);
          } else {
            this.emit({ type: "approval", runId, stepId: step.id, message: step.message, content, status: "rejected" });
            if (this.abort.signal.aborted) userStop();
            else {
              finalStatus = "rejected";
              stopReason = "plano rejeitado";
            }
            break;
          }
          continue;
        }

        // passo de agente
        const why = guard.check();
        if (why) {
          finalStatus = "stopped";
          stopReason = why;
          break;
        }
        if (step.cascade) {
          const r = await this.cascadeStep(step, task, outputs, feedback, runId, attempts);
          feedback = "";
          if (r.kind === "aborted") {
            userStop();
            break;
          }
          if (r.kind === "stopped" || r.kind === "failed") {
            finalStatus = r.kind === "failed" ? "error" : "stopped";
            stopReason = r.reason;
            break;
          }
          i++;
          continue;
        }
        const n = (attempts[step.id] = (attempts[step.id] ?? 0) + 1);
        const agent = this.newAgent(runId, `${step.id}-${n}`, n > 1 ? `${step.agent} #${n}` : step.agent, step.id, step.tier);
        agent.stepId = step.id;
        this.setAgent(agent, { status: "running", startedAt: this.now(), output: "" });
        try {
          const res = await this.llm.run({
            agent: step.agent,
            tier: step.tier,
            system: step.system,
            prompt: this.render(step.prompt, task, outputs, feedback),
            demoTask: task,
            demoFacts: { feedback: feedback || undefined, attempt: n },
            signal: this.abort.signal,
            onDelta: (text) => {
              agent.output = (agent.output ?? "") + text;
              this.emit({ type: "delta", target: "agent", id: agent.id, text });
            },
          });
          outputs[step.id] = res.text;
          feedback = "";
          this.setAgent(agent, { status: "done", output: res.text, usage: res.usage, model: res.model, endedAt: this.now() });
          const rep = guard.record(res.text, res.usage.costUsd, res.usage.estimated);
          this.setRun({});
          if (rep) {
            finalStatus = "stopped";
            stopReason = rep;
            break;
          }
          i++;
        } catch (err) {
          if (err instanceof LlmAbortError) {
            // Parou no meio: o que já foi gerado e o custo da chamada interrompida contam.
            const p = err.partial;
            this.setAgent(agent, { status: "stopped", output: p.text, usage: p.usage, model: p.model, endedAt: this.now() });
            guard.record(p.text, p.usage.costUsd, p.usage.estimated);
            userStop();
            break;
          }
          const msg = err instanceof Error ? err.message : String(err);
          this.setAgent(agent, { status: "error", error: msg, endedAt: this.now() });
          if (this.abort.signal.aborted) userStop();
          else {
            finalStatus = "error";
            stopReason = `${step.agent} falhou: ${msg}`;
          }
          break;
        }
      }

      this.setRun({});
      if (finalStatus === "done") await this.summarize(task, outputs);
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

  /**
   * Passo de agente com cascata (T7): usa a mesma `runCascade` do bench. Cada tentativa vira um agente na UI
   * ("Implementer", "Implementer #2"...) e o juiz aparece como agente "Verifier"; tudo passa pelo StopGuard.
   */
  private async cascadeStep(
    step: AgentStep,
    task: string,
    outputs: Record<string, string>,
    feedback: string,
    runId: string,
    attempts: Record<string, number>,
  ): Promise<{ kind: "ok" } | { kind: "stopped" | "failed"; reason: string } | { kind: "aborted" }> {
    const cd = step.cascade!;
    const guard = this.guard!;
    const signal = this.abort!.signal;
    const verifyMode = cd.verify ?? "judge";
    let halt: { kind: "stopped" | "failed"; reason: string } | { kind: "aborted" } | undefined;
    let lastText = "";
    const spec = `${task}\n\nPlano aprovado:\n${outputs.plan ?? ""}`;

    const paid = (a: AgentInfo, res: { text: string; model: string; usage: Usage }) => {
      this.setAgent(a, { status: "done", output: res.text, usage: res.usage, model: res.model, endedAt: this.now() });
      const rep = guard.record(res.text, res.usage.costUsd, res.usage.estimated);
      this.setRun({});
      return rep;
    };
    const fail = (a: AgentInfo, err: unknown) => {
      if (err instanceof LlmAbortError) {
        const p = err.partial;
        this.setAgent(a, { status: "stopped", output: p.text, usage: p.usage, model: p.model, endedAt: this.now() });
        guard.record(p.text, p.usage.costUsd, p.usage.estimated);
        halt = { kind: "aborted" };
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        this.setAgent(a, { status: "error", error: msg, endedAt: this.now() });
        halt = signal.aborted ? { kind: "aborted" } : { kind: "failed", reason: `${a.name} falhou: ${msg}` };
      }
    };

    const out = await runCascade<string>(
      task,
      cd.tiers,
      async (ctx) => {
        const why = guard.check();
        if (why) {
          halt = { kind: "stopped", reason: why };
          throw new Error("halt");
        }
        const n = (attempts[step.id] = (attempts[step.id] ?? 0) + 1);
        const agent = this.newAgent(runId, `${step.id}-${n}`, n > 1 ? `${step.agent} #${n}` : step.agent, step.id, ctx.tier);
        agent.stepId = step.id;
        this.setAgent(agent, { status: "running", startedAt: this.now(), output: "" });
        if (ctx.attempt > 1) this.say("commander", `O verificador reprovou a tentativa anterior. Subindo para o nível ${ctx.tier} (\`${this.llm.modelFor(ctx.tier)}\`).`);
        try {
          const res = await this.llm.run({
            agent: step.agent,
            tier: ctx.tier,
            system: step.system,
            prompt: `${this.render(step.prompt, task, outputs, feedback)}${ctx.handoff ? `\n\n${ctx.handoff}` : ""}`,
            demoTask: task,
            demoFacts: { feedback: feedback || undefined, attempt: ctx.attempt },
            signal,
            onDelta: (text) => {
              agent.output = (agent.output ?? "") + text;
              this.emit({ type: "delta", target: "agent", id: agent.id, text });
            },
          });
          lastText = res.text;
          const rep = paid(agent, res);
          if (rep) halt = { kind: "stopped", reason: rep };
          return { output: res.text, costUsd: res.usage.costUsd, summary: res.text.slice(0, 200) };
        } catch (err) {
          if (!halt) fail(agent, err);
          throw err;
        }
      },
      async (output) => {
        if (halt) return { ok: true }; // parada pendente: não gasta com juiz
        if (verifyMode === "none") return { ok: true };
        const why = guard.check();
        if (why) {
          halt = { kind: "stopped", reason: why };
          return { ok: true };
        }
        const n = (attempts[`${step.id}-verifier`] = (attempts[`${step.id}-verifier`] ?? 0) + 1);
        const v = this.newAgent(runId, `${step.id}-verifier-${n}`, n > 1 ? `Verifier #${n}` : "Verifier", "verificador", "medium");
        v.stepId = step.id;
        this.setAgent(v, { status: "running", startedAt: this.now() });
        try {
          const res = await this.llm.run({
            agent: "Verifier",
            tier: "medium",
            system: JUDGE_SYSTEM_V2,
            prompt: judgePrompt(spec, output),
            demoTask: task,
            signal,
          });
          paid(v, res);
          const j = parseJudge(res.text);
          // resposta ilegível reprova (falha segura), como no judge.ts
          return { ok: j?.accept ?? false, feedback: j ? j.reason : "resposta do juiz ilegível", costUsd: res.usage.costUsd };
        } catch (err) {
          fail(v, err);
          throw err;
        }
      },
      { maxAttempts: cd.maxAttempts ?? cd.tiers.length, repeatWindow: 2 },
    ).catch((err) => {
      if (halt) return undefined;
      throw err;
    });

    if (halt) return halt;
    if (!out) return { kind: "failed", reason: "cascata sem resultado" };
    outputs[step.id] = out.output ?? lastText;
    if (!out.passed) {
      // última tentativa vale, mas o usuário precisa saber que o verificador não aprovou
      this.say("commander", `O verificador não aprovou nenhuma tentativa (${out.stop}). Entrego a última (nível ${out.finalTier}); confira com cuidado.`);
    }
    return { kind: "ok" };
  }

  /** O Commander sintetiza o resultado no chat (nível medium), com os modelos e custos reais. */
  private async summarize(task: string, outputs: Record<string, string>) {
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

    const id = randomUUID();
    this.emit({ type: "message", id, role: "commander", text: "", streaming: true }, false);
    const base = { agent: "Commander", tier: "medium" as Tier };
    try {
      const res = await this.llm.run({
        ...base,
        system: "Você é o Commander do Armes. Resuma a execução em português, curto (até 6 linhas), citando os modelos e custos de cada agente e o total, usando só os dados informados.",
        prompt: `Tarefa: ${task}\n\n${facts}\n\nPlano:\n${clip(outputs.plan ?? "", 2000)}\n\nImplementação:\n${clip(outputs.implement ?? "", 2000)}`,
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
