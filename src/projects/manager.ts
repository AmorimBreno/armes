import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { AuditLog } from "../agent/permissions.js";
import { normalizeGraph } from "../core/graph/normalize.js";
import type { Llm } from "../core/llm.js";
import { Session, type SessionOptions } from "../core/session.js";
import { PROJECT_SESSION_PREFIX, type Store } from "../core/store.js";
import {
  FINAL_RUN,
  PERMISSION_MODES,
  type AgentInfo,
  type ArmesConfig,
  type PermissionMode,
  type RunInfo,
  type WorkflowDef,
} from "../core/types.js";
import { loadBancadas, promptDoAgente, TIPOS_PROJETO, type BancadaDef, type BancadaIssue, type TipoProjeto } from "../workbench/bancada.js";
import { createSnapshot } from "../workbench/git-snapshot.js";
import { listTree, readProjectFile } from "./files.js";
import { ProjectStore, type Ask, type BenchAgent, type BenchRow, type ProjectMessage, type ProjectRow, type ProjectStatus } from "./store.js";

/**
 * Camada de projetos (docs/API.md): projetos com pasta própria, instâncias projeto × bancada, chat do projeto e
 * execução das bancadas. Cada projeto tem uma `Session` do núcleo para o chat (`projeto:<id>:chat`) e uma por
 * bancada (`projeto:<id>:bancada:<bid>`), criadas sob demanda, com `project` = pasta do projeto. Os gastos reais
 * vêm dessas sessões (tabelas `runs` e `sessions` do `Store`).
 */

/** Erro com código HTTP e mensagem em português (sem caminhos da máquina). */
export class ProjectError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
    this.name = "ProjectError";
  }
}

/** Bancadas que cada tipo de projeto anuncia (mesma lista do front: app-data.js FALLBACK_SET / ProjectArt.META). */
export const BANCADAS_DO_TIPO: Record<TipoProjeto, [string, string][]> = {
  web: [["Front-end", "layout"], ["Banco de dados", "database"], ["API", "api"]],
  mobile: [["Interface", "layout"], ["API", "api"], ["Publicação", "cloud"]],
  hardware: [["Esquemático", "file"], ["Firmware", "code"], ["Placa", "server"]],
};

const KIND_TXT: Record<TipoProjeto, string> = { web: "um aplicativo web", mobile: "um aplicativo de celular", hardware: "um projeto de hardware" };
const COLORS = ["blue", "orange", "green", "violet", "brown"];
/** janela de contexto usada para a porcentagem (200 mil tokens, ~4 caracteres por token) */
const CTX_TOKENS = 200_000;
const MAX_NAME = 80;
const MAX_SUMMARY = 2000;
export const MAX_MESSAGE = 20_000;

