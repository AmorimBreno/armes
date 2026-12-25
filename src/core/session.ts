import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { AssistantMessage, Message, Tool, ToolCall } from "@earendil-works/pi-ai";
import { defaultOnlineProbe } from "../providers/failure.js";
import { AGENT_PROFILE_V17 as PROFILE, buildAmbienteBlock, createScratchSpill, profileTools } from "../agent/profile.js";
import { runAgentLoop, type ToolOutput, type TurnDriver, type TurnUsage } from "../agent/loop.js";
import { AUTONOMOUS_POLICY, AuditLog, policyForMode, type AskDecision, type AskRequest } from "../agent/permissions.js";
import { Workspace } from "../agent/tools.js";
import { runCascade } from "../commander/cascade.js";
import { classificarComando, type ResultadoComando } from "./loop/comando.js";
import { JUDGE_SYSTEM_V2, judgePrompt, parseJudge } from "./loop/judge.js";
import { runVerifiers, type Verifier } from "./loop/verifier.js";
import { emDolares } from "./dinheiro.js";
import { StopGuard, type StopHit } from "./guard.js";
import { explicarFalha, textoDaFalha, type Falha } from "./falhas.js";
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
import { LlmAbortError, type AgentDriverSpec, type Llm, type LlmCall, type LlmResult } from "./llm.js";
import { ROOT } from "./config.js";
import { LimiteMensalError } from "./conta-mes.js";
import { PROJECT_SESSION_PREFIX, type SessionRow, type Store } from "./store.js";
import { clipOutput, rememberKey, summarizeArgs, toolLine, toolOutcome, toolPath, toolSchemas, toolsOf } from "./tool-events.js";
import {
  PERMISSION_MODES,
  PROTOCOL_VERSION,
  type AgentInfo,
  type ArmesConfig,
  type ArmesEvent,
  type CoreEvent,
  type CoreFeature,
  type Papel,
  type PermissionEvent,
  type PermissionMode,
  type RunInfo,
  type RunStatus,
  type SessionInfo,
  type StopKind,
  type StoredEvent,
  type Tier,
  type ToolEvent,
  type ToolName,
  type Usage,
  type VerificacaoResultado,
  type WorkflowDef,
} from "./types.js";

/** Opções da `Session` além da config, do workflow, do modelo e do log. */
/** Imagens coladas numa mensagem do chat: os caminhos (referencias/) e o conteúdo para o modelo ver. */
export interface Anexos {
  caminhos: string[];
  images: { data: string; mimeType: string }[];
}

/** Tempo de cada comando de conferência (testes e tipos do projeto). */
const TEMPO_CONFERENCIA_MS = 600_000;

export interface SessionOptions {
  now?: () => number;
  /** pasta do projeto onde os agentes com ferramentas trabalham (padrão: `project` da config ou `.armes/projeto`) */
  project?: string;
  /** auditoria das ferramentas (padrão: em memória) */
  audit?: AuditLog;
  /** modo de permissão inicial (padrão: `permissions.mode` da config ou `default`) */
  permissionMode?: PermissionMode;
  /** espera pela resposta humana a um pedido `ask` antes de negar (padrão: config ou 5 min) */
  askTimeoutMs?: number;
  /** motorista de turnos do agente com ferramentas (testes); padrão: `llm.agentDriver` */
  toolDriver?: (spec: AgentDriverSpec) => TurnDriver;
  /**
   * Fixa a sessão (conversa) desta `Session` (criada se não existir). Usado pelos projetos (src/projects): cada
   * projeto e cada bancada tem a sua. Com ela, lista, retomada e recuperação só enxergam essa sessão. Sem ela, a
   * `Session` é a principal e ignora as sessões dos projetos (prefixo `projeto:`).
   */
  sessionId?: string;
  /** contexto fixo (ex.: nome, tipo, resumo e estado do projeto) acrescentado ao pedido do roteador do orquestrador */
  context?: () => string;
  /**
   * Identidade do orquestrador desta sessão. Nos projetos é o chefe do projeto (src/projects/chefe.ts): nome que aparece
   * no chat e nos agentes, e o prompt do roteador (as instruções do chefe). Sem ela, o orquestrador da sessão principal
   * (nome interno "Commander", prompt ROUTER_SYSTEM). O id do agente ("commander") e o papel do evento continuam os mesmos.
   */
  persona?: { nome: string; system?: () => string };
  /**
   * Ferramentas além das cinco do perfil, oferecidas aos nós com `tools` (src/projects: `rodar_comando`, `propor_*`,
   * MCP aprovado). Quem executa é o núcleo (o `run`), não o modelo; pedidos de aprovação passam por `ctx.autorizar`.
   */
  extraTools?: (node: { id: string; agent: string }) => ExtraTool[];
  /** sessões de bancada: não emitem "Entendi como uma tarefa" nem chamam summarize via LLM no fim (ECON-05a) */
  silencioso?: boolean;
  /** histórico inicial restaurado da tabela de mensagens do projeto ao recriar a sessão (INC-14) */
  conversaInicial?: { role: "user" | "commander"; text: string }[];
  /** monta o pedido enviado ao workflow quando o roteador responde "TAREFA:" (INC-26) */
  pedidoDaTarefa?: (resumoChefe: string, falaLiteral: string) => string;
  /** revisão extra antes de encerrar um nó com ferramentas (ex.: cobrar formato do parecer, INC-05) */
  reviewExtra?: (info: { nodeId: string; agent: string; output: string }) => Promise<string | null> | string | null;
  /** teto de caracteres para saída de read_file e ferramentas extras no app, gravando o resto em .scratch/ (ECON-10) */
  tetoLeituraChars?: number;
  /** gancho chamado antes de executar o primeiro nó que grava arquivos (snapshot de TAREFA, INC-26) */
  antesDeGravar?: () => Promise<void> | void;
  /** portões determinísticos no gancho de parada do nó com ferramentas (EXEC-02) */
  gates?: (info: {
    nodeId: string;
    agent: string;
    /** roda um comando na pasta do projeto com a permissão da sessão (o modo do projeto decide: roda, pergunta ou recusa) */
    exec: (comando: string) => Promise<string>;
  }) => Verifier[];
  /** limite de devoluções de portões bloqueantes na mesma execução (padrão: 2) */
  maxDevolucoesGate?: number;
  /** bloco de memória do projeto (AGENTS.md/CLAUDE.md), montado uma vez por execução (CONT-01) */
  memoriaProjeto?: string;
  /** bloco congelado <estado_projeto> enviado antes do pedido do passo, com ponto de cache próprio (CONT-02) */
  estadoProjeto?: () => string | undefined;
  /** chave de afinidade de roteamento/cache para provedores compatíveis (ECON-04) */
  afinidade?: string;
  /** estratégia do resumo final: "template" determinístico sem chamada LLM ou "llm" (padrão, ECON-05b) */
  resumo?: "template" | "llm";
  /** CONT-10: zona de exclusão dinâmica consultada na política de escrita do Workspace */
  excludePaths?: () => { padrao: string; motivo: string }[];
}

/** Ferramenta extra de um nó com ferramentas (ver `SessionOptions.extraTools`). */
export interface ExtraTool {
  tool: Tool;
  /** texto que volta ao modelo, ou `ToolOutput` com imagens (ver_imagem) ou `encerrar` (perguntar: a execução termina aqui) */
  run(args: Record<string, unknown>, ctx: ExtraToolCtx): Promise<string | ToolOutput>;
}

export interface ExtraToolCtx {
  signal?: AbortSignal;
  agent: string;
  permissionMode: PermissionMode;
  /** aplica uma decisão (allow, ask ou deny) pelo mesmo caminho das ferramentas: `ask` vira evento `permission` e espera o humano */
  autorizar(args: Record<string, unknown>, d: { action: "allow" | "ask" | "deny"; reason: string }): Promise<{ ok: boolean; erro?: string; humano: boolean }>;
}

/** Recursos do protocolo que este núcleo entrega (`/api/info` → `features`). */
export const FEATURES: CoreFeature[] = ["tools", "permission", "permission-mode", "sessions", "queue", "graph-events"];

