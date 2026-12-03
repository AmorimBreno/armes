import { randomUUID } from "node:crypto";
import { StopGuard } from "./guard.js";
import type { Llm } from "./llm.js";
import type { Store } from "./store.js";
import type { AgentInfo, ArmesConfig, ArmesEvent, RunInfo, StepDef, StoredEvent, Tier, WorkflowDef } from "./types.js";

type Decision = { kind: "approve" } | { kind: "revise"; feedback: string } | { kind: "reject" };

const brl = (n: number) => `US$ ${n.toFixed(n < 0.001 ? 5 : n < 0.01 ? 4 : 3)}`;

/**
 * Uma sessão = o chat com o Commander + a execução atual do workflow.
 * O Commander é o orquestrador: escolhe o modelo de cada agente pelo nível (tier),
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

  constructor(
    private cfg: ArmesConfig,
    private wf: WorkflowDef,
    private llm: Llm,
    private store: Store,
  ) {}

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

  private emit(e: ArmesEvent) {
    const persist = e.type !== "delta";
    const out = persist ? this.store.appendEvent(this.run?.id, e) : e;
    for (const l of this.listeners) l(out);
  }

  private say(role: "commander" | "system", text: string) {
    this.emit({ type: "message", id: randomUUID(), role, text });
  }

  private setAgent(a: AgentInfo, patch: Partial<AgentInfo>) {
    Object.assign(a, patch);
    this.emit({ type: "agent", agent: { ...a, usage: { ...a.usage } } });
    if (a.id !== "commander" && this.run) this.store.saveStep(this.run.id, a);
  }

  private setRun(patch: Partial<RunInfo>) {
    Object.assign(this.run!, patch);
    this.store.saveRun(this.run!);
    this.emit({ type: "run", run: { ...this.run! } });
  }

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
          : "Ainda estou executando a tarefa anterior. Espere terminar ou clique em Parar.",
      );
      return;
    }
    this.busy = true;
    void this.execute(t).finally(() => {
      this.busy = false;
      this.pending = undefined;
    });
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

  private async execute(task: string) {
    const runId = randomUUID().slice(0, 8);
    this.guard = new StopGuard(this.cfg.stop);
    this.abort = new AbortController();
    this.run = {
      id: runId,
      task,
      workflow: this.wf.name,
      status: "running",
      iterations: 0,
      totalUsd: 0,
      startedAt: Date.now(),
    };
    this.setRun({});
    this.commander = this.newAgent(runId, "commander", "Commander", "orquestrador", "medium");
    this.setAgent(this.commander, { status: "running", startedAt: Date.now() });

    const agents = this.wf.steps.filter((s): s is Extract<StepDef, { type: "agent" }> => s.type === "agent");
    const route = agents.map((s) => `**${s.agent}** → \`${this.llm.modelFor(s.tier)}\` (${s.tier})`).join(" · ");
    this.say("commander", `Recebi a tarefa. Vou rodar o workflow \`${this.wf.name}\`: ${route}. Antes de implementar, você aprova o plano.`);

    const outputs: Record<string, string> = {};
    const attempts: Record<string, number> = {};
    let feedback = "";
    let i = 0;
    let finalStatus: RunInfo["status"] = "done";
    let stopReason: string | undefined;

    try {
      while (i < this.wf.steps.length) {
        const step = this.wf.steps[i];
        if (this.abort.signal.aborted) {
          finalStatus = "stopped";
          stopReason = "interrompido pelo usuário";
          break;
        }

        if (step.type === "approval") {
          const content = step.show ? outputs[step.show] : undefined;
          this.setRun({ status: "waiting_approval" });
          this.setAgent(this.commander, { status: "waiting" });
          // a promessa precisa existir antes do emit: um ouvinte síncrono (CLI --yes) pode decidir na hora
          const waiting = new Promise<Decision>((resolve) => (this.pending = { resolve }));
          this.emit({ type: "approval", runId, stepId: step.id, message: step.message, content, status: "pending" });
          const d = await waiting;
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
            finalStatus = this.abort.signal.aborted ? "stopped" : "rejected";
            stopReason = this.abort.signal.aborted ? "interrompido pelo usuário" : "plano rejeitado";
            break;
          }
          continue;
        }

        // passo de agente
        const why = this.guard.check();
        if (why) {
          finalStatus = "stopped";
          stopReason = why;
          break;
        }
        const n = (attempts[step.id] = (attempts[step.id] ?? 0) + 1);
        const agent = this.newAgent(runId, `${step.id}-${n}`, n > 1 ? `${step.agent} #${n}` : step.agent, step.id, step.tier);
        agent.stepId = step.id;
        this.setAgent(agent, { status: "running", startedAt: Date.now(), output: "" });
        try {
          const res = await this.llm.run({
            agent: step.agent,
            tier: step.tier,
            system: step.system,
            prompt: this.render(step.prompt, task, outputs, feedback),
            demoTask: task,
            signal: this.abort.signal,
            onDelta: (text) => {
              agent.output = (agent.output ?? "") + text;
              this.emit({ type: "delta", target: "agent", id: agent.id, text });
            },
          });
          outputs[step.id] = res.text;
          feedback = "";
          this.setAgent(agent, { status: "done", output: res.text, usage: res.usage, model: res.model, endedAt: Date.now() });
          const rep = this.guard.record(res.text, res.usage.costUsd);
          this.setRun({ iterations: this.guard.calls, totalUsd: this.guard.spent });
          if (rep) {
            finalStatus = "stopped";
            stopReason = rep;
            break;
          }
          i++;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          this.setAgent(agent, { status: "error", error: msg, endedAt: Date.now() });
          if (this.abort.signal.aborted) {
            finalStatus = "stopped";
            stopReason = "interrompido pelo usuário";
          } else {
            finalStatus = "error";
            stopReason = `${step.agent} falhou: ${msg}`;
          }
          break;
        }
      }

      if (finalStatus === "done") await this.summarize(task, outputs);
      else this.say("commander", `Execução encerrada: ${stopReason}.`);
    } catch (err) {
      finalStatus = "error";
      stopReason = err instanceof Error ? err.message : String(err);
      this.say("system", `Erro no Commander: ${stopReason}`);
    }

    this.setAgent(this.commander, { status: finalStatus === "done" ? "done" : "idle", endedAt: Date.now() });
    this.setRun({ status: finalStatus, stopReason, endedAt: Date.now(), iterations: this.guard.calls, totalUsd: this.guard.spent });
  }

  /** O Commander sintetiza o resultado no chat (nível medium). */
  private async summarize(task: string, outputs: Record<string, string>) {
    const why = this.guard!.check();
    if (why) {
      this.say("commander", `Execução concluída, mas sem orçamento para o resumo (${why}).`);
      return;
    }
    const steps = this.store.stepsOf(this.run!.id) as any[];
    const last = (name: string) => [...steps].reverse().find((s) => s.agent.startsWith(name));
    const p = last("Planner");
    const m = last("Implementer");
    const id = randomUUID();
    this.emit({ type: "message", id, role: "commander", text: "", streaming: true });
    let text = "";
    const res = await this.llm.run({
      agent: "Commander",
      tier: "medium",
      system: "Você é o Commander do Armes. Resuma a execução em português, curto, citando modelos e custos.",
      prompt: `Tarefa: ${task}\n\nPlano:\n${outputs.plan ?? ""}\n\nImplementação:\n${outputs.implement ?? ""}`,
      demoTask: task,
      demoFacts: {
        planModel: p?.model,
        planCost: p ? brl(p.cost_usd) : undefined,
        implModel: m?.model,
        implCost: m ? brl(m.cost_usd) : undefined,
        outcome: "plano aprovado e código entregue",
      },
      signal: this.abort?.signal,
      onDelta: (t) => {
        text += t;
        this.emit({ type: "delta", target: "message", id, text: t });
      },
    });
    this.emit({ type: "message", id, role: "commander", text: res.text });
    this.guard!.record(res.text, res.usage.costUsd);
    const c = this.commander.usage;
    this.setAgent(this.commander, {
      usage: { input: c.input + res.usage.input, output: c.output + res.usage.output, costUsd: c.costUsd + res.usage.costUsd },
    });
  }
}