/** Mesmo slug do front (app-data.js). */
export const slugify = (t: string) =>
  String(t)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const listPt = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} e ${a[a.length - 1]}` : (a[0] ?? ""));

export const chatSessionId = (pid: string) => `${PROJECT_SESSION_PREFIX}${pid}:chat`;
export const benchSessionId = (pid: string, bid: string) => `${PROJECT_SESSION_PREFIX}${pid}:bancada:${bid}`;

export interface ProjectManagerOptions {
  cfg: ArmesConfig;
  /** Store do núcleo: sessões, execuções e gastos */
  store: Store;
  projects: ProjectStore;
  /** um `Llm` por sessão (no modo demo o provedor falso guarda uma resposta por vez) */
  makeLlm: () => Llm;
  /** pasta onde nascem as pastas dos projetos (`<dir>/<slug>`) */
  projectsDir: string;
  /** biblioteca de bancadas (`bancadas/`) */
  bancadasDir: string;
  /** workflow do chat do projeto (o mesmo da config) */
  chatWorkflow: WorkflowDef;
  audit?: AuditLog;
  askTimeoutMs?: number;
  toolDriver?: SessionOptions["toolDriver"];
  now?: () => number;
  /** modo de permissão de projetos novos (padrão: acceptEdits) */
  defaultPermissionMode?: PermissionMode;
}

interface Handle {
  session: Session;
  off: () => void;
  /** a chave mudou: recriar quando ficar livre */
  stale?: boolean;
}

interface Live {
  chat?: Handle;
  benches: Map<string, Handle>;
  /** perguntas abertas que seguram o projeto (aprovações e permissões) */
  waiting: Set<string>;
  /** execução atual de cada sessão (para zerar a estimativa de contexto a cada execução nova) */
  runs: Map<string, string>;
  lastStatus?: ProjectStatus;
  lastTotal?: number;
}

export type ProjectEvent = Record<string, unknown> & { type: string; seq?: number; project: string };

export class ProjectManager {
  private lives = new Map<string, Live>();
  private listeners = new Map<string, Set<(e: ProjectEvent) => void>>();
  private lib: { bancadas: BancadaDef[]; issues: BancadaIssue[] };
  private now: () => number;
  private makeLlm: () => Llm;

  constructor(private o: ProjectManagerOptions) {
    this.now = o.now ?? Date.now;
    this.makeLlm = o.makeLlm;
    mkdirSync(o.projectsDir, { recursive: true });
    this.lib = loadBancadas(o.bancadasDir);
    this.reconcile();
  }

  // ---------------------------------------------------------------- biblioteca

  reloadLibrary() {
    this.lib = loadBancadas(this.o.bancadasDir);
  }

  private def(id: string): BancadaDef | undefined {
    return this.lib.bancadas.find((b) => b.id === id);
  }

  /** Biblioteca resumida para a API (sem caminhos da máquina). */
  library() {
    const hide = (m: string) => m.split(resolve(this.o.bancadasDir)).join("bancadas");
    return {
      bancadas: this.lib.bancadas.map((b) => ({
        id: b.id,
        nome: b.nome,
        nomeCurto: b.nomeCurto,
        icone: b.icone,
        descricao: b.descricao,
        versao: b.versao,
        tipos: b.tipos,
        etapas: b.etapas,
        ...(b.skills ? { skills: b.skills.usar ?? "todas" } : {}),
        agentes: b.agentes.map((a) => ({
          id: a.id,
          papel: a.papel,
          principal: a.principal,
          tier: a.tier,
          ...(a.modelo ? { modelo: a.modelo } : {}),
          ferramentas: a.ferramentas,
          ...(a.gravarEm ? { gravarEm: a.gravarEm } : {}),
          ...(a.skills ? { skills: a.skills } : {}),
        })),
      })),
      issues: this.lib.issues.map((i) => ({ bancada: i.bancada, message: hide(i.message) })),
    };
  }

  // ---------------------------------------------------------------- chave (troca do Llm)

  /** Nova fábrica de `Llm` (ex.: a chave chegou). Sessões livres são refeitas na próxima vez; as ocupadas, quando terminarem. */
  setLlmFactory(make: () => Llm) {
    this.makeLlm = make;
    for (const live of this.lives.values()) {
      for (const [k, h] of [["chat", live.chat] as const, ...[...live.benches].map(([bid, h]) => [bid, h] as const)]) {
        if (!h) continue;
        if (h.session.isBusy) h.stale = true;
        else {
          h.off();
          if (k === "chat") live.chat = undefined;
          else live.benches.delete(k);
        }
      }
    }
  }

  // ---------------------------------------------------------------- eventos

  subscribe(pid: string, fn: (e: ProjectEvent) => void) {
    let set = this.listeners.get(pid);
    if (!set) this.listeners.set(pid, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }

  history(pid: string, after = 0): ProjectEvent[] {
    return this.o.projects.events(pid, after) as ProjectEvent[];
  }

  private emit(pid: string, payload: Record<string, unknown> & { type: string }, persist = true) {
    const out: ProjectEvent = persist ? { ...payload, ...this.o.projects.appendEvent(pid, payload), project: pid } : { ...payload, project: pid };
    for (const l of this.listeners.get(pid) ?? []) l(out);
  }

  // ---------------------------------------------------------------- projetos

  private row(id: string): ProjectRow {
    const r = typeof id === "string" ? this.o.projects.getProject(id) : undefined;
    if (!r) throw new ProjectError("projeto não encontrado", 404);
    return r;
  }

  private active(id: string): ProjectRow {
    const r = this.row(id);
    if (r.archived) throw new ProjectError("projeto arquivado: restaure antes (PATCH com archived: false)", 409);
    return r;
  }

  dirOf(r: ProjectRow) {
    return join(this.o.projectsDir, r.slug);
  }

  private live(pid: string): Live {
    let l = this.lives.get(pid);
    if (!l) this.lives.set(pid, (l = { benches: new Map(), waiting: new Set(), runs: new Map() }));
    return l;
  }

  create(input: { name?: unknown; kind?: unknown; summary?: unknown; permissionMode?: unknown }) {
    const name = typeof input.name === "string" ? input.name.replace(/\s+/g, " ").trim() : "";
    if (!name) throw new ProjectError("informe o nome do projeto (name)");
    if (name.length > MAX_NAME) throw new ProjectError(`nome longo demais (máximo ${MAX_NAME} caracteres)`);
    if (!TIPOS_PROJETO.includes(input.kind as TipoProjeto)) throw new ProjectError(`tipo inválido (kind): use ${TIPOS_PROJETO.join(", ")}`);
    const kind = input.kind as TipoProjeto;
    if (input.summary !== undefined && typeof input.summary !== "string") throw new ProjectError("summary precisa ser texto");
    const summary = ((input.summary as string | undefined) ?? "").trim();
    if (summary.length > MAX_SUMMARY) throw new ProjectError(`resumo longo demais (máximo ${MAX_SUMMARY} caracteres)`);
    const permissionMode = this.checkMode(input.permissionMode) ?? this.o.defaultPermissionMode ?? "acceptEdits";

    const base = slugify(name).slice(0, 48).replace(/-+$/, "") || "projeto";
    let slug = base;
    for (let i = 2; this.o.projects.slugTaken(slug) || this.dirBusy(join(this.o.projectsDir, slug)); i++) slug = `${base}-${i}`;
    const t = this.now();
    const row: ProjectRow = {
      id: `p-${randomUUID().slice(0, 8)}`,
      slug,
      name,
      kind,
      status: "draft",
      summary,
      createdAt: t,
      updatedAt: t,
      archived: false,
      permissionMode,
      decisions: [],
      filesChars: 0,
      toolsChars: 0,
    };
    const dir = this.dirOf(row);
    mkdirSync(dir, { recursive: true });
    ensureGitignore(dir);
    if (!existsSync(join(dir, "README.md"))) writeFileSync(join(dir, "README.md"), `# ${name}\n\n${summary || "Projeto criado no Armes."}\n`);
    this.o.projects.insertProject(row);

    const benches = BANCADAS_DO_TIPO[kind].map(([bname, icon]): BenchRow => {
      const id = slugify(bname);
      const def = this.def(id);
      return {
        id,
        name: def?.nome ?? bname,
        short: def?.nomeCurto ?? bname,
        icon,
        definida: !!def,
        ...(def ? { versao: def.versao } : {}),
        state: "idle",
        steps: (def?.etapas ?? []).map((t) => ({ t, done: false })),
        agents: [],
        decisions: [],
        files: [],
        diagrams: [],
        snapshots: [],
      };
    });
    benches.forEach((b, i) => this.o.projects.saveBench(row.id, i, b));

    const sum = summary ? ` Li o seu resumo: “${clip(summary, 160)}”.` : " Você não escreveu um resumo, então começo só pelo tipo e pelo nome.";
    const opts = ["Desenhar a arquitetura", "Mapear o fluxo de uso", "Montar o plano de execução"];
    this.saveMessage(row.id, {
      id: randomUUID(),
      from: "ai",
      t: `Criei o projeto ${name}, ${KIND_TXT[kind]}, com as bancadas ${listPt(benches.map((b) => b.name))}.${sum} Antes de montar o plano, me diga por onde começamos.`,
      ts: t,
      ask: {
        q: "Por onde você quer começar?",
        opts,
        picked: null,
        kind: "menu",
        bench: benches[0]?.id,
        runs: ["Desenhe a arquitetura do projeto", "Mapeie o fluxo de uso do projeto", "Monte o plano de execução do projeto"],
      },
    });
    this.touch(row.id);
    return this.view(row.id);
  }

  private dirBusy(dir: string) {
    try {
      return existsSync(dir) && readdirSync(dir).length > 0;
    } catch {
      return true;
    }
  }

  private checkMode(m: unknown): PermissionMode | undefined {
    if (m === undefined) return undefined;
    if (!PERMISSION_MODES.includes(m as PermissionMode)) throw new ProjectError(`modo de permissão inválido: use ${PERMISSION_MODES.join(", ")}`);
    return m as PermissionMode;
  }

  list(includeArchived = false) {
    return this.o.projects
      .listProjects()
      .filter((r) => includeArchived || !r.archived)
      .map((r) => this.summary(r));
  }

  private summary(r: ProjectRow, benches = this.o.projects.benches(r.id)) {
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      kind: r.kind,
      status: this.status(r, benches),
      summary: r.summary,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      archived: r.archived,
      ctx: this.ctx(r, benches).ctx,
      cost: { total: this.cost(r, benches).total },
      benches: benches.map((b) => ({ id: b.id, name: b.name, state: b.state, progress: progress(b) })),
      agentsWorking: benches.reduce((n, b) => n + b.agents.filter((a) => a.state === "working").length, 0),
    };
  }

  /** Projeto inteiro no formato do front (CONTRATO.md / app-data.js), com a árvore da pasta. */
  view(id: string) {
    const r = this.row(id);
    const benches = this.o.projects.benches(r.id);
    const status = this.status(r, benches);
    const { tree, truncated } = listTree(this.dirOf(r));
    const ctx = this.ctx(r, benches);
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      kind: r.kind,
      status,
      summary: r.summary,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      archived: r.archived,
      permissionMode: r.permissionMode,
      ctx: ctx.ctx,
      ctxParts: ctx.parts,
      cost: this.cost(r, benches),
      benches: benches.map(benchView),
      steps: this.steps(r, benches, status),
      decisions: r.decisions.map(({ q, a }) => ({ q, a })),
      tree,
      ...(truncated ? { treeTruncated: true } : {}),
      messages: this.o.projects.messages(r.id),
    };
  }

  update(id: string, patch: { name?: unknown; summary?: unknown; permissionMode?: unknown; archived?: unknown }) {
    const r = this.row(id);
    const known = ["name", "summary", "permissionMode", "archived"];
    const extra = Object.keys(patch).filter((k) => !known.includes(k));
    if (extra.length) throw new ProjectError(`campos não aceitos: ${extra.join(", ")} (use ${known.join(", ")})`);
    if (patch.archived !== undefined) {
      if (typeof patch.archived !== "boolean") throw new ProjectError("archived precisa ser true ou false");
      if (patch.archived) return this.archive(id);
      r.archived = false;
    } else if (r.archived) throw new ProjectError("projeto arquivado: restaure antes (archived: false)", 409);
    if (patch.name !== undefined) {
      const name = typeof patch.name === "string" ? patch.name.replace(/\s+/g, " ").trim() : "";
      if (!name) throw new ProjectError("o nome não pode ficar vazio");
      if (name.length > MAX_NAME) throw new ProjectError(`nome longo demais (máximo ${MAX_NAME} caracteres)`);
      r.name = name; // a pasta (slug) não muda: os caminhos dos arquivos continuam valendo
    }
    if (patch.summary !== undefined) {
      if (typeof patch.summary !== "string") throw new ProjectError("summary precisa ser texto");
      if (patch.summary.length > MAX_SUMMARY) throw new ProjectError(`resumo longo demais (máximo ${MAX_SUMMARY} caracteres)`);
      r.summary = patch.summary.trim();
    }
    const mode = this.checkMode(patch.permissionMode);
    if (mode && mode !== r.permissionMode) {
      r.permissionMode = mode;
      const live = this.lives.get(id);
      for (const h of [live?.chat, ...(live ? live.benches.values() : [])]) h?.session.setPermissionMode(mode);
    }
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    this.touch(id, true);
    return this.view(id);
  }

  /** Arquivar: para o que estiver rodando e tira o projeto da lista. Nada é apagado (nem a pasta). */
  archive(id: string) {
    const r = this.row(id);
    this.stop(id);
    r.archived = true;
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    this.touch(id, true);
    return this.view(id);
  }

  tree(id: string) {
    const r = this.row(id);
    return listTree(this.dirOf(r));
  }

  file(id: string, path: unknown) {
    const r = this.row(id);
    return readProjectFile(this.dirOf(r), typeof path === "string" ? path : "");
  }

  // ---------------------------------------------------------------- estado derivado

  private status(r: ProjectRow, benches: BenchRow[]): ProjectStatus {
    const live = this.lives.get(r.id);
    if (benches.some((b) => b.state === "waiting") || live?.waiting.size) return "waiting";
    if (benches.some((b) => b.state === "running") || live?.chat?.session.isBusy) return "running";
    if (benches.length && benches.every((b) => b.state === "done")) return "done";
    return r.status === "draft" ? "draft" : "running";
  }

  /** Etapas do projeto: Escopo, uma por bancada, Integração, Entrega (mesma regra de app-data.js `stepsOf`). */
  private steps(r: ProjectRow, benches: BenchRow[], status: ProjectStatus) {
    const map = { done: "done", running: "now", waiting: "now", idle: "todo" } as const;
    const started = benches.some((b) => b.state !== "idle") || r.status !== "draft";
    const allDone = benches.length > 0 && benches.every((b) => b.state === "done");
    return [
      { n: "Escopo", s: started ? "done" : "now" },
      ...benches.map((b) => ({ n: b.name, s: map[b.state], b: b.id })),
      { n: "Integração", s: allDone ? (status === "done" ? "done" : "now") : "todo" },
      { n: "Entrega", s: status === "done" ? "done" : "todo" },
    ];
  }

  /** Custo real por parte: cada bancada que já rodou e o Chat (execuções + conversa das sessões do projeto). */
  cost(r: ProjectRow, benches = this.o.projects.benches(r.id)) {
    const usd = (sid: string) => {
      const s = this.o.store.getSession(sid);
      return s ? s.runsUsd + s.chatUsd : undefined;
    };
    const parts: [string, number][] = [];
    for (const b of benches) {
      const v = usd(benchSessionId(r.id, b.id));
      if (v !== undefined) parts.push([b.name, r6(v)]);
    }
    parts.push(["Chat", r6(usd(chatSessionId(r.id)) ?? 0)]);
    return { total: r6(parts.reduce((s, p) => s + p[1], 0)), parts };
  }

  /**
   * Contexto (0-100) em quatro partes, estimado por caracteres (~4 por token, janela de 200 mil tokens):
   * sistema (prompts fixos do Commander e dos agentes das bancadas), conversa (mensagens recentes), arquivos (lidos
   * por read_file na execução atual) e ferramentas (saídas das outras ferramentas na execução atual).
   */
  private ctx(r: ProjectRow, benches: BenchRow[]) {
    const pct = (chars: number) => (chars / 4 / CTX_TOKENS) * 100;
    let sistema = 1200; // instruções do Commander e das ferramentas
    for (const b of benches) {
      const d = b.definida ? this.def(b.id) : undefined;
      const a = d?.agentes.find((x) => x.principal);
      if (a) sistema += a.prompt.length;
    }
    const conversa = this.o.projects.messages(r.id, 40).reduce((s, m) => s + m.t.length, 0);
    const parts = { sistema: pct(sistema), conversa: pct(conversa), arquivos: pct(r.filesChars), ferramentas: pct(r.toolsChars) };
    // nunca passa de 100%: o excesso sai da conversa, depois das ferramentas e dos arquivos
    for (const k of ["conversa", "ferramentas", "arquivos"] as const) {
      const over = parts.sistema + parts.conversa + parts.arquivos + parts.ferramentas - 100;
      if (over > 0) parts[k] = Math.max(0, parts[k] - over);
    }
    const round = (n: number) => Math.round(n * 10) / 10;
    const out = { sistema: round(parts.sistema), conversa: round(parts.conversa), arquivos: round(parts.arquivos), ferramentas: round(parts.ferramentas) };
    return { ctx: round(Math.min(100, parts.sistema + parts.conversa + parts.arquivos + parts.ferramentas)), parts: out };
  }

  /** Recalcula o estado do projeto e avisa (evento `project`) se mudou; `usage` se o custo mudou. */
  private touch(pid: string, force = false) {
    const r = this.o.projects.getProject(pid);
    if (!r) return;
    const benches = this.o.projects.benches(pid);
    const live = this.live(pid);
    const s = this.summary(r, benches);
    if (force || s.status !== live.lastStatus) {
      live.lastStatus = s.status;
      this.emit(pid, { type: "project", info: s });
    }
    const cost = this.cost(r, benches);
    if (cost.total !== live.lastTotal) {
      live.lastTotal = cost.total;
      const ctx = this.ctx(r, benches);
      this.emit(pid, { type: "usage", cost, ctx: ctx.ctx, ctxParts: ctx.parts });
    }
  }

  /** Primeira atividade: o projeto sai do rascunho. */
  private activate(r: ProjectRow) {
    if (r.status !== "draft") return;
    r.status = "running";
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
  }

  private saveMessage(pid: string, m: ProjectMessage) {
    this.o.projects.saveMessage(pid, m);
    this.emit(pid, { type: "message", message: m });
  }

  private saveBench(pid: string, b: BenchRow) {
    const pos = this.o.projects.benches(pid).findIndex((x) => x.id === b.id);
    this.o.projects.saveBench(pid, pos < 0 ? 99 : pos, b);
    this.emit(pid, { type: "bench", bench: benchView(b) });
  }

  private bench(pid: string, bid: string): BenchRow {
    const b = this.o.projects.benches(pid).find((x) => x.id === bid);
    if (!b) throw new ProjectError("bancada não encontrada neste projeto", 404);
    return b;
  }

  // ---------------------------------------------------------------- sessões

  private sessionOpts(r: ProjectRow, sessionId: string, extra: Partial<SessionOptions> = {}): SessionOptions {
    return {
      project: this.dirOf(r),
      sessionId,
      permissionMode: r.permissionMode,
      ...(this.o.audit ? { audit: this.o.audit } : {}),
      ...(this.o.askTimeoutMs !== undefined ? { askTimeoutMs: this.o.askTimeoutMs } : {}),
      ...(this.o.toolDriver ? { toolDriver: this.o.toolDriver } : {}),
      ...(this.o.now ? { now: this.o.now } : {}),
      ...extra,
    };
  }

  private chat(pid: string): Session {
    const live = this.live(pid);
    if (live.chat && !(live.chat.stale && !live.chat.session.isBusy)) return live.chat.session;
    live.chat?.off();
    const r = this.row(pid);
    const s = new Session(this.o.cfg, this.o.chatWorkflow, this.makeLlm(), this.o.store, this.sessionOpts(r, chatSessionId(pid), { context: () => this.contextText(pid) }));
    live.chat = { session: s, off: s.subscribe((e) => this.onEvent(pid, undefined, e)) };
    s.recover();
    return s;
  }

  private benchSession(pid: string, def: BancadaDef): Session {
    const live = this.live(pid);
    const h = live.benches.get(def.id);
    if (h && !(h.stale && !h.session.isBusy)) return h.session;
    h?.off();
    const r = this.row(pid);
    const s = new Session(this.o.cfg, benchWorkflow(def), this.makeLlm(), this.o.store, this.sessionOpts(r, benchSessionId(pid, def.id)));
    live.benches.set(def.id, { session: s, off: s.subscribe((e) => this.onEvent(pid, def.id, e)) });
    s.recover();
    return s;
  }

  /** Contexto do projeto para o roteador do Commander (curto). */
  private contextText(pid: string): string {
    const r = this.o.projects.getProject(pid);
    if (!r) return "";
    const benches = this.o.projects.benches(pid);
    const dec = [...r.decisions, ...benches.flatMap((b) => b.decisions)].slice(-8).map((d) => `- ${d.q}: ${d.a}`);
    return clip(
      `Projeto: ${r.name} (${KIND_TXT[r.kind]}).${r.summary ? ` Resumo: ${r.summary}` : ""}\nBancadas: ${benches.map((b) => `${b.name} (${b.state})`).join(", ")}.${dec.length ? `\nDecisões:\n${dec.join("\n")}` : ""}`,
      1500,
    );
  }

  /** Ao subir: bancadas que ficaram "rodando" voltam a parado; sessões de projeto com execução aberta são recriadas (o núcleo retoma ou encerra). */
  private reconcile() {
    for (const r of this.o.projects.listProjects()) {
      for (const b of this.o.projects.benches(r.id)) {
        if (b.state !== "running" && b.state !== "waiting") continue;
        b.state = "idle";
        delete b.pending;
        b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" ? { ...a, state: "idle", task: "Parado: o app foi fechado" } : a));
        this.o.projects.saveBench(r.id, this.o.projects.benches(r.id).findIndex((x) => x.id === b.id), b);
      }
      for (const m of this.o.projects.messages(r.id)) {
        if (m.ask && !m.ask.picked && (m.ask.kind === "permission" || m.ask.kind === "approval")) {
          m.ask.picked = "—";
          this.o.projects.saveMessage(r.id, { ...m, t: `${m.t}\n\n_(pergunta encerrada: o app foi fechado)_` });
        }
      }
    }
    for (const run of this.o.store.openRuns()) {
      const m = run.session?.match(/^projeto:([^:]+):(chat|bancada:([^:]+))$/);
      if (!m) continue;
      const r = this.o.projects.getProject(m[1]);
      if (!r || r.archived) continue;
      try {
        if (m[2] === "chat") this.chat(r.id);
        else {
          const def = this.def(m[3]);
          if (def) this.benchSession(r.id, def);
        }
      } catch {
        /* segue: a execução fica para quando a sessão for aberta */
      }
    }
  }

  // ---------------------------------------------------------------- eventos do núcleo → projeto

  private onEvent(pid: string, bid: string | undefined, e: any) {
    const r = this.o.projects.getProject(pid);
    if (!r) return;
    const live = this.live(pid);
    switch (e.type) {
      case "delta":
        this.emit(pid, { type: "delta", ...(bid ? { bench: bid } : {}), target: e.target, id: e.id, text: e.text }, false);
        return;
      case "message": {
        if (e.streaming) {
          this.emit(pid, { type: "delta", ...(bid ? { bench: bid } : {}), target: "message", id: e.id, text: "", start: true }, false);
          return;
        }
        if (e.role === "user") {
          if (bid) return; // o pedido montado para a bancada não vai para o chat
          const prev = this.o.projects.getMessage(pid, e.id);
          this.saveMessage(pid, {
            id: e.id,
            from: "me",
            t: e.text,
            ts: prev?.ts ?? this.now(),
            ...(e.queued ? { queued: true } : {}),
            ...(e.discarded ? { discarded: true } : {}),
          } as ProjectMessage);
          this.activate(r);
        } else {
          this.saveMessage(pid, { id: e.id, from: "ai", t: e.text, ts: this.now(), ...(bid ? { bench: bid } : {}), ...(e.role === "system" ? { system: true } : {}) });
        }
        break;
      }
      case "approval": {
        const ref = `${e.runId}|${e.stepId}`;
        const mid = `ap-${e.runId}-${e.stepId}`;
        if (e.status === "pending") {
          live.waiting.add(ref);
          const q = e.message as string;
          this.saveMessage(pid, {
            id: mid,
            from: "ai",
            t: e.content ? `${q}\n\n${clip(String(e.content), 4000)}` : q,
            ts: this.now(),
            ...(bid ? { bench: bid } : {}),
            ask: { q, opts: ["Aprovar", "Rejeitar"], picked: null, kind: "approval", ref, pending: true, ...(bid ? { bench: bid } : {}) },
          });
          if (bid) this.setBenchPending(pid, bid, { q, opts: ["Aprovar", "Rejeitar"], kind: "approval", ref });
        } else {
          live.waiting.delete(ref);
          this.closeAsk(pid, mid, e.status === "approved" ? "Aprovar" : e.status === "revised" ? "Ajustar" : "Rejeitar");
          if (bid) this.clearBenchPending(pid, bid, ref);
        }
        break;
      }
      case "permission": {
        const mid = `perm-${e.id}`;
        if (e.status === "pending") {
          live.waiting.add(e.id);
          const what = e.args?.path ? `${e.tool} em ${e.args.path}` : e.args?.command ? `${e.tool}: ${clip(String(e.args.command), 120)}` : e.tool;
          const q = `Permitir ${what}?`;
          const who = bid ? this.bench(pid, bid).name : "O chat";
          this.saveMessage(pid, {
            id: mid,
            from: "ai",
            t: `${who} pede permissão (${e.reason}).`,
            ts: this.now(),
            ...(bid ? { bench: bid } : {}),
            ask: { q, opts: ["Permitir", "Negar"], picked: null, kind: "permission", ref: e.id, pending: true, ...(bid ? { bench: bid } : {}) },
          });
          if (bid) this.setBenchPending(pid, bid, { q, opts: ["Permitir", "Negar"], kind: "permission", ref: e.id });
        } else {
          live.waiting.delete(e.id);
          this.closeAsk(pid, mid, e.status === "allowed" ? "Permitir" : "Negar", e.decidedBy === "timeout" ? "sem resposta a tempo: negado" : e.decidedBy === "stop" ? "parado" : undefined);
          if (bid) this.clearBenchPending(pid, bid, e.id);
        }
        break;
      }
      case "tool": {
        if (e.status === "running") return;
        if (e.name === "read_file") r.filesChars += e.outputChars ?? 0;
        else r.toolsChars += e.outputChars ?? 0;
        this.o.projects.updateProject(r);
        if (bid && (e.name === "write_file" || e.name === "edit_file") && e.status === "ok" && typeof e.path === "string") {
          const b = this.bench(pid, bid);
          if (!b.files.includes(e.path)) {
            b.files.push(e.path);
            this.saveBench(pid, b);
          }
        }
        this.emit(pid, { type: "tool", ...(bid ? { bench: bid } : {}), name: e.name, status: e.status, ...(e.path ? { path: e.path } : {}), ms: e.ms });
        break;
      }
      case "agent": {
        if (!bid || e.agent.id === "commander") return;
        this.onBenchAgent(pid, bid, e.agent as AgentInfo);
        return;
      }
      case "run": {
        const run = e.run as RunInfo;
        const key = bid ?? "chat";
        if (live.runs.get(key) !== run.id) {
          live.runs.set(key, run.id);
          r.filesChars = 0;
          r.toolsChars = 0;
          this.o.projects.updateProject(r);
        }
        if (bid) {
          if (FINAL_RUN.includes(run.status)) void this.onBenchEnd(pid, bid, run);
          else {
            const b = this.bench(pid, bid);
            const want = run.status === "waiting_approval" ? "waiting" : "running";
            if (b.state !== want && !(want === "running" && b.pending)) {
              b.state = want;
              this.saveBench(pid, b);
            }
          }
        }
        if (FINAL_RUN.includes(run.status)) this.dropStale(pid);
        break;
      }
    }
    this.touch(pid);
  }

  private closeAsk(pid: string, mid: string, picked: string, note?: string) {
    const m = this.o.projects.getMessage(pid, mid);
    if (!m?.ask || m.ask.picked) return;
    m.ask.picked = picked;
    m.ask.pending = false;
    this.saveMessage(pid, note ? { ...m, t: `${m.t}\n\n_(${note})_` } : m);
  }

  private setBenchPending(pid: string, bid: string, p: NonNullable<BenchRow["pending"]>) {
    const b = this.bench(pid, bid);
    b.pending = { ...p, work: b.agents.find((a) => a.state === "working" || a.state === "waiting")?.task ?? "Retomando o trabalho" };
    b.state = "waiting";
    b.agents = b.agents.map((a) => (a.state === "working" ? { ...a, state: "waiting", task: "Aguardando sua resposta" } : a));
    this.saveBench(pid, b);
  }

  private clearBenchPending(pid: string, bid: string, ref: string) {
    const b = this.bench(pid, bid);
    if (b.pending?.ref !== ref) return;
    delete b.pending;
    if (b.state === "waiting") b.state = "running";
    b.agents = b.agents.map((a) => (a.state === "waiting" ? { ...a, state: "working", task: "Retomando o trabalho" } : a));
    this.saveBench(pid, b);
  }

  private onBenchAgent(pid: string, bid: string, a: AgentInfo) {
    const b = this.bench(pid, bid);
    const def = this.def(bid);
    const idx = Math.max(0, def?.agentes.findIndex((x) => a.name.endsWith(`· ${x.id}`)) ?? 0);
    const state: BenchAgent["state"] =
      a.status === "running" ? "working" : a.status === "waiting" ? "waiting" : a.status === "done" ? "done" : a.status === "error" ? "error" : "idle";
    const task =
      a.status === "running"
        ? a.turns
          ? `Trabalhando (turno ${a.turns})`
          : "Trabalhando na bancada"
        : a.status === "waiting"
          ? "Aguardando sua resposta"
          : a.status === "done"
            ? "Concluído"
            : a.status === "error"
              ? clip(a.error ?? "Erro", 120)
              : "Parado";
    const ag: BenchAgent = { id: a.id, color: COLORS[idx % COLORS.length], state, task };
    const i = b.agents.findIndex((x) => x.id === a.id);
    if (i >= 0 && JSON.stringify(b.agents[i]) === JSON.stringify(ag)) return;
    // o agente "inicial" (antes do núcleo dar o id da execução) é trocado pelo real
    b.agents = b.agents.filter((x) => x.id !== `${bid}-inicial`);
    const j = b.agents.findIndex((x) => x.id === a.id);
    if (j >= 0) b.agents[j] = ag;
    else b.agents.push(ag);
    this.saveBench(pid, b);
  }

  private async onBenchEnd(pid: string, bid: string, run: RunInfo) {
    const r = this.o.projects.getProject(pid);
    if (!r) return;
    const snap = await createSnapshot(this.dirOf(r), `depois: bancada ${bid} (${run.status})`);
    const b = this.bench(pid, bid);
    if (snap.ok) b.snapshots = [...b.snapshots, { id: snap.id, label: snap.label, at: this.now() }].slice(-20);
    b.lastRun = { id: run.id, status: run.status, ...(run.stopReason ? { reason: run.stopReason } : {}), ...(run.endedAt ? { endedAt: run.endedAt } : {}) };
    delete b.pending;
    if (run.status === "done") {
      b.state = "done";
      b.steps = b.steps.map((s) => ({ ...s, done: true }));
    } else b.state = "idle";
    b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" ? { ...a, state: run.status === "done" ? "done" : "idle", task: run.status === "done" ? "Concluído" : "Parado" } : a));
    this.saveBench(pid, b);
    this.touch(pid);
  }

  /** Sessões marcadas para troca (chave nova) que ficaram livres são descartadas; a próxima chamada cria outra. */
  private dropStale(pid: string) {
    const live = this.lives.get(pid);
    if (!live) return;
    queueMicrotask(() => {
      if (live.chat?.stale && !live.chat.session.isBusy) {
        live.chat.off();
        live.chat = undefined;
      }
      for (const [bid, h] of live.benches)
        if (h.stale && !h.session.isBusy) {
          h.off();
          live.benches.delete(bid);
        }
    });
  }

  // ---------------------------------------------------------------- ações

  /** Mensagem no chat do projeto: o Commander responde ou abre o workflow na pasta do projeto. */
  send(pid: string, text: unknown) {
    this.active(pid);
    if (typeof text !== "string" || !text.trim()) throw new ProjectError("informe o texto da mensagem (text)");
    if (text.length > MAX_MESSAGE) throw new ProjectError(`mensagem longa demais (máximo ${MAX_MESSAGE} caracteres)`, 413);
    const r = this.chat(pid).send(text);
    return { ok: true, ...(r.queued ? { queued: true, position: r.position } : {}) };
  }

  /**
   * Resposta a uma pergunta (`opts` + Confirmar). Com `messageId` (ou só `bench`, ou a última pergunta aberta):
   * aprovação do plano → Aprovar/Rejeitar no núcleo; permissão → Permitir/Negar; menu → envia o pedido escolhido.
   * Sem pergunta aberta, `bench` + `q` + `answer` só registra a decisão na bancada.
   */
  decide(pid: string, body: { messageId?: unknown; bench?: unknown; answer?: unknown; q?: unknown }) {
    const r = this.active(pid);
    const answer = typeof body.answer === "string" ? body.answer.trim() : "";
    if (!answer) throw new ProjectError("informe a resposta escolhida (answer)");
    if (answer.length > 500) throw new ProjectError("resposta longa demais (máximo 500 caracteres)");
    if (body.bench !== undefined && typeof body.bench !== "string") throw new ProjectError("bench precisa ser o id da bancada");
    if (body.messageId !== undefined && typeof body.messageId !== "string") throw new ProjectError("messageId precisa ser texto");
    const bid = body.bench as string | undefined;
    if (bid) this.bench(pid, bid);

    let m: ProjectMessage | undefined;
    if (body.messageId) {
      m = this.o.projects.getMessage(pid, body.messageId as string);
      if (!m?.ask) throw new ProjectError("pergunta não encontrada", 404);
      if (m.ask.picked) throw new ProjectError("essa pergunta já foi respondida", 409);
    } else {
      const open = this.o.projects.messages(pid).filter((x) => x.ask && !x.ask.picked && (!bid || x.ask.bench === bid));
      m = bid ? open.find((x) => x.ask!.pending) ?? (body.q === undefined ? open[open.length - 1] : undefined) : open[open.length - 1];
    }

    if (!m) {
      // decisão livre numa bancada (sem pergunta aberta)
      if (!bid || typeof body.q !== "string" || !body.q.trim()) throw new ProjectError("não há pergunta aberta: informe bench, q e answer para registrar uma decisão", 409);
      const b = this.bench(pid, bid);
      b.decisions.push({ q: clip(body.q.trim(), 300), a: answer, at: this.now() });
      this.saveBench(pid, b);
      this.activate(r);
      this.touch(pid);
      return { ok: true, recorded: { bench: bid, q: body.q.trim(), a: answer } };
    }

    const ask = m.ask!;
    if (!ask.opts.includes(answer)) throw new ProjectError(`resposta fora das opções: ${ask.opts.join(", ")}`);
    const live = this.live(pid);
    if (ask.kind === "approval") {
      const s = ask.bench ? live.benches.get(ask.bench)?.session : live.chat?.session;
      if (!s?.decide(answer === "Aprovar" ? { kind: "approve" } : { kind: "reject" })) throw new ProjectError("essa aprovação não está mais aberta", 409);
    } else if (ask.kind === "permission") {
      const s = ask.bench ? live.benches.get(ask.bench)?.session : live.chat?.session;
      if (!ask.ref || !s?.answerPermission(ask.ref, answer === "Permitir")) throw new ProjectError("esse pedido de permissão não está mais aberto", 409);
    }
    // o evento do núcleo pode ter fechado a pergunta: relê antes de marcar
    const cur = this.o.projects.getMessage(pid, m.id) ?? m;
    cur.ask = { ...cur.ask!, picked: answer, pending: false };
    this.saveMessage(pid, cur);

    if (ask.kind === "menu") {
      const run = ask.runs?.[ask.opts.indexOf(answer)] ?? answer;
      return this.send(pid, run);
    }
    const decision = { q: ask.q, a: answer, at: this.now() };
    const where = ask.bench ?? bid;
    if (where) {
      const b = this.bench(pid, where);
      b.decisions.push(decision);
      this.saveBench(pid, b);
    } else {
      r.decisions.push(decision);
      this.o.projects.updateProject(r);
    }
    const name = where ? this.bench(pid, where).name : r.name;
    this.saveMessage(pid, { id: randomUUID(), from: "ai", t: `Anotado: ${answer}. Guardei a decisão em ${name}.`, ts: this.now(), ...(where ? { bench: where } : {}) });
    this.activate(r);
    this.touch(pid);
    return { ok: true, recorded: { ...(where ? { bench: where } : {}), q: ask.q, a: answer } };
  }

  /**
   * Inicia uma bancada: snapshot da pasta (antes), sessão da bancada com o agente principal (prompt da definição +
   * índice das skills, `writePaths` = `gravarEm`, ferramentas do papel) e o pedido montado com o projeto, as
   * etapas e as decisões. O snapshot "depois" e o estado final chegam quando a execução termina.
   */
  async startBench(pid: string, bid: string, task?: unknown) {
    const r = this.active(pid);
    const b = this.bench(pid, bid);
    if (task !== undefined && (typeof task !== "string" || task.length > MAX_MESSAGE)) throw new ProjectError(`task precisa ser texto de até ${MAX_MESSAGE} caracteres`);
    if (!b.definida) throw new ProjectError(`a bancada ${b.name} ainda não tem definição na biblioteca (bancadas/)`, 409);
    const def = this.def(bid);
    if (!def) throw new ProjectError(`a definição da bancada ${b.name} não está mais na biblioteca`, 409);
    if (b.state === "running" || b.state === "waiting") throw new ProjectError("essa bancada já está rodando", 409);
    const principal = def.agentes.find((a) => a.principal)!;

    // marca antes de esperar o snapshot: dois pedidos seguidos não começam duas execuções
    const prevState = b.state;
    b.state = "running";
    b.agents = [{ id: `${bid}-inicial`, color: COLORS[0], state: "working", task: "Começando" }];
    if (b.steps.length !== def.etapas.length) b.steps = def.etapas.map((t) => ({ t, done: false }));
    b.versao = def.versao;
    this.saveBench(pid, b);
    this.activate(r);
    this.touch(pid);

    const dir = this.dirOf(r);
    ensureGitignore(dir);
    const snap = await createSnapshot(dir, `antes: bancada ${bid}`);
    const text = benchTask(r, def, b, typeof task === "string" ? task.trim() : "");
    let ok = false;
    try {
      ok = this.benchSession(pid, def).startTask(text);
    } catch (e) {
      ok = false;
      this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, t: `Não consegui iniciar ${b.name}: ${e instanceof Error ? e.message : String(e)}`, ts: this.now() });
    }
    const cur = this.bench(pid, bid);
    if (snap.ok) cur.snapshots = [...cur.snapshots, { id: snap.id, label: snap.label, at: this.now() }].slice(-20);
    if (!ok) {
      cur.state = prevState;
      cur.agents = [];
      this.saveBench(pid, cur);
      this.touch(pid);
      throw new ProjectError("não consegui iniciar a bancada (a sessão dela está ocupada)", 409);
    }
    this.saveBench(pid, cur);
    return { ok: true, bench: benchView(cur), agent: principal.id, ...(snap.ok ? { snapshot: snap.id } : { snapshotError: "snapshot indisponível (git ausente?)" }) };
  }

  /** Parar tudo do projeto: chat e bancadas (o núcleo aborta chamadas, mata o bash e nega permissões abertas). */
  stop(pid: string) {
    this.row(pid);
    const live = this.lives.get(pid);
    let discarded = 0;
    for (const h of [live?.chat, ...(live ? live.benches.values() : [])]) if (h) discarded += h.session.stop().discarded;
    return { ok: true, discarded };
  }

  /** Custo total e por projeto (gasto real das sessões) mais o da sessão principal (fora dos projetos). */
  usage() {
    const projects = this.o.projects.listProjects().map((r) => ({ id: r.id, name: r.name, archived: r.archived, ...this.cost(r) }));
    const nucleo = r6(
      this.o.store
        .listSessions()
        .filter((s) => !s.id.startsWith(PROJECT_SESSION_PREFIX))
        .reduce((s, x) => s + x.runsUsd + x.chatUsd, 0),
    );
    return { total: r6(projects.reduce((s, p) => s + p.total, 0) + nucleo), nucleo, projects };
  }

  /** Para todas as sessões (ao fechar o servidor). */
  close() {
    for (const live of this.lives.values()) for (const h of [live.chat, ...live.benches.values()]) h?.off();
    this.lives.clear();
    this.listeners.clear();
  }
}