/** Pedido de aprovação de ferramenta esperando o humano. */
interface PendingAsk {
  ev: PermissionEvent;
  key: string;
  agent: AgentInfo;
  settle(status: "allowed" | "denied" | "expired", by: NonNullable<PermissionEvent["decidedBy"]>, remember?: "session"): void;
}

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
/** Soma a origem do custo: quanto o provedor informou e de onde veio a última chamada. */
const origemDoCusto = (a: Usage, u: { costUsd: number; costSource?: Usage["costSource"] }): Pick<Usage, "providerUsd" | "costSource"> => {
  const providerUsd = (a.providerUsd ?? 0) + (u.costSource === "provider" ? u.costUsd : 0);
  const costSource = u.costSource ?? a.costSource;
  return { ...(providerUsd ? { providerUsd } : {}), ...(costSource ? { costSource } : {}) };
};

export const RESUME_STEP = "$retomar";

/** O limite do mês dentro de um erro: o laço embrulha o que o motorista lança (`AgentLoopError.cause`). */
function limiteDoMes(err: unknown): LimiteMensalError | undefined {
  for (let e = err; e instanceof Error; e = e.cause) if (e instanceof LimiteMensalError) return e;
  return undefined;
}

/** Como o cartão conta o resultado de cada comando da conferência feita depois da parada. */
const RESULTADO_TXT: Record<ResultadoComando, string> = {
  passou: "passou",
  falhou: "falhou",
  tempo: "não terminou no tempo",
  recusado: "não teve permissão para rodar",
  interrompido: "foi interrompido",
  cortado: "não deu para conferir",
  incerto: "não deu para conferir",
};

const usd = (n: number, est = false) => `${est ? "~" : ""}${emDolares(n)}`;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "\n[…cortado]" : s);

/**
 * Nome amigável de uma tarefa para as mensagens de retomada/interrupção: o pedido montado de uma bancada
 * (`Registre o plano...`, `Bancada X do projeto...`, `Pedido: ...`) vira "bancada X: <pedido>"; o resto, a primeira linha.
 */
