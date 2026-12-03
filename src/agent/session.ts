import { spawnSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { addUse, costOf, zeroUse, type PriceTier, type TokenUse } from "./pricing.js";
import { ALL_TOOL_NAMES, BASE_PROMPT, CORE_TOOLS, SKILLS, dynamicBlock, skillsFull, skillsIndex, toolSchemas } from "./prefix.js";
import { est } from "./tokens.js";
import { Workspace } from "./tools.js";
import { AUTONOMOUS_POLICY } from "./permissions.js";
import { SIM } from "./scenarios.js";
import { copyDirInto, freshDir, linkDir } from "./fsutil.js";
import type { Layers, Msg, Scenario, SessionMetrics, Step } from "./types.js";

interface Seg { text: string; tokens: number; ephemeral?: boolean }
const seg = (text: string, ephemeral = false): Seg => ({ text, tokens: est(text), ephemeral });

export const serialize = (m: Msg): string =>
  m.role === "assistant"
    ? `A:${m.text ?? ""}${m.toolUse ? `\n[tool ${m.toolUse.name} ${JSON.stringify(m.toolUse.args)}]` : ""}`
    : m.result ? `R(${m.result.tool}):${m.result.content}` : `U:${m.text ?? ""}`;

const isSpec = (name: string, args: Record<string, unknown>) => name === "read_file" && /(^|\/)(TASK|README|SPEC)[^/]*\.md$/i.test(String(args.path));

/** Extrai um "esqueleto" de código: assinaturas, para resumos de subagente. */
export function outline(path: string, content: string): string {
  const lines = content.split("\n");
  const sig = lines.filter((l) => /^\s*(export |async |class |function |interface |type |private |public |constructor|const \w+ = (async )?\(|[a-zA-Z_]+\(.*\)\s*(:\s*\S+\s*)?\{)/.test(l)).slice(0, 40).map((l) => l.trim().slice(0, 140));
  return `## ${path} (${lines.length} linhas)\n${sig.join("\n")}`;
}

export class Session {
  msgs: Msg[] = [];
  turn = 0;
  private prev: string[] = [];
  private nextId = 1;
  private loaded = new Set<string>();
  readonly m: SessionMetrics;
  private overhead = 0;
  private lastCompact = -999;

  constructor(private sc: Scenario, private L: Layers, private ws: Workspace, private scale = 1, private isChild = false) {
    this.m = { turns: 0, toolCalls: 0, use: zeroUse(), costUsd: { opus: 0, sonnet: 0, haiku: 0 }, sideUse: zeroUse(), sideCostUsd: 0, peakRequestTokens: 0, finalRequestTokens: 0, recallFailures: 0, recoveryTurns: 0, compactions: 0, prunedResults: 0, truncatedResults: 0, layerOverheadMs: 0, toolMs: 0 };
    this.msgs.push({ role: "user", text: this.isChild ? `Explore o código e devolva um resumo curto: ${sc.task}` : `Tarefa: ${sc.task}`, turn: 0 });
  }

  // ---------- montagem do pedido ----------
  private buildRequest(): Seg[] {
    const t0 = performance.now();
    const L = this.L;
    const tools = L.lazy ? [...toolSchemas(CORE_TOOLS, this.scale), `índice de ferramentas extras: ${ALL_TOOL_NAMES.slice(CORE_TOOLS.length).join(", ")} (use tool_search para carregar)`] : toolSchemas(ALL_TOOL_NAMES, this.scale);
    const skills = L.lazy ? skillsIndex() + [...this.loaded].map((n) => `\n${SKILLS.find((s) => s.name === n)!.body}`).join("") : skillsFull(this.scale);
    const head: Seg[] = [...tools.map((x) => seg(x)), seg(BASE_PROMPT(this.scale)), seg(skills)];
    const msgs = this.msgs.map((m) => seg(serialize(m)));
    const dyn = dynamicBlock(this.turn);
    const segs = L.stablePrefix ? [...head, ...msgs, seg(dyn, true)] : [...head, seg(dyn), ...msgs];
    this.overhead += performance.now() - t0;
    return segs;
  }

  /** Um turno do modelo: contabiliza tokens de entrada (com cache) e de saída. */
  private modelCall(assistant: Msg | null): void {
    const segs = this.buildRequest();
    const total = segs.reduce((s, x) => s + x.tokens, 0);
    const u = zeroUse();
    if (!this.L.cache) u.input = total;
    else {
      let i = 0;
      while (i < segs.length && !segs[i].ephemeral && i < this.prev.length && segs[i].text === this.prev[i]) i++;
      for (let j = 0; j < segs.length; j++) {
        if (j < i) u.cacheRead += segs[j].tokens;
        else if (segs[j].ephemeral) u.input += segs[j].tokens;
        else u.cacheWrite += segs[j].tokens;
      }
      this.prev = segs.filter((s) => !s.ephemeral).map((s) => s.text);
    }
    u.output = assistant ? est(serialize(assistant)) : 40;
    this.m.use = addUse(this.m.use, u);
    this.m.turns++;
    this.m.peakRequestTokens = Math.max(this.m.peakRequestTokens, total);
    this.m.finalRequestTokens = total;
    for (const t of ["opus", "sonnet", "haiku"] as PriceTier[]) this.m.costUsd[t] += costOf(u, t);
  }

  // ---------- camadas de contexto ----------
  private truncate(text: string): string {
    const lim = this.L.truncate?.maxChars;
    if (!lim || text.length <= lim) return text;
    const t0 = performance.now();
    const keep = Math.floor(lim * 0.45);
    const out = `${text.slice(0, keep)}\n... [${text.length - 2 * keep} caracteres omitidos] ...\n${text.slice(-keep)}`;
    this.m.truncatedResults++;
    this.overhead += performance.now() - t0;
    return out;
  }
  private msgTokens = () => this.msgs.reduce((s, m) => s + est(serialize(m)), 0);
  private pruneOld(): void {
    const P = this.L.prune;
    if (!P) return;
    const t0 = performance.now();
    if (P.mode === "batch" && this.msgTokens() < P.batchTokens) { this.overhead += performance.now() - t0; return; }
    for (const m of this.msgs) {
      const r = m.result;
      if (!r || r.pruned || (this.L.pin && r.pinned) || this.turn - m.turn < P.keep) continue;
      m.result = { ...r, pruned: true, content: `[resultado de ${r.tool} omitido: ~${est(r.content)} tokens; reexecute se precisar]` };
      this.m.prunedResults++;
    }
    this.overhead += performance.now() - t0;
  }
  private compactIfNeeded(): void {
    const C = this.L.compact;
    if (!C || this.msgTokens() < C.trigger || this.turn - this.lastCompact < (C.cooldown ?? 0)) return;
    const t0 = performance.now();
    const keepFrom = Math.max(1, this.msgs.length - C.keepRecent);
    const old = this.msgs.slice(1, keepFrom);
    if (old.length < 4) return;
    const lines: string[] = [];
    const kept: Msg[] = [];
    for (const m of old) {
      if (m.toolUse) lines.push(`- turno ${m.turn}: ${m.toolUse.name} ${JSON.stringify(m.toolUse.args).slice(0, 90)}`);
      else if (m.result) {
        if (this.L.pin && m.result.pinned && !m.result.pruned) kept.push(m);
        else lines.push(`  → ${m.result.content.split("\n").find((l) => l.trim())?.slice(0, 100) ?? ""}`);
      }
    }
    const summary: Msg = { role: "user", summary: true, turn: this.turn, text: `[resumo do histórico compactado]\n${lines.join("\n")}` };
    // custo de gerar o resumo: um modelo leve lê o trecho descartado e escreve o resumo
    const side: TokenUse = { input: old.reduce((s, m) => s + est(serialize(m)), 0), output: est(summary.text!), cacheRead: 0, cacheWrite: 0 };
    this.m.sideUse = addUse(this.m.sideUse, side);
    this.m.sideCostUsd += costOf(side, "haiku");
    this.msgs = [this.msgs[0], summary, ...kept, ...this.msgs.slice(keepFrom)];
    this.m.compactions++;
    this.lastCompact = this.turn;
    this.overhead += performance.now() - t0;
  }

  private has(marker: string): boolean { return this.msgs.some((m) => serialize(m).includes(marker)); }

  // ---------- execução ----------
  private act(name: string, args: Record<string, unknown>, say: string): string {
    const toolUse = { id: `u${this.nextId++}`, name, args };
    const a: Msg = { role: "assistant", text: say, toolUse, turn: this.turn };
    this.modelCall(a);
    this.msgs.push(a);
    const t0 = performance.now();
    let content = this.ws.exec(name === "load_skill" ? "none" : name, args);
    this.m.toolMs += performance.now() - t0;
    this.m.toolCalls++;
    if (name === "load_skill") content = SKILLS.find((s) => s.name === args.name)!.body;
    const pinned = isSpec(name, args);
    if (["bash", "list_dir", "grep"].includes(name) && !(pinned && this.L.pin)) content = this.truncate(content);
    this.msgs.push({ role: "user", turn: this.turn, result: { id: toolUse.id, tool: name, content, pinned } });
    this.turn++;
    this.pruneOld();
    this.compactIfNeeded();
    return content;
  }

  /** Executa os passos. Devolve o motivo de parada, se alguma regra parou a sessão. */
  runSteps(steps: Step[]): string | undefined {
    const recent: string[] = [];
    for (const st of steps) {
      for (const need of st.needs ?? []) {
        if (this.has(need)) continue;
        this.m.recallFailures++;
        const src = this.sc.needSource[need];
        if (src) { this.m.recoveryTurns++; this.act(src.name, src.args, `Preciso reler a fonte de "${need.slice(0, 30)}".`); }
      }
      if (st.skill && this.L.lazy && !this.loaded.has(st.skill)) {
        this.loaded.add(st.skill);
        this.act("load_skill", { name: st.skill }, `Carregando a skill ${st.skill}.`);
      }
      const out = this.act(st.tool.name, st.tool.args, st.say);
      const S = this.L.stop;
      if (S) {
        if (st.tool.name === "bash") recent.push(out.slice(-300).replace(/\d+\.\d+/g, "N"));
        if (this.m.turns >= S.maxTurns) return (this.m.stopReason = "maxTurns");
        if (this.m.costUsd.sonnet + this.m.sideCostUsd >= S.maxUsd) return (this.m.stopReason = "orçamento");
        const w = recent.slice(-S.repeatWindow);
        if (st.tool.name === "bash" && w.length === S.repeatWindow && new Set(w).size === 1 && /\[exit (?:[1-9]|null)/.test(out)) return (this.m.stopReason = "sem progresso (mesma falha repetida)");
      }
    }
    return undefined;
  }

  finish(): SessionMetrics {
    if (!this.m.stopReason) this.modelCall(null);
    this.m.layerOverheadMs = this.overhead;
    return this.m;
  }

  /** Exploração delegada: contexto isolado, devolve só o resumo ao pai. */
  runExploreIsolated(steps: Step[]): string {
    const childLayers: Layers = { cache: true, stablePrefix: true, lazy: true, pin: false };
    const child = new Session({ ...this.sc, task: this.sc.task }, childLayers, this.ws, this.scale, true);
    child.runSteps(steps);
    const cm = child.finish();
    const reads = child.msgs.filter((m) => m.result && m.result.tool === "read_file");
    const paths = child.msgs.filter((m) => m.toolUse?.name === "read_file").map((m) => String(m.toolUse!.args.path));
    const summary = reads.map((m, i) => outline(paths[i] ?? "?", m.result!.content)).join("\n").slice(0, 6000);
    this.m.sideUse = addUse(this.m.sideUse, cm.use);
    this.m.sideCostUsd += costOf(cm.use, this.L.subagents?.tier === "haiku" ? "haiku" : "sonnet");
    this.m.toolCalls += cm.toolCalls;
    this.act("spawn_subagent", { task: "explorar e resumir" }, "Delego a exploração a um subagente.");
    // substitui o resultado vazio da ferramenta pelo resumo do subagente
    this.msgs[this.msgs.length - 1].result!.content = `[resumo do subagente]\n${summary}`;
    return summary;
  }
}

export interface RunOptions { scale?: number; verify?: boolean }

export function runScenario(sc: Scenario, L: Layers, opts: RunOptions = {}): SessionMetrics {
  const dir = `${SIM}/${sc.name}-${Math.random().toString(36).slice(2, 8)}`;
  freshDir(dir); copyDirInto(sc.workspace, dir); linkDir(`${process.cwd()}/node_modules`, `${dir}/node_modules`);
  const ws = new Workspace(dir, { policy: AUTONOMOUS_POLICY });
  const s = new Session(sc, L, ws, opts.scale ?? 1);
  let reason: string | undefined;
  if (L.subagents && sc.steps.some((x) => x.phase === "explore")) {
    const ex = sc.steps.filter((x) => x.phase === "explore");
    const rest = sc.steps.filter((x) => x.phase !== "explore");
    s.runExploreIsolated(ex);
    reason = s.runSteps(rest);
  } else reason = s.runSteps(sc.steps);
  void reason;
  const m = s.finish();
  if (opts.verify && sc.verifyTask) {
    const r = spawnSync("node", ["bench/verify.mjs", sc.verifyTask, dir], { encoding: "utf8" });
    try { const j = JSON.parse(r.stdout); m.verifyScore = j.score; m.verifyFailures = j.failures; } catch { m.verifyScore = -1; }
  }
  return m;
}