// ---------------------------------------------------------------- auxiliares

function progress(b: BenchRow) {
  return { done: b.steps.filter((s) => s.done).length, total: b.steps.length };
}

/** Bancada no formato do front (`progress` derivado das etapas; decisões sem a hora). */
export function benchView(b: BenchRow) {
  return {
    id: b.id,
    name: b.name,
    short: b.short,
    icon: b.icon,
    definida: b.definida,
    ...(b.versao ? { versao: b.versao } : {}),
    state: b.state,
    progress: progress(b),
    steps: b.steps,
    agents: b.agents,
    decisions: b.decisions.map(({ q, a }) => ({ q, a })),
    files: b.files,
    diagrams: b.diagrams,
    ...(b.pending ? { pending: b.pending } : {}),
    snapshots: b.snapshots,
    ...(b.lastRun ? { lastRun: b.lastRun } : {}),
  };
}

/** `.armes/` no .gitignore do projeto (o histórico local, os snapshots e o rascunho do agente não vão para o git). */
export function ensureGitignore(dir: string) {
  const f = join(dir, ".gitignore");
  let cur = "";
  try {
    cur = readFileSync(f, "utf8");
  } catch {
    /* não existe */
  }
  if (cur.split(/\r?\n/).some((l) => /^\/?\.armes\/?$/.test(l.trim()))) return;
  writeFileSync(f, `${cur}${cur && !cur.endsWith("\n") ? "\n" : ""}.armes/\n`);
}