export function taskLabel(task: string): string {
  const one = (s: string, n = 80) => {
    const t = s.replace(/\s+/g, " ").trim();
    return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
  };
  const bench = task.match(/(?:^|\n)Bancada (.+?) do projeto/)?.[1];
  const pedido = task.match(/(?:^|\n)Pedido: (.+)/)?.[1];
  if (bench) return one(pedido && !/^execute as etapas da bancada/.test(pedido) ? `bancada ${bench}: ${pedido}` : `bancada ${bench}`);
  return one(task.split("\n").find((l) => l.trim()) ?? task);
}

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
  private listeners = new Set<(e: StoredEvent | (CoreEvent & { seq?: undefined; session?: string })) => void>();
  private run?: RunInfo;
  private guard?: StopGuard;
  private pending?: { resolve: (d: Decision) => void };
  private abort?: AbortController;
  private busy = false;
  private commander!: AgentInfo;
  private runAgents = new Map<string, AgentInfo>();
  /** gravações (write_file/edit_file ok) da execução atual: o resumo só diz "código entregue" se houve alguma */
  private runWrites = 0;
  private convo: { role: "user" | "commander"; text: string }[] = [];
  private chatUsage: Usage = { input: 0, output: 0, costUsd: 0 };
  private now: () => number;
  private graph: CompiledGraph;
  /** chamadas ao modelo em andamento (ramos paralelos), para o teto de iterações não estourar */
  private inflight = 0;
  /** no modo demo o provedor falso guarda uma resposta por vez: as chamadas começam uma de cada vez */
  private demoGate: Promise<void> = Promise.resolve();
  /** sessão (conversa) atual: todo evento gravado leva o id e a numeração dela (T16) */
  private sid!: string;
  private project: string;
  private permMode: PermissionMode;
  private askTimeoutMs?: number;
  private audit: AuditLog;
  private toolDriver?: SessionOptions["toolDriver"];
  /** pedidos `ask` esperando o humano, por id */
  private asks = new Map<string, PendingAsk>();
  /** regras "lembrar nesta sessão": `<sessão>|<ferramenta ou comando>` */
  private remembered = new Set<string>();
  /** espaços de trabalho dos agentes com ferramentas em andamento (troca de modo vale na hora) */
  private workspaces = new Map<Workspace, { fixed: boolean; writePaths?: string[] }>();
  /** mensagens que chegaram durante uma execução (atendidas em ordem quando ela termina) */
  private queue: { id: string; text: string; anexos?: Anexos }[] = [];
  /** sessão fixa (projetos) ou undefined (sessão principal) */
  private pinned?: string;
  private context?: () => string;
  /** `Llm` novo esperando o trabalho atual terminar (setLlm) */
  private nextLlm?: Llm;
  private extraTools?: SessionOptions["extraTools"];
  private persona?: SessionOptions["persona"];
  private silencioso = false;
  private pedidoDaTarefa?: SessionOptions["pedidoDaTarefa"];
  private reviewExtra?: SessionOptions["reviewExtra"];
  private tetoLeituraChars = 0;
  private antesDeGravar?: SessionOptions["antesDeGravar"];
  private gates?: SessionOptions["gates"];
  private maxDevolucoesGate = 2;
  private memoriaProjeto?: string;
  private estadoProjeto?: SessionOptions["estadoProjeto"];
  private afinidade?: string;
  /** projeto a que o gasto pertence na conta do mês; a sessão principal não tem */
  private projetoId?: string;
  private resumoModo: "template" | "llm" = "llm";
  private excludePaths?: SessionOptions["excludePaths"];
  /** último motivo estruturado de parada da execução atual (INC-21) */
  private lastStopKind?: StopKind;
  /** último veredito de check da execução atual (INC-04) */
  private lastCheckVerdict?: VerificacaoResultado;
  /** quando o usuário clicou "Pedir ajuste" numa aprovação aberta do TAREFA, a próxima mensagem vai como revise (INC-27) */
  private esperandoAjuste = false;

  constructor(
    private cfg: ArmesConfig,
    private wf: WorkflowDef,
    private llm: Llm,
    private store: Store,
    opts: SessionOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.graph = compileGraph(wf);
    this.project = resolve(opts.project ?? defaultProject(cfg));
    this.permMode = opts.permissionMode ?? cfg.permissions?.mode ?? "default";
    if (!PERMISSION_MODES.includes(this.permMode)) throw new Error(`modo de permissão inválido: ${this.permMode}`);
    this.askTimeoutMs = opts.askTimeoutMs ?? cfg.permissions?.askTimeoutMs;
    this.audit = opts.audit ?? new AuditLog();
    this.toolDriver = opts.toolDriver;
    this.context = opts.context;
    this.extraTools = opts.extraTools;
    this.persona = opts.persona;
    this.silencioso = !!opts.silencioso;
    this.pedidoDaTarefa = opts.pedidoDaTarefa;
    this.reviewExtra = opts.reviewExtra;
    this.tetoLeituraChars = opts.tetoLeituraChars ?? 0;
    this.antesDeGravar = opts.antesDeGravar;
    this.gates = opts.gates;
    this.maxDevolucoesGate = opts.maxDevolucoesGate ?? 2;
    this.memoriaProjeto = opts.memoriaProjeto;
    this.estadoProjeto = opts.estadoProjeto;
    this.afinidade = opts.afinidade;
    this.resumoModo = opts.resumo ?? "llm";
    this.excludePaths = opts.excludePaths;
    if (opts.conversaInicial?.length) {
      for (const m of opts.conversaInicial) this.remember(m.role, m.text);
    }
    if (opts.sessionId) {
      this.pinned = opts.sessionId;
      if (opts.sessionId.startsWith(PROJECT_SESSION_PREFIX)) this.projetoId = opts.sessionId.slice(PROJECT_SESSION_PREFIX.length).split(":")[0];
      this.sid = opts.sessionId;
      if (!store.getSession(this.sid)) store.createSession(this.sid, this.now(), this.project);
      return;
    }
    const last = store.latestSession(PROJECT_SESSION_PREFIX);
    if (last) {
      this.sid = last.id;
      if (last.project && !opts.project) this.project = last.project;
    } else this.openSession();
  }

  /** Nome do orquestrador no chat ("Commander" na sessão principal; "Chefe do projeto ..." nos projetos). */
  private get chefe() {
    return this.persona?.nome ?? "Commander";
  }

  /** A sessão pertence a esta `Session`? (a principal não enxerga as dos projetos; a fixa só enxerga a dela) */
  private owns(id: string | undefined): boolean {
    if (this.pinned) return id === this.pinned;
    return !id?.startsWith(PROJECT_SESSION_PREFIX);
  }

  /** Cria uma sessão nova (vazia) e passa a gravar nela. */
  private openSession() {
    this.sid = randomUUID();
    this.store.createSession(this.sid, this.now(), this.project);
  }

  /** Id da sessão atual. */
  get sessionId() {
    return this.sid;
  }

  get projectDir() {
    return this.project;
  }

  get permissionMode() {
    return this.permMode;
  }

  get mode() {
    return this.llm.mode;
  }

  /**
   * Troca o `Llm` (ex.: a chave do OpenRouter chegou pelo app). Livre: vale já na próxima mensagem. Ocupada: vale quando o
   * trabalho atual terminar, para uma execução não misturar dois provedores no meio.
   */
  setLlm(llm: Llm) {
    if (this.busy) this.nextLlm = llm;
    else {
      this.llm = llm;
      this.nextLlm = undefined;
    }
  }

  /** respondendo, executando ou com mensagens na fila */
  get isBusy() {
    return this.busy;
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
      // T16: versão do protocolo, recursos, sessão atual, pasta do projeto, modo de permissão e fila
      protocol: PROTOCOL_VERSION,
      features: FEATURES,
      session: this.sid,
      project: this.project,
      permissionMode: this.permMode,
      permissionModes: PERMISSION_MODES,
      queue: this.queue.length,
      pendingPermissions: [...this.asks.values()].map((a) => a.ev.id),
    };
  }

  /** Log global (todas as sessões), com `seq` global. */
  history(afterSeq = 0) {
    return this.store.events(afterSeq).filter((e) => this.owns(e.session));
  }

  /** Eventos de uma sessão com `seq` = número dentro da sessão (SSE com `?session=`). */
  sessionHistory(id: string, afterSeq = 0): StoredEvent[] {
    return this.store.sessionEvents(id, afterSeq).map((e) => ({ ...e, seq: e.sseq ?? e.seq }));
  }

  subscribe(fn: (e: any) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: CoreEvent, persist = e.type !== "delta") {
    if (e.type === "tool" && e.status === "ok" && (e.name === "write_file" || e.name === "edit_file")) this.runWrites++;
    const out = persist ? this.store.appendEvent(this.run?.id, e, this.sid) : { ...e, session: this.sid };
    for (const l of this.listeners) l(out);
  }

  private say(role: "commander" | "system", text: string, falha?: Falha) {
    this.emit({ type: "message", id: randomUUID(), role, text, ...(falha ? { falha } : {}) });
    if (role === "commander") this.remember("commander", text);
  }

  private remember(role: "user" | "commander", text: string) {
    if (role === "user" && text.startsWith("Aviso do Armes:")) return;
    const limit = role === "user" ? 2000 : 1200;
    this.convo.push({ role, text: clip(text, limit) });
    if (this.convo.length > 16) this.convo.shift();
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
    this.store.addSessionChatUsd(this.sid, u.costUsd);
    const c = this.chatUsage;
    this.chatUsage = {
      input: c.input + u.input,
      output: c.output + u.output,
      costUsd: c.costUsd + u.costUsd,
      ...origemDoCusto(c, u),
      ...(c.estimated || u.estimated ? { estimated: true } : {}),
    };
    this.emit({ type: "chat", usage: this.chatUsage, model, turno: u });
  }

  /**
   * Chamada ao modelo. No modo demo, o provedor falso do pi-ai guarda só a próxima resposta, então duas
   * chamadas simultâneas (ramos paralelos) trocariam as respostas: cada chamada só começa depois que a
   * anterior começou a responder (primeiro trecho, fim ou erro). Com modelos reais não há fila.
   */
  private call(pedido: LlmCall): Promise<LlmResult> {
    const c: LlmCall = this.projetoId ? { ...pedido, projeto: this.projetoId } : pedido;
    const req = this.afinidade && !c.afinidade ? { ...c, afinidade: this.afinidade } : c;
    if (this.llm.mode !== "demo") return this.llm.run(req);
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

  /**
   * Mensagem do usuário no chat. Durante uma execução (ou uma resposta do Commander), a mensagem entra na
   * fila (`queued: true`) e é atendida quando o trabalho atual termina, na ordem de chegada (T16).
   */
  /** nível do modelo com que o chefe responde no chat (seletor da caixa de texto); vale para as próximas mensagens */
  chatTier: Tier = "medium";

  /** Marca que o usuário clicou "Pedir ajuste" numa aprovação aberta: a próxima mensagem vai direto como revise (INC-27). */
  pedirAjusteAprovacao(): boolean {
    if (!this.pending) return false;
    this.esperandoAjuste = true;
    return true;
  }

  get aguardandoAjuste(): boolean {
    return this.esperandoAjuste && !!this.pending;
  }

  /** `automatico`: aviso do próprio Armes, que nunca vale como o ajuste de plano que o usuário ficou de escrever. */
  send(text: string, tier?: Tier, anexos?: Anexos, opts: { automatico?: boolean } = {}): { queued: boolean; position?: number; revised?: boolean } {
    const t = text.trim();
    if (!t) return { queued: false };
    if (tier) this.chatTier = tier;
    const id = randomUUID();
    const ax = anexos?.caminhos.length ? anexos : undefined;
    const doAnexo = ax ? { anexos: ax.caminhos } : {};
    if (this.esperandoAjuste && this.pending && !opts.automatico) {
      this.esperandoAjuste = false;
      this.emit({ type: "message", id, role: "user", text: t, ...doAnexo });
      this.remember("user", t);
      this.decide({ kind: "revise", feedback: t });
      return { queued: false, revised: true };
    }
    if (this.busy) {
      this.queue.push({ id, text: t, ...(ax ? { anexos: ax } : {}) });
      this.emit({ type: "message", id, role: "user", text: t, queued: true, ...doAnexo });
      return { queued: true, position: this.queue.length };
    }
    this.emit({ type: "message", id, role: "user", text: t, ...doAnexo });
    this.begin(() => this.handle(t, ax));
    return { queued: false };
  }

  /** Marca a sessão como ocupada enquanto `work` roda; no fim, atende a próxima mensagem da fila. */
  private begin(work: () => Promise<void>) {
    this.busy = true;
    void work().finally(() => {
      this.busy = false;
      if (this.nextLlm) {
        this.llm = this.nextLlm;
        this.nextLlm = undefined;
      }
      this.pending = undefined;
      this.drain();
    });
  }

  private drain() {
    if (this.busy) return;
    const next = this.queue.shift();
    if (!next) return;
    this.emit({ type: "message", id: next.id, role: "user", text: next.text, ...(next.anexos ? { anexos: next.anexos.caminhos } : {}) }); // mesmo id: sai da fila
    this.begin(() => this.handle(next.text, next.anexos));
  }

  /** Começa o fluxo direto, sem passar pela conversa (usado pela CLI, onde tudo é tarefa). */
  startTask(text: string) {
    const t = text.trim();
    if (!t || this.busy) return false;
    this.emit({ type: "message", id: randomUUID(), role: "user", text: t });
    this.begin(() => this.execute(t));
    return true;
  }

  /** Nova conversa: abre uma sessão nova e limpa o chat (o histórico das execuções continua guardado). */
  newConversation() {
    if (this.busy || this.pinned) return false;
    this.openSession();
    this.convo = [];
    this.emit({ type: "conversation" });
    return true;
  }

  decide(d: Decision) {
    if (!this.pending) return false;
    this.esperandoAjuste = false;
    const p = this.pending;
    this.pending = undefined;
    p.resolve(d);
    return true;
  }

  /**
   * Parar: aborta a chamada ao modelo, o loop de ferramentas (o processo do bash é morto), nega os pedidos
   * de permissão abertos, rejeita a aprovação pendente e descarta a fila. Devolve quantas mensagens saíram da fila.
   */
  stop(): { discarded: number } {
    this.abort?.abort();
    for (const a of [...this.asks.values()]) a.settle("denied", "stop");
    this.decide({ kind: "reject" });
    const dropped = this.queue.splice(0);
    for (const m of dropped) this.emit({ type: "message", id: m.id, role: "user", text: m.text, discarded: true, ...(m.anexos ? { anexos: m.anexos.caminhos } : {}) });
    return { discarded: dropped.length };
  }

  // ---------------------------------------------------------------- sessões (T16)

  private sessionInfo(r: SessionRow): SessionInfo {
    const current = r.id === this.sid;
    const status: SessionInfo["status"] = !current || !this.run ? "idle" : this.run.status === "waiting_approval" ? "waiting" : "running";
    return {
      id: r.id,
      title: r.title || "(sem mensagens)",
      startedAt: r.startedAt,
      lastEventAt: r.lastEventAt,
      totalUsd: r.runsUsd + r.chatUsd,
      status,
      current,
      runs: r.runs,
      ...(r.project ? { project: r.project } : {}),
    };
  }

  /** Sessões da mais recente para a mais antiga. */
  sessions(): SessionInfo[] {
    return this.store
      .listSessions()
      .filter((r) => this.owns(r.id))
      .map((r) => this.sessionInfo(r));
  }

  /**
   * Retoma uma sessão antiga: os próximos eventos vão para ela, a memória curta do Commander volta (últimas
   * mensagens) e a pasta do projeto da sessão passa a valer. Recusa (`busy`) durante uma execução.
   */
  resumeSession(id: string): { ok: true; session: SessionInfo } | { ok: false; reason: "busy" | "not_found" } {
    const row = this.owns(id) ? this.store.getSession(id) : undefined;
    if (!row) return { ok: false, reason: "not_found" };
    if (this.busy) return { ok: false, reason: "busy" };
    this.sid = id;
    if (row.project) this.project = row.project;
    this.convo = [];
    const msgs = this.store
      .sessionEvents(id)
      .filter((e): e is StoredEvent & Extract<ArmesEvent, { type: "message" }> => e.type === "message" && e.role !== "system" && !e.streaming && !e.queued && !e.discarded);
    const latest = new Map<string, (typeof msgs)[number]>();
    for (const m of msgs) latest.set(m.id, m);
    for (const m of [...latest.values()].slice(-8)) this.remember(m.role === "user" ? "user" : "commander", m.text);
    const session = this.sessionInfo({ ...row, lastEventAt: this.now() });
    this.emit({ type: "session", action: "resumed", info: session });
    return { ok: true, session };
  }

  // ---------------------------------------------------------------- permissões (T15 ponta a ponta)

  /** Troca o modo de permissão; vale já para as próximas chamadas de ferramenta (inclusive no meio da execução). */
  setPermissionMode(mode: string): boolean {
    if (!PERMISSION_MODES.includes(mode as PermissionMode)) return false;
    this.permMode = mode as PermissionMode;
    for (const [ws, o] of this.workspaces) if (!o.fixed) ws.setPolicy(o.writePaths ? { ...policyForMode(this.permMode), writePaths: o.writePaths } : policyForMode(this.permMode));
    this.say("system", `Modo de permissão das ferramentas: ${mode}.`);
    return true;
  }

  /**
   * Resposta humana a um pedido `ask` (POST /api/permission). `remember: "session"` libera chamadas iguais
   * (mesma ferramenta, ou o mesmo comando do bash) até o fim da sessão. Falso se o pedido não existe mais.
   */
  answerPermission(id: string, allow: boolean, remember?: "session"): boolean {
    const a = this.asks.get(id);
    if (!a) return false;
    if (allow && remember === "session") this.remembered.add(`${this.sid}|${a.key}`);
    a.settle(allow ? "allowed" : "denied", "human", allow ? remember : undefined);
    return true;
  }

  // ---------------------------------------------------------------- recuperação ao abrir

  /**
   * Chame ao subir. Execuções que ficaram abertas porque o app fechou e têm checkpoint do grafo:
   * - paradas numa aprovação voltam com os botões ativos (nada do que já foi pago é refeito);
   * - cortadas no meio de um nó pedem confirmação (aprovar = retomar do nó que estava rodando).
   * As demais (sem checkpoint) são encerradas como "interrompidas", com aviso no chat.
   */
  recover() {
    const chat = (this.pinned ? undefined : this.store.lastEvent("chat", PROJECT_SESSION_PREFIX)) as any;
    if (chat) this.chatUsage = chat.usage;
    let resumed = false;
    for (const run of this.store.openRuns().filter((r) => this.owns(r.session))) {
      const r = !resumed && !this.busy ? this.tryResume(run) : undefined;
      if (r) {
        resumed = true;
        this.busy = true;
        if (run.session && this.store.getSession(run.session)) this.sid = run.session;
        this.run = r.run;
        this.say(
          "commander",
          r.confirm
            ? `O app foi fechado no meio da execução “${taskLabel(run.task)}”.${this.lastActivity(run)} Posso retomar de onde parou (${cursorOf(r.checkpoint.root)}): o que já foi concluído não é refeito. Custo até aqui: ${usd(run.totalUsd, run.costEstimated)}. Aprove para retomar ou rejeite para encerrar.`
            : `Retomei a execução “${taskLabel(run.task)}”: o plano já está pronto e aguarda a sua aprovação. Nada foi gasto de novo.`,
        );
        this.run = undefined;
        this.begin(() => this.execute(run.task, r));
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
    // os avisos vão para a sessão da execução (o SSE por sessão mostra o fim dela)
    const prev = this.sid;
    if (run.session && this.store.getSession(run.session)) this.sid = run.session;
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
    this.sid = prev;
  }

  private stopOrphanAgents(agents: Iterable<AgentInfo>) {
    for (const a of agents) {
      if (a.status === "running" || a.status === "waiting") {
        this.setAgent(a, { status: a.id === "commander" ? "idle" : "stopped", endedAt: this.now() });
      }
    }
  }

  /** O que estava acontecendo na última atividade gravada da execução (para o aviso ao reiniciar). */
  private lastActivity(run: RunInfo): string {
    const events = this.store.eventsOf(run.id);
    const last = [...events].reverse().find((e) => e.type === "tool" || e.type === "agent") as any;
    if (!last) return "";
    const when = new Date(last.ts ?? run.startedAt).toLocaleTimeString("pt-BR");
    return last.type === "tool"
      ? ` Última atividade (${when}): ferramenta ${last.name} (${last.status}).`
      : ` Última atividade (${when}): ${last.agent.name} (${last.agent.status}).`;
  }

  private interruptedText(run: RunInfo) {
    return `A execução “${taskLabel(run.task)}” foi interrompida porque o app foi fechado enquanto ela rodava.${this.lastActivity(run)} O que já foi gerado ficou no histórico (custo até ali: ${usd(run.totalUsd, run.costEstimated)}). Envie a tarefa de novo para refazer.`;
  }

  // ---------------------------------------------------------------- conversa e roteamento

  /** O Commander lê a mensagem: conversa (barato) ou abre o fluxo do workflow. */
  private async handle(text0: string, anexos?: Anexos) {
    this.abort = new AbortController();
    const history = this.convo.map((m) => `${m.role === "user" ? "Usuário" : this.chefe}: ${m.text}`).join("\n");
    // imagens coladas: o modelo as vê nesta mensagem; os caminhos ficam no texto para repassar à bancada (e no histórico)
    const text = anexos?.caminhos.length ? `${text0}\n\n(Imagens de referência coladas pelo usuário, gravadas no projeto: ${anexos.caminhos.join(", ")}. Ao pedir trabalho a uma bancada sobre elas, ponha esses caminhos no pedido: os agentes as abrem com ver_imagem.)` : text0;
    this.remember("user", text);
    const context = this.context?.() ?? "";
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
        tier: this.chatTier,
        system: this.persona?.system?.() ?? ROUTER_SYSTEM,
        prompt: `${context ? `${context}\n\n` : ""}${history ? `Conversa recente:\n${history}\n\n` : ""}Mensagem do usuário: ${text}`,
        ...(anexos?.images.length ? { images: anexos.images } : {}),
        demoTask: text,
        ...(context || this.persona ? { demoFacts: { ...(context ? { context } : {}), ...(this.persona ? { persona: this.persona.nome } : {}) } } : {}),
        signal: this.abort.signal,
        onDelta: (d) => {
          acc += d;
          if (mode === "?") decide();
          else if (mode === "chat") this.emit({ type: "delta", target: "message", id, text: d });
        },
      });
      this.addChatUsage(res.usage, res.model);
      if (res.text.trimStart().toUpperCase().startsWith("TAREFA:")) {
        const resumoChefe = res.text.trimStart().replace(/^TAREFA:\s*/i, "").trim();
        const pedido = this.pedidoDaTarefa ? this.pedidoDaTarefa(resumoChefe, text) : text;
        await this.execute(pedido);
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
      const limite = limiteDoMes(err);
      if (limite) {
        const falha = explicarFalha(limite.message);
        this.say("system", textoDaFalha(falha), falha);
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
    this.runWrites = 0;
    this.lastStopKind = undefined;
    this.lastCheckVerdict = undefined;
    this.esperandoAjuste = false;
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
        session: this.sid,
      };
      this.setRun({});
      this.commander = this.newAgent(runId, "commander", this.chefe, "orquestrador", "medium", "orquestrador");
      this.setAgent(this.commander, { status: "running", startedAt: this.now() });
      if (!this.silencioso) {
        const route = this.wf.nodes
          .flatMap((n) => (n.type === "task" ? [[n.agent, n.tier] as const] : n.type === "join" && n.agent ? [[n.agent, n.tier ?? "medium"] as const] : []))
          .map(([a, t]) => `**${a}** → \`${this.llm.modelFor(t)}\` (${t})`)
          .join(" · ");
        const approval = this.wf.nodes.some((n) => n.type === "approval") ? " Antes de implementar, você aprova o plano." : "";
        this.say("commander", `Entendi como uma tarefa. Vou rodar o workflow \`${this.wf.name}\`: ${route}.${approval}`);
      }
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
      } else if (finalStatus === "done") {
        if (!this.silencioso) await this.summarize(task, state);
      } else if (finalStatus === "interrupted") {
        this.say("commander", `Você interrompeu a execução. Custo até aqui: ${usd(guard.spent, guard.costEstimated)}${guard.costEstimated ? " (estimado, pois a chamada foi cortada)" : ""}.`);
      } else {
        const falha = explicarFalha(stopReason ?? "motivo desconhecido");
        this.say("commander", `Execução encerrada: ${textoDaFalha(falha)}`, falha);
      }
    } catch (err) {
      const limite = limiteDoMes(err);
      if (limite) {
        // só o resumo chega aqui: os nós já terminaram e os portões deles já rodaram
        finalStatus = "stopped";
        stopReason = this.motivoDoMes(limite);
        const falha = explicarFalha(stopReason);
        this.say("commander", `Execução encerrada: ${textoDaFalha(falha)}`, falha);
      } else {
        finalStatus = "error";
        stopReason = err instanceof Error ? err.message : String(err);
        this.lastStopKind ??= /429|5\d\d|timeout|rate|network|connect|provedor/i.test(stopReason) ? "provider" : "error";
        const falha = explicarFalha(stopReason);
        this.say("system", `Erro no Commander: ${textoDaFalha(falha)}`, falha);
      }
    }

    const verificacao = this.lastCheckVerdict as VerificacaoResultado | undefined;
    let stopKind = this.lastStopKind as StopKind | undefined;
    if (finalStatus === "done") {
      stopKind = verificacao?.veredito === "fail" ? "check-fail" : undefined;
    } else if (!stopKind) {
      if (finalStatus === "interrupted") stopKind = "user";
      else if (finalStatus === "error") stopKind = /429|5\d\d|timeout|rate|network|connect|provedor/i.test(stopReason ?? "") ? "provider" : "error";
      else if (finalStatus === "stopped") {
        const r = stopReason ?? "";
        if (/limite de \d+ turnos|maxTurns/i.test(r)) stopKind = "maxTurns";
        else if (/orçamento|maxUsd/i.test(r)) stopKind = "usd";
        else if (/tempo ativo|maxSeconds/i.test(r)) stopKind = "time";
        else if (/iterações|maxIterations/i.test(r)) stopKind = "iterations";
        else if (/repetid|sem progresso/i.test(r)) stopKind = "repeat";
        else stopKind = "error";
      }
    }
    this.setAgent(this.commander, { status: finalStatus === "done" ? "done" : "idle", endedAt: this.now() });
    this.setRun({
      status: finalStatus,
      stopReason,
      ...(stopKind ? { stopKind } : {}),
      ...(verificacao ? { verificacao } : {}),
      endedAt: this.now(),
    });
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
      task: (req) =>
        req.node.type === "task" && req.node.tools
          ? this.toolTask(req, runId, task)
          : req.node.type === "task" && req.node.cascade
            ? this.cascadeTask(req, runId, task)
            : this.agentTask(req, runId, task),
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

  /** Regras globais de parada, contando as chamadas ainda em voo dos ramos paralelos (menos a do próprio chamador). */
  private guardCheckHit(self = 0): StopHit | null {
    const g = this.guard!;
    const hit = g.checkHit();
    if (hit) return hit;
    const max = this.cfg.stop.maxIterations;
    const others = this.inflight - self;
    if (others > 0 && g.calls + others >= max) return { kind: "iterations", msg: `limite de ${max} iterações` };
    return null;
  }

  private guardCheck(self = 0): string | null {
    const hit = this.guardCheckHit(self);
    if (hit) this.lastStopKind = hit.kind;
    return hit?.msg ?? null;
  }

  /** Registra uma chamada paga: agente na UI e no SQLite, regras globais e orçamento do ramo. */
  private paid(a: AgentInfo, res: LlmResult, req: TaskRequest, status: "done" | "stopped" = "done") {
    this.setAgent(a, { status, output: res.text, usage: res.usage, model: res.model, endedAt: this.now() });
    const rep = this.guard!.recordHit(res.text, res.usage.costUsd, res.usage.estimated);
    if (rep) this.lastStopKind = rep.kind;
    req.budget.charge(res.usage.costUsd);
    this.setRun({});
    return rep?.msg ?? null;
  }

  private startAgent(req: TaskRequest, runId: string, key: string, name: string, tier: Tier, papel: Papel, role: string) {
    const n = (req.attempts[key] = (req.attempts[key] ?? 0) + 1);
    const agent = this.newAgent(runId, `${key}-${n}`, n > 1 ? `${name} #${n}` : name, role, tier, papel, req.ramo);
    agent.stepId = req.path;
    this.setAgent(agent, { status: "running", startedAt: this.now(), output: "" });
    return { agent, n };
  }

  /** Anota que a execução parou no limite do mês e devolve o motivo que o usuário lê. */
  private motivoDoMes(limite: LimiteMensalError, conferencia = ""): string {
    this.lastStopKind = "mes";
    return this.runWrites > 0 ? `${limite.message} O que foi gravado continua na pasta${conferencia ? `; ${conferencia}` : ""}.` : limite.message;
  }

  /** Fim de um nó que bateu no limite do mês: a execução para, sem virar erro. */
  private pararPeloMes(a: AgentInfo, limite: LimiteMensalError, conferencia?: string): TaskResult {
    const reason = this.motivoDoMes(limite, conferencia);
    this.setAgent(a, { status: "stopped", error: reason, endedAt: this.now() });
    return { kind: "stopped", reason };
  }

  /** Fim de um nó cuja chamada ao modelo não deu certo (o Parar com resposta parcial é tratado por quem chamou). */
  private chamadaFalhou(a: AgentInfo, nome: string, err: unknown, signal: AbortSignal): TaskResult {
    const limite = limiteDoMes(err);
    if (limite && !signal.aborted) return this.pararPeloMes(a, limite);
    const msg = err instanceof Error ? err.message : String(err);
    this.setAgent(a, { status: "error", error: msg, endedAt: this.now() });
    return signal.aborted ? { kind: "aborted" } : { kind: "failed", reason: `${nome} falhou: ${msg}` };
  }

  /**
   * Portões depois da parada no limite do mês: rodam uma vez, sem devolver nada ao agente, para o cartão dizer em que
   * estado ficou o que foi gravado.
   */
  private async conferirGravado(gates: NonNullable<SessionOptions["gates"]>, req: TaskRequest, ws: Workspace): Promise<string> {
    const partes: string[] = [];
    let comandoReprovou = false;
    const exec = async (command: string) => {
      const saida = await ws.execAsync("bash", { command, timeout_ms: TEMPO_CONFERENCIA_MS }, { signal: req.signal });
      const { resultado } = classificarComando("bash", { command }, saida, { forcarVerificacao: true });
      partes.push(`\`${command}\` ${RESULTADO_TXT[resultado]}`);
      if (resultado === "falhou" || resultado === "tempo") comandoReprovou = true;
      return saida;
    };
    try {
      // "expensive" é o verificador que chama modelo: sem saldo, ele fica de fora
      const fr = await runVerifiers(gates({ nodeId: req.node.id, agent: req.agent, exec }), "medium");
      if (!fr.ran.length) return "";
      this.lastCheckVerdict = {
        veredito: !fr.passed ? "fail" : fr.veredito === "inconclusive" ? "inconclusive" : "pass",
        comando: fr.failedAt ?? fr.ran.join(", "),
        tentativas: 1,
        ...(fr.passed ? {} : { saida: fr.feedback.slice(0, 1000) }),
      };
      if (!fr.passed && !comandoReprovou) {
        const [primeira] = (fr.outcomes.at(-1)?.feedback ?? "").trim().split("\n");
        partes.push(`a conferência reprovou: ${primeira.slice(0, 240).replace(/\.$/, "")}`);
      }
      return partes.join(", ") || "nenhum teste rodou";
    } catch {
      return "a conferência não rodou";
    }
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
      return this.chamadaFalhou(agent, req.agent, err, req.signal);
    } finally {
      this.inflight--;
    }
  }

  /**
   * Nó task com ferramentas (L1): roda o loop de src/agent (`runAgentLoop`) na pasta do projeto, com o
   * Workspace e a política do modo de permissão. Cada turno é uma chamada paga (StopGuard, orçamento do ramo,
   * `usage` com cache no agente); cada ferramenta vira um evento `tool` (início e fim); pedidos `ask` viram
   * eventos `permission` e pausam o nó até a resposta (POST /api/permission), o tempo esgotar ou o Parar.
   */
  private async toolTask(req: TaskRequest, runId: string, task: string): Promise<TaskResult> {
    const node = req.node.type === "task" ? req.node : undefined;
    const names = toolsOf(node?.tools);
    // perfil do laço: o padrão (v17) com o que a técnica perfil-agente da bancada mudar
    const prof = { ...PROFILE, ...(node?.perfil ?? {}) };
    const extras = this.extraTools?.({ id: req.node.id, agent: req.agent }) ?? [];
    const why = this.guardCheck();
    if (why) return { kind: "stopped", reason: why };
    const b = req.budget.check();
    if (b) return { kind: "failed", reason: b };
    const { agent, n } = this.startAgent(req, runId, req.path, req.agent, req.tier, req.papel, req.path);
    let driver: TurnDriver;
    try {
      const spec: AgentDriverSpec = {
        agent: req.agent,
        tier: req.tier,
        tools: names,
        demoTask: task,
        demoFacts: { feedback: req.feedback || undefined, attempt: n },
        ...(this.afinidade ? { afinidade: `${this.afinidade}:${req.node.id}` } : {}),
        ...(this.projetoId ? { projeto: this.projetoId } : {}),
      };
      driver = this.toolDriver ? this.toolDriver(spec) : this.llm.agentDriver(spec);
      mkdirSync(this.project, { recursive: true });
    } catch (err) {
      return this.chamadaFalhou(agent, req.agent, err, req.signal);
    }
    this.setAgent(agent, { tools: names, turns: 0, model: driver.model, usage: { input: 0, output: 0, costUsd: 0, cacheRead: 0, cacheWrite: 0 } });

    let callId: string | undefined;
    const fixed = node?.mode !== undefined;
    const ws = new Workspace(this.project, {
      policy: this.nodePolicy(node),
      audit: this.audit,
      ...(this.askTimeoutMs !== undefined ? { askTimeoutMs: this.askTimeoutMs } : {}),
      onAsk: (r, signal) => this.onAsk(r, signal, agent, req, callId),
    });
    this.workspaces.set(ws, { fixed, writePaths: node?.writePaths });
    const write = (text: string) => {
      agent.output = (agent.output ?? "") + text;
      this.emit({ type: "delta", target: "agent", id: agent.id, text });
    };
    const toolEvent = (c: ToolCall, patch: Partial<ToolEvent>): ToolEvent => {
      const { args, truncated } = summarizeArgs(c.arguments as Record<string, unknown>);
      const path = toolPath(c.name, c.arguments as Record<string, unknown>);
      return {
        type: "tool",
        runId,
        agentId: agent.id,
        stepId: req.path,
        callId: c.id,
        name: c.name,
        args,
        ...(truncated ? { argsTruncated: true } : {}),
        ...(path !== undefined ? { path } : {}),
        status: "running",
        ...patch,
      };
    };
    const canWrite = names.some((n) => n === "write_file" || n === "edit_file");
    if (canWrite && this.antesDeGravar) {
      await this.antesDeGravar();
    }
    const spillFiles: string[] = [];
    const baseSpill = names.includes("bash") ? createScratchSpill(this.project) : undefined;
    const spill = baseSpill
      ? (output: string) => {
          const f = baseSpill(output);
          spillFiles.push(f);
          return f;
        }
      : undefined;
    let leituraSpillSeq = 0;
    const limitarSaidaApp = (toolName: string, out: string): string => {
      if (!this.tetoLeituraChars || toolName === "bash" || out.length <= this.tetoLeituraChars) return out;
      const k = Math.floor(this.tetoLeituraChars * 0.45);
      const omitido = out.slice(k, out.length - k);
      const linhasOmitidas = omitido.split("\n").length;
      const rel = `.scratch/leitura-${++leituraSpillSeq}.txt`;
      try {
        mkdirSync(resolve(this.project, ".scratch"), { recursive: true });
        writeFileSync(resolve(this.project, rel), out, "utf8");
        spillFiles.push(rel);
      } catch {
        /* sem spill em disco */
      }
      return `${out.slice(0, k)}\n... [${linhasOmitidas} linhas / ${omitido.length} caracteres omitidos; saída completa em ${rel}] ...\n${out.slice(-k)}`;
    };
    // queda no meio do nó: o histórico do laço volta do último turno completo (o que já foi gravado no projeto fica)
    const saved = this.store.loadLoopCheckpoint<{ v: 1; turn: number; messages: Message[] }>(runId, req.path);
    const resume = saved?.v === 1 && saved.messages.length ? { messages: saved.messages, turn: saved.turn } : undefined;
    if (resume) write(`[retomado do turno ${resume.turn}: o histórico do agente foi restaurado do último turno completo]
`);
    let halt: { kind: "stopped" | "failed"; reason: string; stopKind?: StopKind } | undefined;
    let lastAssistantText = "";
    let parteCortada = "";
    const memoria = this.memoriaProjeto?.trim() ? `\n\n${this.memoriaProjeto.trim()}` : "";
    const system = `${req.system.trimEnd()}\n\n${toolNote(names)}${buildAmbienteBlock(this.project)}${memoria}`;
    const estadoBloco = this.estadoProjeto?.()?.trim();
    const promptFinal = estadoBloco ? `${estadoBloco}\n\n${req.prompt}` : req.prompt;
    const hasReview = !!node?.check || !!this.reviewExtra || !!this.gates;
    const gateTentativas = new Map<string, number>();

    this.inflight++;
    try {
      const r = await runAgentLoop(
        driver,
        {
          system,
          prompt: promptFinal,
          tools: [
            ...(node?.perfil || node?.descricoes
              ? profileTools(names, { richTools: prof.richTools, parity: prof.parity }).map((t) => (node?.descricoes?.[t.name as ToolName] ? { ...t, description: node.descricoes[t.name as ToolName]! } : t))
              : toolSchemas(names)),
            ...extras.map((x) => x.tool),
          ],
          maxTurns: node?.maxTurns ?? prof.defaultMaxTurns,
          maxUsd: Number.POSITIVE_INFINITY, // o teto em US$ é do StopGuard e do orçamento do ramo
          repeatWindow: this.cfg.stop.repeatWindow,
          truncateChars: prof.truncateChars,
          // testar antes de parar só faz sentido se o agente grava (nós de leitura encerram direto)
          ...(canWrite ? { verifyBeforeStop: prof.verifyBeforeStop, requireWrite: false, ...(prof.verifyResult ? { verifyResult: true } : {}) } : {}),
          pruneKeep: 0,
          pruneAboveTokens: 0,
          stablePrefix: prof.stablePrefix,
          signal: req.signal,
          ...(resume ? { resume } : {}),
          onlineProbe: defaultOnlineProbe(),
        },
        {
          spill,
          onOffline: (i) =>
            write(i.waiting ? "\n[sem rede: o agente está em pausa e volta sozinho quando a conexão voltar]\n" : `\n[rede de volta depois de ${Math.round((i.waitedMs ?? 0) / 1000)} s: retomando]\n`),
          onCheckpoint: (s) => this.store.saveLoopCheckpoint(runId, req.path, { v: 1, turn: s.turn, messages: s.messages }),
          ...(hasReview
            ? {
                review: async () => {
                  if (node?.check) {
                    const fb = await this.runCheck(node.check, req, agent, write);
                    if (fb) return fb;
                  }
                  if (this.gates) {
                    const vs = this.gates({
                      nodeId: req.node.id,
                      agent: req.agent,
                      exec: (command) => ws.execAsync("bash", { command, timeout_ms: TEMPO_CONFERENCIA_MS }, { signal: req.signal }),
                    });
                    if (vs.length) {
                      const fr = await runVerifiers(vs);
                      if (!fr.passed && fr.failedAt) {
                        const tent = (gateTentativas.get(fr.failedAt) ?? 0) + 1;
                        gateTentativas.set(fr.failedAt, tent);
                        if (tent <= this.maxDevolucoesGate) {
                          return `Portão automático (${fr.failedAt}, tentativa ${tent}/${this.maxDevolucoesGate}): ${fr.feedback}`;
                        }
                        this.lastCheckVerdict = {
                          veredito: "fail",
                          comando: fr.failedAt,
                          saida: fr.feedback.slice(0, 1000),
                          tentativas: tent,
                          esgotado: true,
                        };
                        return null;
                      }
                      if (fr.passed) {
                        this.lastCheckVerdict ??= {
                          // sem nenhum comando rodado não há prova: os portões estáticos sozinhos não valem "passou"
                          veredito: fr.veredito === "inconclusive" ? "inconclusive" : "pass",
                          comando: fr.ran.join(", ") || "gates",
                          tentativas: 1,
                        };
                      }
                    }
                  }
                  if (this.reviewExtra) {
                    const fb = await this.reviewExtra({ nodeId: req.node.id, agent: req.agent, output: lastAssistantText });
                    if (fb) return fb;
                  }
                  return null;
                },
              }
            : {}),
          check: () => {
            const g = this.guardCheckHit(1);
            if (g) {
              this.lastStopKind = g.kind;
              return (halt = { kind: "stopped", reason: g.msg, stopKind: g.kind }).reason;
            }
            const bb = req.budget.check();
            if (bb) {
              this.lastStopKind = "usd";
              return (halt = { kind: "failed", reason: bb, stopKind: "usd" }).reason;
            }
            return null;
          },
          onTurn: ({ message, usage }) => {
            const txt = message.content.map((c) => (c.type === "text" ? c.text : "")).join("");
            if (txt.trim()) lastAssistantText = parteCortada + txt;
            // resposta cortada que o laço manda continuar: os trechos valem como uma resposta só
            parteCortada = message.stopReason === "length" && !message.content.some((c) => c.type === "toolCall") ? parteCortada + txt : "";
            // a frase que o agente escreveu antes das ferramentas vira a narração do turno no chat
            if (message.content.some((c) => c.type === "toolCall")) {
              const said = txt.replace(/\s+/g, " ").trim();
              if (said) this.emit({ type: "narration", runId, agentId: agent.id, stepId: req.path, text: said.length > 400 ? `${said.slice(0, 399)}…` : said });
            }
            const rep = this.toolTurnPaid(agent, usage, message.content, req);
            if (rep) halt = { kind: "stopped", reason: rep, stopKind: "repeat" };
            return rep;
          },
          onDelta: write,
          onToolStart: (c) => {
            callId = c.id;
            write(`${agent.output ? "\n" : ""}[ferramenta] ${toolLine(c.name, c.arguments as Record<string, unknown>)}\n`);
            this.emit(toolEvent(c, { status: "running" }));
          },
          exec: async (c, signal) => {
            const x = extras.find((e) => e.tool.name === c.name);
            if (x) {
              const args = (c.arguments ?? {}) as Record<string, unknown>;
              try {
                const got = await x.run(args, {
                  signal,
                  agent: req.agent,
                  permissionMode: node?.mode ?? this.permMode,
                  autorizar: async (a, d) => {
                    const r = await ws.autorizar(c.name, a, d, signal);
                    return { ok: r.ok, humano: r.by === "human", ...(r.erro ? { erro: r.erro } : {}) };
                  },
                });
                if (typeof got === "string") return limitarSaidaApp(c.name, got);
                return { ...got, text: limitarSaidaApp(c.name, got.text) };
              } catch (e) {
                return `erro: ${e instanceof Error ? e.message : String(e)}`;
              }
            }
            if (!names.includes(c.name as ToolName)) return `erro: ferramenta ${c.name} não está disponível para este agente (${names.join(", ")})`;
            const res = await ws.execAsync(c.name, c.arguments as Record<string, unknown>, { signal });
            return limitarSaidaApp(c.name, res);
          },
          onToolEnd: (c, out, ms) => {
            const o = toolOutcome(c.name, out);
            const { output, truncated } = clipOutput(out);
            write(`[ferramenta] → ${o.status}${o.interrupted ? " (interrompida)" : ""}\n`);
            this.emit(
              toolEvent(c, { status: o.status, output, ms, outputChars: out.length, ...(truncated ? { truncated: true } : {}), ...(o.interrupted ? { interrupted: true } : {}) }),
            );
          },
        },
      );
      if (r.status === "aborted") {
        this.setAgent(agent, { status: "stopped", endedAt: this.now() });
        return { kind: "aborted" };
      }
      if (r.status === "stopped") {
        if (!this.lastStopKind) {
          if (halt?.stopKind) this.lastStopKind = halt.stopKind;
          else if (r.stopReason === "maxTurns") this.lastStopKind = "maxTurns";
          else if (r.stopReason === "orçamento") this.lastStopKind = "usd";
          else if (/repetid|sem progresso/i.test(r.stopReason)) this.lastStopKind = "repeat";
        }
        const reason = halt?.reason ?? (r.stopReason === "maxTurns" ? `${req.agent}: limite de ${node?.maxTurns ?? prof.defaultMaxTurns} turnos` : `${req.agent}: ${r.stopReason}`);
        this.setAgent(agent, { status: "stopped", error: reason, endedAt: this.now() });
        return { kind: halt?.kind ?? "stopped", reason };
      }
      this.setAgent(agent, { status: "done", endedAt: this.now() });
      return { kind: "ok", text: r.text };
    } catch (err) {
      const limite = limiteDoMes(err);
      if (limite && !req.signal.aborted) {
        let conferencia = "";
        if (this.gates && this.runWrites > 0) {
          write("\n[limite do mês: conferindo o que foi gravado]\n");
          conferencia = await this.conferirGravado(this.gates, req, ws);
        }
        // Parar durante a conferência vale como Parar
        if (!req.signal.aborted) return this.pararPeloMes(agent, limite, conferencia);
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (!req.signal.aborted) {
        this.lastStopKind = /429|5\d\d|timeout|rate|network|connect|provedor/i.test(msg) ? "provider" : "error";
      }
      this.setAgent(agent, { status: req.signal.aborted ? "stopped" : "error", error: msg, endedAt: this.now() });
      return req.signal.aborted ? { kind: "aborted" } : { kind: "failed", reason: `${req.agent} falhou: ${msg}` };
    } finally {
      this.inflight--;
      this.workspaces.delete(ws);
      this.store.clearLoopCheckpoint(runId, req.path);
      // limpa saídas temporárias gravadas em .scratch/ nesta execução (INC-58)
      for (const rel of spillFiles) {
        try {
          rmSync(resolve(this.project, rel), { force: true });
        } catch {
          /* melhor esforço */
        }
      }
      // pedidos ainda abertos deste agente (ex.: erro no meio) não podem ficar pendurados na UI
      for (const a of [...this.asks.values()]) if (a.agent === agent) a.settle("denied", "stop");
    }
  }

  private checkRuns = new WeakMap<object, number>();
  private checkVerdicts = new WeakMap<object, VerificacaoResultado>();

  /** `check` do nó: roda o comando do workflow (não o agente) usando o classificador único (INC-07(a), INC-04). */
  private async runCheck(check: { command: string; maxAttempts?: number }, req: TaskRequest, agent: AgentInfo, write: (text: string) => void): Promise<string | null> {
    const max = check.maxAttempts ?? 3;
    const n = this.checkRuns.get(agent) ?? 0;
    if (n >= max) {
      const prev = this.checkVerdicts.get(agent);
      if (prev) this.lastCheckVerdict = prev;
      return null;
    }
    this.checkRuns.set(agent, n + 1);
    const runner = new Workspace(this.project, { policy: AUTONOMOUS_POLICY });
    const out = await runner.execAsync("bash", { command: check.command }, { signal: req.signal });
    const cls = classificarComando("bash", { command: check.command }, out, { forcarVerificacao: true });
    const ok = cls.resultado === "passou";
    const inconclusive = cls.resultado === "recusado" || cls.resultado === "tempo" || cls.resultado === "interrompido" || cls.resultado === "incerto";
    const verdict: VerificacaoResultado = {
      veredito: ok ? "pass" : inconclusive ? "inconclusive" : "fail",
      comando: check.command,
      tentativas: n + 1,
      resultado: cls.resultado,
      ...(ok ? {} : { saida: out.slice(-4000) }),
    };
    this.checkVerdicts.set(agent, verdict);
    this.lastCheckVerdict = verdict;
    write(`\n[conferência ${n + 1}/${max}] ${check.command} → ${ok ? "passou" : inconclusive ? "inconclusivo" : "falhou"}\n`);
    if (ok) return null;
    return `A conferência automática do projeto (\`${check.command}\`) ${inconclusive ? `não pôde concluir (${cls.resultado})` : "falhou"}. Leia a saída, corrija a causa e só encerre quando ela passar.\n\n${out.slice(-6000)}`;
  }

  /** Política do nó: modo (fixo ou da sessão) mais `writePaths` e `excludePaths` (CONT-10), se houver. */
  private nodePolicy(node: { mode?: PermissionMode; writePaths?: string[] } | undefined) {
    const p = policyForMode(node?.mode ?? this.permMode);
    const ex = this.excludePaths?.() ?? [];
    return {
      ...p,
      ...(node?.writePaths ? { writePaths: node.writePaths } : {}),
      ...(ex.length ? { excludePaths: ex } : {}),
    };
  }

  /** Um turno pago do agente com ferramentas: soma tokens (com cache) e custo, conta no StopGuard e no ramo. */
  private toolTurnPaid(agent: AgentInfo, u: TurnUsage, content: AssistantMessage["content"], req: TaskRequest): string | null {
    const a = agent.usage;
    const prompt = u.input + u.cacheRead + u.cacheWrite;
    const usage: Usage = {
      input: a.input + prompt,
      output: a.output + u.output,
      costUsd: a.costUsd + u.costUsd,
      cacheRead: (a.cacheRead ?? 0) + u.cacheRead,
      cacheWrite: (a.cacheWrite ?? 0) + u.cacheWrite,
      ...origemDoCusto(a, u),
      ...(a.estimated || u.estimated ? { estimated: true } : {}),
    };
    this.setAgent(agent, { usage, turns: (agent.turns ?? 0) + 1 });
    // a assinatura do turno (texto + chamadas, sem os ids gerados pelo provedor) alimenta o detector de
    // repetição: turnos idênticos seguidos = agente preso
    const sig = JSON.stringify(content.map((c) => (c.type === "toolCall" ? [c.name, c.arguments] : c.type === "text" ? c.text : "")));
    const rep = this.guard!.recordHit(sig, u.costUsd, u.estimated);
    if (rep) this.lastStopKind = rep.kind;
    req.budget.charge(u.costUsd);
    this.setRun({});
    return rep?.msg ?? null;
  }

  /**
   * Pedido `ask` do Workspace: publica o evento `permission` (pending), pausa o relógio e a execução
   * (`waiting_approval`, agente `waiting`) e espera `answerPermission`, o tempo esgotar (o Workspace aborta o
   * `signal`: expired, nega) ou o Parar (denied por stop). Regra lembrada na sessão libera sem perguntar.
   */
  private onAsk(r: AskRequest, signal: AbortSignal, agent: AgentInfo, req: TaskRequest, callId: string | undefined): Promise<AskDecision> {
    const key = rememberKey(r.tool, r.args);
    const base: PermissionEvent = {
      type: "permission",
      id: r.id,
      runId: agent.runId,
      agentId: agent.id,
      stepId: req.path,
      ...(callId ? { callId } : {}),
      tool: r.tool,
      args: summarizeArgs(r.args).args,
      reason: r.reason,
      createdAt: r.createdAt,
      timeoutMs: r.timeoutMs,
      status: "pending",
    };
    if (this.remembered.has(`${this.sid}|${key}`)) {
      this.emit({ ...base, status: "allowed", decidedBy: "remembered", remember: "session" });
      return Promise.resolve("allow");
    }
    return new Promise<AskDecision>((resolveAsk) => {
      const entry: PendingAsk = {
        ev: base,
        key,
        agent,
        settle: (status, by, remember) => {
          if (!this.asks.has(r.id)) return;
          this.asks.delete(r.id);
          this.emit({ ...base, status, decidedBy: by, ...(remember ? { remember } : {}) });
          if (![...this.asks.values()].some((x) => x.agent === agent) && agent.status === "waiting") this.setAgent(agent, { status: "running" });
          if (this.asks.size === 0 && this.run && !req.signal.aborted) {
            this.guard?.resume();
            this.setRun({ status: "running" });
          }
          resolveAsk(status === "allowed" ? "allow" : "deny");
        },
      };
      this.asks.set(r.id, entry);
      this.guard?.pause(); // o tempo que o humano leva para decidir não conta no limite de tempo ativo
      this.setRun({ status: "waiting_approval" });
      this.setAgent(agent, { status: "waiting" });
      this.emit(base);
      signal.addEventListener("abort", () => entry.settle(req.signal.aborted ? "denied" : "expired", req.signal.aborted ? "stop" : "timeout"), { once: true });
    });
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
      } else halt = this.chamadaFalhou(a, a.name, err, signal);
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
    const outcomeTxt =
      this.runWrites > 0
        ? `${this.wf.nodes.some((n) => n.type === "approval") ? "Plano aprovado e código entregue" : "Código entregue"} (${this.runWrites} gravação(ões)).`
        : "Concluída sem alterações (nenhum arquivo gravado).";
    if (this.resumoModo === "template") {
      // ECON-05b: resumo determinístico sem chamada LLM extra
      const texto = [
        `Concluí a execução. ${outcomeTxt}`,
        ...rows,
        `Total: ${usd(total, anyEst)} · tempo ativo: ${(guard.activeMs / 1000).toFixed(0)}s.`,
      ].join("\n");
      this.say("commander", texto);
      this.remember("commander", texto);
      return;
    }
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
        system: `Você é o ${this.chefe} no Armes. Resuma a execução em português, curto (até 6 linhas), citando os modelos e custos de cada agente e o total, usando só os dados informados.`,
        prompt: `Tarefa: ${task}\n\n${facts}\n\n${sections}`,
        demoTask: task,
        demoFacts: {
          agents: worked.map((a) => ({ name: a.name, model: a.model, cost: usd(a.usage.costUsd, a.usage.estimated) })),
          total: usd(total, anyEst),
          // o resultado sai do que aconteceu de fato (nada gravado = "concluída sem alterações")
          outcome: this.runWrites > 0 ? `${this.wf.nodes.some((n) => n.type === "approval") ? "plano aprovado e " : ""}código entregue (${this.runWrites} gravação(ões))` : "concluída sem alterações (nenhum arquivo gravado)",
        },
        signal: this.abort?.signal,
        onDelta: (t) => this.emit({ type: "delta", target: "message", id, text: t }),
      });
      this.emit({ type: "message", id, role: "commander", text: res.text });
      this.remember("commander", res.text);
      this.commanderPaid(res.usage, res.text);
    } catch (err) {
      // fecha o balão que o resumo abriu; quem encerra a execução diz o resto
      if (limiteDoMes(err)) this.emit({ type: "message", id, role: "commander", text: "O trabalho terminou, mas o resumo ficou por escrever." });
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
        ...origemDoCusto(c, u),
        ...(c.estimated || u.estimated ? { estimated: true } : {}),
      },
    });
    this.setRun({});
  }
}

/** Pasta do projeto: `ARMES_PROJECT`, `project` da config (relativo à raiz do Armes) ou `.armes/projeto`. */
export function defaultProject(cfg: ArmesConfig): string {
  return resolve(ROOT, process.env.ARMES_PROJECT ?? cfg.project ?? ".armes/projeto");
}

/** Instrução fixa acrescentada ao system do agente com ferramentas (estável entre turnos, entra no cache). */
function toolNote(names: ToolName[]): string {
  const write = names.some((n) => n === "write_file" || n === "edit_file" || n === "bash");
  return `Você trabalha na pasta do projeto com as ferramentas ${names.join(", ")}. Caminhos são relativos a essa pasta.${
    write ? " Algumas ações pedem aprovação humana; se uma ferramenta for negada, não insista: explique e siga sem ela." : " Você só pode ler: não tente alterar arquivos."
  } Antes de cada grupo de ferramentas, escreva uma frase curta (até 20 palavras) dizendo o que vai fazer e por quê: quem acompanha lê essa frase no chat. Quando terminar, responda só com texto, sem chamar ferramentas.`;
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