/** Workflow de uma bancada: um nó com ferramentas, o agente principal, `writePaths` = `gravarEm`. */
export function benchWorkflow(def: BancadaDef): WorkflowDef {
  const a = def.agentes.find((x) => x.principal)!;
  // o system do nó passa pelo motor de modelos ({{...}}): chaves duplas da definição viram texto
  const system = promptDoAgente(def, a.id).replace(/\{\{/g, "{ {").replace(/\}\}/g, "} }");
  return normalizeGraph({
    name: `bancada-${def.id}`,
    description: `Bancada ${def.nome} (agente principal: ${a.id})`,
    state: { saida: { type: "text", label: `Saída da bancada ${def.nome}` } },
    nodes: [
      {
        id: "executar",
        type: "task",
        label: def.nomeCurto,
        agent: `${def.nomeCurto} · ${a.id}`,
        tier: a.tier,
        papel: "executor",
        system,
        prompt: "{{task}}",
        writes: "saida",
        tools: a.ferramentas,
        ...(a.gravarEm ? { writePaths: a.gravarEm } : {}),
      },
    ],
  });
}

/** Arquivo onde a bancada registra plano e andamento: dentro do primeiro `gravarEm` de pasta (ex.: `src/**` → `src/PLANO-api.md`). */
export function planFileOf(def: BancadaDef): string {
  const a = def.agentes.find((x) => x.principal)!;
  const dir = a.gravarEm?.find((p) => /\/\*\*$/.test(p) && !p.slice(0, -3).includes("*"))?.slice(0, -3);
  return `${dir ? `${dir}/` : ""}PLANO-${def.id}.md`;
}

/** Pedido montado para a bancada: arquivo de plano, projeto, etapas, decisões e o pedido do usuário. */
export function benchTask(r: ProjectRow, def: BancadaDef, b: BenchRow, extra: string): string {
  const a = def.agentes.find((x) => x.principal)!;
  const dec = [...r.decisions, ...b.decisions].map((d) => `- ${d.q}: ${d.a}`);
  return [
    `Registre o plano e o andamento em \`${planFileOf(def)}\`.`,
    `Bancada ${def.nome} do projeto “${r.name}” (${KIND_TXT[r.kind]}).`,
    r.summary ? `Resumo do projeto: ${r.summary}` : "",
    `Etapas da bancada:\n${def.etapas.map((e, i) => `${i + 1}. ${e}`).join("\n")}`,
    dec.length ? `Decisões já tomadas:\n${dec.join("\n")}` : "",
    `Pedido: ${extra || "execute as etapas da bancada, na ordem."}`,
    a.gravarEm ? `Grave só nos caminhos permitidos: ${a.gravarEm.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
