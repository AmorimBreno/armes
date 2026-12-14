import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import type { AuditLog } from "../agent/permissions.js";
import type { Ajustes } from "../ajustes/index.js";
import { limitesDaBancada } from "../core/config.js";
import { normalizeGraph } from "../core/graph/normalize.js";
import type { Llm } from "../core/llm.js";
import { Session, type SessionOptions } from "../core/session.js";
import { toolsOf } from "../core/tool-events.js";
import { PROJECT_SESSION_PREFIX, type Store } from "../core/store.js";
import {
  FINAL_RUN,
  PERMISSION_MODES,
  type AgentInfo,
  type ArmesConfig,
  type PermissionMode,
  type RunInfo,
  type ToolName,
  type WorkflowDef,
} from "../core/types.js";
import { loadBancadas, promptDoAgente, TIPOS_PROJETO, type AgenteDef, type BancadaDef, type BancadaIssue, type PromptOpts, type TipoProjeto } from "../workbench/bancada.js";
import { createSnapshot, restoreSnapshot, sameTree } from "../workbench/git-snapshot.js";
import { carregarBiblioteca } from "../workbench/biblioteca.js";
import { ConfigBancadas, testeSessionId, type AjusteBancada } from "./bancada-config.js";
import { DIAGRAM_HELP, DIAGRAM_LIMITS, extractDiagrams, visibleWhileStreaming, type DiagramInput, type StoredDiagram } from "./diagrams.js";
import { ARTEFATO_HELP_BLOCO, ARTEFATO_HELP_FERRAMENTA, Artefatos, GLOBAL_ESCOPO, semArtefatoAoVivo } from "./artefatos.js";
import { htmlDemoGlobal, pedeArtefato } from "./artefatos-demo.js";
import {
  decidirFase,
  depoisDoPasso,
  estadoInicial,
  fabricanteDe,
  faseDe,
  ferramentasDaFase,
  LIMITES_PERGUNTA,
  MAX_RETOMADAS,
  OPC_AJUSTE,
  OPC_APROVAR,
  opcoesDoCartao,
  parouPorTurnos,
  passoInicial,
  passosDaBancada,
  pedidoDoPasso,
  planoDe,
  temFases,
  TURNOS_AUTOR,
  TURNOS_VERIFICADOR,
  type DepoisDoPasso,
  type EstadoFases,
  type Passo,
  type PerguntaArgs,
} from "./fases.js";
import { listTree, ProjectFileError, readProjectFile, safeResolve } from "./files.js";
import { capturaDoAmbiente, ferramentaCapturarTela, ferramentaVerImagem, lerImagem, salvarReferencia } from "./imagens.js";
import { AVISO_DO_ARMES, avisoDeFim, BANCADA_HELP, extrairBancadas, MAX_AVISOS_SEGUIDOS, semBancadaAoVivo, type PedidoDeBancada } from "./orquestracao.js";
import { MAX_INSTRUCOES, nomeDoChefe, systemDoChefe, textoDoResumo, type ResumoEstado } from "./chefe.js";
import { GLOBAL_ID, GLOBAL_SESSION_ID, GlobalChat, type CartaoProjeto } from "./global.js";
import { ProjectStore, type Ask, type BenchAgent, type BenchRow, type DiagramRef, type ProjectMessage, type ProjectRow, type ProjectStatus } from "./store.js";

/**
 * Camada de projetos (docs/API.md): projetos com pasta própria, instâncias projeto × bancada, chat do projeto e
 * execução das bancadas. O chat do projeto é a conversa com o CHEFE DO PROJETO (src/projects/chefe.ts): cada projeto
 * tem o seu, persistente, com identidade, instruções e o resumo de estado no contexto. O chat global (fora dos
 * projetos, src/projects/global.ts) só consulta os chefes. Cada projeto tem uma `Session` do núcleo para o chat (`projeto:<id>:chat`) e uma por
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

/**
 * Bancadas que cada tipo de projeto anuncia (mesma lista do front: app-data.js FALLBACK_SET / ProjectArt.META):
 * `[nome no projeto, ícone, definição na biblioteca]`. O id da instância é o slug do nome (o front usa esse id); a
 * definição é a da biblioteca `bancadas/<def>`. Só a Interface do mobile usa uma definição com outro id: a do Front-end
 * (mesmo trabalho de telas, com o prompt valendo para web e celular), para não manter duas bancadas quase iguais.
 */
export const BANCADAS_DO_TIPO: Record<TipoProjeto, [nome: string, icone: string, def: string][]> = {
  web: [["Front-end", "layout", "front-end"], ["Banco de dados", "database", "banco-de-dados"], ["API", "api", "api"]],
  mobile: [["Interface", "layout", "front-end"], ["API", "api", "api"], ["Publicação", "cloud", "publicacao"]],
  hardware: [["Esquemático", "file", "esquematico"], ["Firmware", "code", "firmware"], ["Placa", "server", "placa"]],
};

const KIND_TXT: Record<TipoProjeto, string> = { web: "um aplicativo web", mobile: "um aplicativo de celular", hardware: "um projeto de hardware" };
const COLORS = ["blue", "orange", "green", "violet", "brown"];
/** janela de contexto usada para a porcentagem (200 mil tokens, ~4 caracteres por token) */
const CTX_TOKENS = 200_000;
const MAX_NAME = 80;
const MAX_SUMMARY = 2000;
export const MAX_MESSAGE = 20_000;
/** imagens coladas numa mensagem do chat (o chefe vê todas junto do texto) */
export const ANEXOS_POR_MENSAGEM = 6;

/** Mesmo slug do front (app-data.js). */
export const slugify = (t: string) =>
  String(t)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
/** Dólares com a precisão que o valor pede (teto de 0.001 não vira "US$ 0.00"). */
export const fmtUsd = (n: number) => `US$ ${n >= 0.01 || n === 0 ? n.toFixed(2) : String(Number(n.toFixed(6)))}`;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
/** nome do agente para frases ("o designer pergunta"): ids conhecidos ganham nome por extenso, os outros perdem o hífen */
const nomeDoAgente = (id: string) => ({ "verificador-design": "verificador de design", "infra-front": "responsável pela infra do front" } as Record<string, string>)[id] ?? id.replace(/-/g, " ");
/** saída do agente sem as linhas de ferramenta e de retomada (o texto que ele escreveu) */
const limparSaida = (s: string) =>
  s
    .split(/\r?\n/)
    .filter((l) => !/^\[(ferramenta|retomado|sem rede|rede de volta|conferência)/.test(l.trim()))
    .join("\n")
    .trim();
const LIMITE_TEXTO_LIVRE = LIMITES_PERGUNTA.texto;
const listPt = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} e ${a[a.length - 1]}` : (a[0] ?? ""));

/** prefixo da pasta de um projeto excluído enquanto ela é apagada */
const EXCLUINDO = ".excluindo-";

/**
 * Apaga uma pasta inteira. Tira o "somente leitura" dos arquivos antes: o git grava os objetos dos snapshots
 * (.armes/snapshots.git) como somente leitura, e o rmSync do Node do Electron (24.22) falha com EPERM neles no Windows.
 * Devolve se a pasta saiu.
 */
export function apagarPasta(dir: string): boolean {
  const liberar = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory() && !e.isSymbolicLink()) liberar(p);
      else
        try {
          chmodSync(p, 0o666);
        } catch {
          /* segue: o rmSync diz se não deu */
        }
    }
  };
  try {
    liberar(dir);
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    /* fica para a próxima tentativa */
  }
  return !existsSync(dir);
}

export const chatSessionId = (pid: string) => `${PROJECT_SESSION_PREFIX}${pid}:chat`;
export const benchSessionId = (pid: string, bid: string) => `${PROJECT_SESSION_PREFIX}${pid}:bancada:${bid}`;

export interface ProjectManagerOptions {
  cfg: ArmesConfig;
  /** Store do núcleo: sessões, execuções e gastos */
  store: Store;
  projects: ProjectStore;
  /** um `Llm` por sessão (no modo demo o provedor falso guarda uma resposta por vez); recebe a config efetiva da sessão */
  makeLlm: (cfg?: ArmesConfig) => Llm;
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
  /** configurações do usuário (modelos, ferramentas, skills, técnicas e medições; src/ajustes). Ausente = padrão. */
  ajustes?: Ajustes;
  /** biblioteca de bancadas do usuário (`<dados>/bancadas`): criadas/editadas pelo editor; sobrepõem as embutidas de mesmo id */
  userBancadasDir?: string;
  /** arquivo das propostas dos agentes (`<dados>/propostas.json`); ausente = sem ferramentas propor_* */
  propostasFile?: string;
  /** pasta dos artefatos do chat global (`<dados>/artefatos-globais`); padrão: ao lado da pasta dos projetos */
  artefatosGlobaisDir?: string;
}

interface Handle {
  session: Session;
  off: () => void;
  /** a chave ou a configuração mudou: recriar quando ficar livre */
  stale?: boolean;
  /** skills efetivas do agente quando a sessão foi criada (para as medições) */
  skills?: string[];
  /** técnicas ligadas à bancada que valeram na sessão (para as medições) */
  usadas?: string[];
  /** agente da definição que esta sessão roda (descoberta em fases: cada fase tem o seu) */
  agente?: string;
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
  /** bancada em foco no chat (POST messages com `bench`): destino padrão dos diagramas do chat */
  focus?: string;
  /** texto acumulado e já enviado de cada resposta ao vivo (deltas sem os blocos ```diagrama) */
  streams: Map<string, { acc: string; sent: number }>;
  /** agentes de bancada cuja saída já foi lida em busca de diagramas */
  diagramsRead: Set<string>;
  /** restauração de snapshot em andamento (bloqueia outra e o início de bancadas) */
  restoring?: boolean;
  /** agentes de cada execução em andamento (`<bancada|chat>:<runId>`): modelo, custo e turnos, para a medição */
  medidas: Map<string, Map<string, { model: string; cost: number; turns: number }>>;
  /** bancadas "iniciando" (esperando o snapshot de antes): o Parar marca `cancelled` e o início é desfeito */
  starting: Map<string, { cancelled: boolean }>;
  /** snapshot "antes" da execução atual de cada bancada (para saber se ela mudou a pasta) */
  antes: Map<string, string>;
  /** gravações (write_file/edit_file ok) da execução atual de cada bancada */
  writes: Map<string, number>;
  /** texto final do agente da execução atual de cada bancada (parecer do verificador na descoberta em fases) */
  saidas: Map<string, string>;
  /** descoberta em fases: bancadas cujo fim de execução (onBenchEnd) ainda está rodando, e as que já têm o próximo passo na fila */
  terminando: Set<string>;
  proximo: Set<string>;
  /** avisos automáticos de fim de bancada mandados ao chefe desde a última fala ou resposta do usuário */
  avisos: number;
}

export type ProjectEvent = Record<string, unknown> & { type: string; seq?: number; project: string };

export class ProjectManager {
  private lives = new Map<string, Live>();
  private listeners = new Map<string, Set<(e: ProjectEvent) => void>>();
  private lib: { bancadas: BancadaDef[]; issues: BancadaIssue[] };
  private now: () => number;
  private makeLlm: (cfg?: ArmesConfig) => Llm;
  /** aba Configurar, editor de bancadas, comandos, propostas e teste (src/projects/bancada-config.ts) */
  readonly config: ConfigBancadas;
  /** chat global (fora dos projetos): consulta os chefes, só leitura; repasse só com confirmação */
  readonly global: GlobalChat;
  /** artefatos HTML apresentados pelos agentes (src/projects/artefatos.ts) */
  readonly artefatos: Artefatos;

  constructor(private o: ProjectManagerOptions) {
    this.now = o.now ?? Date.now;
    this.makeLlm = o.makeLlm;
    mkdirSync(o.projectsDir, { recursive: true });
    this.lib = carregarBiblioteca(o.bancadasDir, o.userBancadasDir);
    this.config = new ConfigBancadas(
      {
        cfg: o.cfg,
        store: o.store,
        projects: o.projects,
        ...(o.ajustes ? { ajustes: o.ajustes } : {}),
        ...(o.audit ? { audit: o.audit } : {}),
        ...(o.toolDriver ? { toolDriver: o.toolDriver } : {}),
        makeLlm: (c) => this.makeLlm(c),
        now: () => this.now(),
        embutidas: o.bancadasDir,
        ...(o.userBancadasDir ? { usuario: o.userBancadasDir } : {}),
        biblioteca: () => this.lib.bancadas,
        recarregar: () => this.reloadLibrary(),
        erro: (m, st) => new ProjectError(m, st),
        projeto: (pid, ativo) => (ativo ? this.active(pid) : this.row(pid)),
        bancada: (pid, bid) => this.bench(pid, bid),
        defDe: (b) => this.defOf(b),
        pasta: (r) => this.dirOf(r),
        // o chat global usa o mesmo cartão de proposta, gravado na conversa dele
        salvarMensagem: (pid, m) => (pid === GLOBAL_ID ? this.global.salvar(m) : this.saveMessage(pid, m)),
        salvarBancada: (pid, b) => this.saveBench(pid, b),
        workflow: (d, a) => benchWorkflow(d, a),
        tarefa: (r, d, b, x) => benchTask(r, d, b, x),
        salvarProjeto: (r) => this.o.projects.updateProject(r),
        checarTeto: (r) => this.checkCap(r),
      },
      { ...(o.propostasFile ? { propostasFile: o.propostasFile } : {}) },
    );
    this.artefatos = new Artefatos({
      db: o.projects.conexao,
      now: () => this.now(),
      pastaDoProjeto: (pid, ativo) => this.dirOf(ativo ? this.active(pid) : this.row(pid)),
      pastaGlobal: resolve(o.artefatosGlobaisDir ?? join(o.projectsDir, "..", "artefatos-globais")),
      emitir: (escopo, payload) => (escopo === GLOBAL_ESCOPO ? this.global.avisar(payload) : this.emit(escopo, payload)),
    });
    this.global = new GlobalChat({
      store: o.store,
      projects: o.projects,
      now: () => this.now(),
      llm: () => {
        const cfg = this.o.ajustes?.cfgPara(this.o.cfg) ?? this.o.cfg;
        return this.makeLlm(cfg);
      },
      cartao: () => this.cartao(),
      resumo: (pid) => this.resumo(pid),
      contextoDoChefe: (pid) => {
        const r = this.row(pid);
        return { nome: nomeDoChefe(r.name), system: systemDoChefe(r), contexto: this.contextText(pid) };
      },
      usage: () => this.usage(),
      repassar: (pid, texto) => this.send(pid, texto),
      ...(this.config.propostas
        ? { propostas: () => this.config.toolsProposta(GLOBAL_ID, undefined, { global: true }), decidirProposta: (prid: string, answer: string, explicita: boolean) => this.config.decidirCartao(GLOBAL_ID, prid, answer, { explicita }) }
        : {}),
      erro: (m, st) => new ProjectError(m, st),
      artefatos: {
        ajuda: ARTEFATO_HELP_BLOCO,
        anexar: (m) => this.artefatos.anexarDoTexto(GLOBAL_ESCOPO, m, { origem: "global" }),
        // modo demo: "painel/tabela/gráfico/dashboard/artefato" no chat global vira um painel dos projetos
        demo: (text) => {
          if (!pedeArtefato(text)) return undefined;
          const t = `Montei um painel com o estado e o custo dos projetos.\n\n\`\`\`artefato Painel dos projetos\n${htmlDemoGlobal(this.cartao())}\`\`\``;
          const msg: ProjectMessage = { id: randomUUID(), from: "ai", t, ts: this.now() };
          return this.artefatos.anexarDoTexto(GLOBAL_ESCOPO, msg, { origem: "global" });
        },
      },
    });
    o.ajustes?.usarBiblioteca(() => this.lib.bancadas);
    o.ajustes?.onChange(() => this.refreshSessions());
    this.syncDefinitions();
    this.reconcile();
    this.limparExcluidos();
  }

  // ---------------------------------------------------------------- biblioteca

  reloadLibrary() {
    this.lib = carregarBiblioteca(this.o.bancadasDir, this.o.userBancadasDir);
    this.syncDefinitions();
    this.refreshSessions();
  }

  private def(id: string): BancadaDef | undefined {
    return this.lib.bancadas.find((b) => b.id === id);
  }

  /** Definição de uma instância (a própria id ou a mapeada em `BANCADAS_DO_TIPO`, ex.: interface → front-end). */
  private defOf(b: BenchRow): BancadaDef | undefined {
    const d = this.def(b.def ?? b.id);
    return this.config ? this.config.versaoFixa(b, d) : d;
  }

  /**
   * Instâncias criadas antes de a definição existir (ou com a definição removida) acompanham a biblioteca:
   * `definida`, etapas e o mapeamento da definição. Bancada em andamento não muda.
   */
  private syncDefinitions() {
    for (const r of this.o.projects.listProjects()) {
      const kinds = new Map(BANCADAS_DO_TIPO[r.kind].map(([n, , d]) => [slugify(n), d]));
      this.o.projects.benches(r.id).forEach((b, pos) => {
        const want = kinds.get(b.id);
        let changed = false;
        if (want && want !== b.id && b.def !== want) {
          b.def = want;
          changed = true;
        }
        const def = this.defOf(b);
        if (!!def !== b.definida) {
          b.definida = !!def;
          if (b.state === "idle") b.steps = (def?.etapas ?? []).map((t) => ({ t, done: false }));
          changed = true;
        } else if (def && (b.state === "idle" || b.state === "done") && b.steps.map((s) => s.t).join("\n") !== def.etapas.join("\n")) {
          // etapas editadas (aba Configurar, "aplicar a todos") valem na bancada parada; concluída continua concluída
          b.steps = def.etapas.map((t) => ({ t, done: b.state === "done" }));
          changed = true;
        }
        // versão mostrada acompanha a definição que vale (bancada parada, sem versão presa)
        if (def && b.versaoFixa === undefined && (b.state === "idle" || b.state === "done") && b.versao !== undefined && b.versao !== def.versao) {
          b.versao = def.versao;
          changed = true;
        }
        if (changed) this.o.projects.saveBench(r.id, pos, b);
      });
    }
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
        origem: b.origem ?? "embutida",
        ...(b.sobrepoe ? { sobrepoe: true } : {}),
        ...(b.tecnicas ? { tecnicas: b.tecnicas } : {}),
        projetos: this.config.afetados(b.id).length,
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
  setLlmFactory(make: (cfg?: ArmesConfig) => Llm) {
    this.makeLlm = make;
    this.refreshSessions();
  }

  /** Sessões livres são descartadas (a próxima chamada cria outra com a chave e a configuração de agora); as ocupadas, quando terminarem. */
  refreshSessions() {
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
    if (!l) this.lives.set(pid, (l = { benches: new Map(), waiting: new Set(), runs: new Map(), streams: new Map(), diagramsRead: new Set(), medidas: new Map(), starting: new Map(), antes: new Map(), writes: new Map(), saidas: new Map(), terminando: new Set(), proximo: new Set(), avisos: 0 }));
    return l;
  }

  create(input: { name?: unknown; kind?: unknown; summary?: unknown; permissionMode?: unknown; benches?: unknown }) {
    const name = typeof input.name === "string" ? input.name.replace(/\s+/g, " ").trim() : "";
    if (!name) throw new ProjectError("informe o nome do projeto (name)");
    if (name.length > MAX_NAME) throw new ProjectError(`nome longo demais (máximo ${MAX_NAME} caracteres)`);
    if (!TIPOS_PROJETO.includes(input.kind as TipoProjeto)) throw new ProjectError(`tipo inválido (kind): use ${TIPOS_PROJETO.join(", ")}`);
    const kind = input.kind as TipoProjeto;
    if (input.summary !== undefined && typeof input.summary !== "string") throw new ProjectError("summary precisa ser texto");
    const summary = ((input.summary as string | undefined) ?? "").trim();
    if (summary.length > MAX_SUMMARY) throw new ProjectError(`resumo longo demais (máximo ${MAX_SUMMARY} caracteres)`);
    const permissionMode = this.checkMode(input.permissionMode) ?? this.o.defaultPermissionMode ?? "acceptEdits";
    // bancadas escolhidas na criação: ids de definições da biblioteca que servem ao tipo (omitido = as do tipo; [] = nenhuma por enquanto)
    let escolhidas: string[] | undefined;
    if (input.benches !== undefined) {
      if (!Array.isArray(input.benches) || !input.benches.every((x) => typeof x === "string")) throw new ProjectError("benches precisa ser uma lista de ids da biblioteca");
      escolhidas = [...new Set((input.benches as string[]).map((x) => x.trim()).filter(Boolean))];
      if (escolhidas.length > 20) throw new ProjectError("bancadas demais (máximo 20)");
      for (const bid of escolhidas) {
        const d = this.def(bid);
        if (!d) throw new ProjectError(`a bancada ${bid} não está na biblioteca`, 404);
        if (!d.tipos.includes(kind)) throw new ProjectError(`a bancada ${d.nome} não serve a projetos do tipo ${kind}`, 422);
      }
    }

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

    const doTipo: [string, string, string][] = escolhidas
      ? escolhidas.map((bid) => { const d = this.def(bid)!; return [d.nome, d.icone, d.id] as [string, string, string]; })
      : BANCADAS_DO_TIPO[kind];
    const benches = doTipo.map(([bname, icon, defId]): BenchRow => {
      const id = slugify(bname);
      const def = this.def(defId);
      // definição com outro id (Interface → front-end): o nome do projeto continua o do tipo
      const own = defId === id;
      return {
        id,
        ...(own ? {} : { def: defId }),
        name: own ? (def?.nome ?? bname) : bname,
        short: own ? (def?.nomeCurto ?? bname) : bname,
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
    // bancada com descoberta em fases (Front-end): começar por ela é a recomendação; o chefe a inicia pelo chat
    const descoberta = benches.find((b) => { const d = this.defOf(b); return !!d && temFases(d); });
    const opts = [...(descoberta ? [`Começar pela descoberta do ${descoberta.name}`] : []), "Desenhar a arquitetura", "Mapear o fluxo de uso", "Montar o plano de execução"];
    const runs = [...(descoberta ? [`Inicie a bancada ${descoberta.name} (id ${descoberta.id}) para começar a descoberta em fases do projeto`] : []), "Desenhe a arquitetura do projeto", "Mapeie o fluxo de uso do projeto", "Monte o plano de execução do projeto"];
    this.saveMessage(row.id, {
      id: randomUUID(),
      from: "ai",
      t: `Criei o projeto ${name}, ${KIND_TXT[kind]}, ${benches.length ? `com as bancadas ${listPt(benches.map((b) => b.name))}` : "sem bancadas por enquanto (você adiciona quando quiser)"}.${sum} Antes de montar o plano, me diga por onde começamos.`,
      ts: t,
      ask: {
        q: "Por onde você quer começar?",
        opts,
        picked: null,
        kind: "menu",
        bench: benches[0]?.id,
        runs,
        ...(descoberta ? { recomendada: opts[0] } : {}),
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
      chefe: { nome: nomeDoChefe(r.name), ...(r.chefe?.instrucoes ? { instrucoes: r.chefe.instrucoes } : {}) },
      ctx: ctx.ctx,
      ctxParts: ctx.parts,
      cost: this.cost(r, benches),
      // o modelo de cada nível (a caixa de texto do chat mostra o do nível escolhido)
      modelos: this.modelosDoChat(),
      benches: benches.map(benchView),
      steps: this.steps(r, benches, status),
      decisions: r.decisions.map(({ q, a }) => ({ q, a })),
      tree,
      ...(truncated ? { treeTruncated: true } : {}),
      messages: this.o.projects.messages(r.id),
      artefatos: this.artefatos.lista(r.id),
    };
  }

  update(id: string, patch: { name?: unknown; summary?: unknown; permissionMode?: unknown; archived?: unknown; chefe?: unknown }) {
    const r = this.row(id);
    const known = ["name", "summary", "permissionMode", "archived", "chefe"];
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
      if (name !== r.name) this.renewChat(id); // o chefe muda de nome junto com o projeto
      r.name = name; // a pasta (slug) não muda: os caminhos dos arquivos continuam valendo
    }
    if (patch.chefe !== undefined) {
      const c = patch.chefe as { instrucoes?: unknown } | null;
      if (!c || typeof c !== "object" || Array.isArray(c) || Object.keys(c).some((k) => k !== "instrucoes")) throw new ProjectError("chefe aceita só { instrucoes: texto }");
      if (c.instrucoes !== undefined && typeof c.instrucoes !== "string") throw new ProjectError("chefe.instrucoes precisa ser texto");
      const ins = ((c.instrucoes as string | undefined) ?? "").trim();
      if (ins.length > MAX_INSTRUCOES) throw new ProjectError(`instruções do chefe longas demais (máximo ${MAX_INSTRUCOES} caracteres)`);
      r.chefe = ins ? { instrucoes: ins } : undefined;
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

  /**
   * Excluir de vez: para o que estiver rodando, apaga a pasta do projeto (com os snapshots em .armes/) e tudo o que é
   * dele no banco (bancadas, mensagens, eventos, quadro, artefatos, sessões e execuções). Não tem volta, então exige
   * `confirmar` = o nome exato do projeto. A pasta só é apagada se estiver dentro da pasta dos projetos; se não der para
   * apagá-la (arquivo aberto em outro programa), nada sai do banco e o erro diz o motivo.
   */
  async excluir(id: string, confirmar: unknown) {
    const r = this.row(id);
    if (typeof confirmar !== "string" || confirmar.trim() !== r.name) throw new ProjectError(`para excluir, confirme com o nome exato do projeto (“${r.name}”)`);
    const live = this.lives.get(id);
    if (live?.restoring) throw new ProjectError("restaurando um snapshot do projeto: tente de novo em instantes", 409);
    const base = resolve(this.o.projectsDir);
    const dir = resolve(this.dirOf(r));
    if (!dir.startsWith(base + sep) || dir === base) throw new ProjectError("a pasta do projeto está fora da pasta dos projetos: não apago", 409);
    this.stop(id);
    const handles = () => (live ? [live.chat, ...live.benches.values()] : []).filter((h): h is NonNullable<typeof h> => !!h);
    for (let i = 0; i < 100 && handles().some((h) => h.session.isBusy); i++) await new Promise((ok) => setTimeout(ok, 50));
    for (const h of handles()) h.off();
    this.lives.delete(id);
    // primeiro tira a pasta do lugar (renomear é tudo ou nada): se algo a segura, o projeto fica inteiro e o erro diz o motivo
    let lixo: string | undefined;
    if (existsSync(dir)) {
      lixo = join(base, `${EXCLUINDO}${r.slug}-${Date.now().toString(36)}`);
      try {
        renameSync(dir, lixo);
      } catch (e) {
        const ocupado = e && typeof e === "object" && "code" in e && ["EPERM", "EBUSY", "EACCES"].includes(String((e as { code: unknown }).code));
        throw new ProjectError(`não consegui apagar a pasta do projeto${ocupado ? ": ela está aberta em outro programa (Explorer, editor, terminal ou um servidor que o projeto subiu)" : ` (${e instanceof Error ? e.message : String(e)})`}. Feche o que estiver usando a pasta e tente de novo; nada foi apagado.`, 409);
      }
    }
    try {
      this.artefatos.removerProjeto(id);
      this.o.store.apagarSessoes(`${PROJECT_SESSION_PREFIX}${id}:`);
      this.o.projects.deleteProject(id);
    } catch (e) {
      // o banco recusou: a pasta volta para o lugar e o projeto continua como estava
      if (lixo)
        try {
          renameSync(lixo, dir);
        } catch {
          /* fica em .excluindo-*: a próxima abertura apaga */
        }
      throw e;
    }
    this.emit(id, { type: "deleted", projectId: id }, false);
    // a pasta renomeada sai agora; se não sair, a próxima abertura do app tenta de novo (limparExcluidos)
    if (lixo) apagarPasta(lixo);
    return { ok: true, excluido: id, nome: r.name };
  }

  /** Pastas de projetos excluídos que não saíram na hora (`.excluindo-*` na pasta dos projetos): tenta de novo. */
  private limparExcluidos() {
    try {
      for (const e of readdirSync(this.o.projectsDir, { withFileTypes: true })) if (e.isDirectory() && e.name.startsWith(EXCLUINDO)) apagarPasta(join(this.o.projectsDir, e.name));
    } catch {
      /* pasta dos projetos ainda não existe */
    }
  }

  tree(id: string) {
    const r = this.row(id);
    return listTree(this.dirOf(r));
  }

  file(id: string, path: unknown) {
    const r = this.row(id);
    return readProjectFile(this.dirOf(r), typeof path === "string" ? path : "");
  }

  // ---------------------------------------------------------------- quadro (whiteboard)

  /** Quadro do projeto: `{ board: null }` enquanto ninguém gravou (o front começa vazio). Arquivado também lê. */
  board(id: string): { board: unknown; updatedAt: number | null; rev: number } {
    const r = this.row(id);
    const b = this.o.projects.getBoard(r.id);
    return b ? { board: b.board, updatedAt: b.updatedAt, rev: b.rev } : { board: null, updatedAt: null, rev: 0 };
  }

  /**
   * Grava o quadro inteiro (o JSON que o BoardApp serializa). Confere só a forma de cima (v 1, listas, vista) e o
   * tamanho; o conteúdo dos itens é do front. `board: null` apaga. Projeto arquivado recusa (409).
   */
  saveBoard(id: string, body: { board?: unknown }) {
    const r = this.active(id);
    if (!body || !("board" in body)) throw new ProjectError("envie { board: {...} } (ou board: null para limpar)");
    if (body.board === null) {
      this.o.projects.deleteBoard(r.id);
      return { ok: true, board: null, updatedAt: null, rev: 0 };
    }
    const why = boardShapeError(body.board);
    if (why) throw new ProjectError(`quadro inválido: ${why}`);
    const json = JSON.stringify(body.board);
    if (json.length > BOARD_MAX_CHARS) throw new ProjectError(`quadro grande demais (máximo ${Math.round(BOARD_MAX_CHARS / 1024 / 1024)} MB)`, 413);
    const saved = this.o.projects.saveBoard(r.id, json, this.now());
    return { ok: true, ...saved };
  }

  /**
   * Imagem da pasta do projeto (para o quadro mostrar referências gravadas no disco, como as do importador do Armes).
   * Só extensões de imagem rasterizada (SVG fica de fora: pode carregar script), mesmo `safeResolve` da leitura de arquivos.
   */
  asset(id: string, path: unknown): { abs: string; mime: string; size: number } {
    const r = this.row(id);
    const rel = typeof path === "string" ? path : "";
    const ext = (rel.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
    const mime = ASSET_MIME[ext];
    if (!mime) throw new ProjectFileError("só imagens (png, jpg, gif, webp, avif, bmp) são servidas por esta rota", 415);
    const { abs } = safeResolve(this.dirOf(r), rel);
    const st = statSync(abs);
    if (!st.isFile()) throw new ProjectFileError("não é um arquivo comum", 403);
    if (st.size > ASSET_MAX_BYTES) throw new ProjectFileError("imagem grande demais (máximo 20 MB)", 413);
    return { abs, mime, size: st.size };
  }

  // ---------------------------------------------------------------- estado derivado

  private status(r: ProjectRow, benches: BenchRow[]): ProjectStatus {
    // arquivado: o Parar já foi chamado; nunca aparece "rodando" nem "aguardando você"
    if (r.archived) return "archived";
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
    for (const b of benches) {
      const v = usd(testeSessionId(r.id, b.id));
      if (v) parts.push([`Teste: ${b.name}`, r6(v)]);
    }
    parts.push(["Chat", r6(usd(chatSessionId(r.id)) ?? 0)]); // a conversa com o chefe do projeto (nome mantido: o front e os testes leem "Chat")
    return { total: r6(parts.reduce((s, p) => s + p[1], 0)), parts };
  }

  /**
   * Contexto (0-100) em quatro partes, estimado por caracteres (~4 por token, janela de 200 mil tokens):
   * sistema (prompts fixos do chefe do projeto e dos agentes das bancadas), conversa (mensagens recentes), arquivos (lidos
   * por read_file na execução atual) e ferramentas (saídas das outras ferramentas na execução atual).
   */
  private ctx(r: ProjectRow, benches: BenchRow[]) {
    const pct = (chars: number) => (chars / 4 / CTX_TOKENS) * 100;
    let sistema = 1200; // instruções do chefe do projeto e das ferramentas
    for (const b of benches) {
      const d = b.definida ? this.defOf(b) : undefined;
      const a = d?.agentes.find((x) => x.principal);
      if (a) sistema += a.prompt.length;
    }
    // a conversa conta o texto das mensagens e o JSON dos diagramas apresentados por elas (o modelo os escreveu e os relê no histórico)
    const recent = this.o.projects.messages(r.id, 40);
    const shown = new Set(recent.flatMap((m) => (m.diagrams ?? (m.diagram ? [m.diagram] : [])).map((d) => d.id)));
    const diagramChars = benches.flatMap((b) => b.diagrams).filter((d) => shown.has(d.id)).reduce((s, d) => s + JSON.stringify(d.data ?? {}).length, 0);
    // o HTML de artefato escrito na própria resposta (bloco ```artefato do chefe) também está no histórico
    const conversa = recent.reduce((s, m) => s + m.t.length, 0) + diagramChars + Artefatos.charsEmbutidos(recent);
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
    // nome da fase atual vai junto (o front não conhece a definição)
    if (b.fase) {
      const def = this.defOf(b);
      const nome = def ? (faseDe(def, b.fase.atual)?.nome ?? "") : b.fase.atualNome;
      if (nome !== undefined) b.fase.atualNome = nome;
    }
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

  private modelosDoChat(): Record<"light" | "medium" | "heavy", string> {
    const cfg = this.o.ajustes?.cfgPara(this.o.cfg) ?? this.o.cfg;
    return { light: cfg.tiers.light.model, medium: cfg.tiers.medium.model, heavy: cfg.tiers.heavy.model };
  }

  private chat(pid: string): Session {
    const live = this.live(pid);
    if (live.chat && !(live.chat.stale && !live.chat.session.isBusy)) return live.chat.session;
    live.chat?.off();
    const r = this.row(pid);
    const cfg = this.o.ajustes?.cfgPara(this.o.cfg) ?? this.o.cfg;
    const propor = this.config.propostas ? { extraTools: () => this.config.toolsProposta(pid) } : {};
    const persona = { nome: nomeDoChefe(r.name), system: () => systemDoChefe(this.o.projects.getProject(pid) ?? r) };
    const s = new Session(cfg, this.chatFlow(), this.makeLlm(cfg), this.o.store, this.sessionOpts(r, chatSessionId(pid), { context: () => this.contextText(pid), persona, ...propor }));
    live.chat = { session: s, off: s.subscribe((e) => this.onEvent(pid, undefined, e)) };
    s.recover();
    return s;
  }

  /** O chefe mudou de identidade (nome do projeto): a sessão do chat é refeita quando ficar livre. */
  private renewChat(pid: string) {
    const live = this.lives.get(pid);
    if (!live?.chat) return;
    live.chat.stale = true;
    this.dropStale(pid);
  }

  /** Sessão da instância `bid` (o id da instância, não o da definição: a Interface do mobile usa a definição front-end). */
  private benchSession(pid: string, bid: string, def: BancadaDef, agenteId?: string): Session {
    const live = this.live(pid);
    const h = live.benches.get(bid);
    const a = (agenteId && def.agentes.find((x) => x.id === agenteId)) || def.agentes.find((x) => x.principal)!;
    // descoberta em fases: cada passo pode ser de outro agente; a sessão (livre entre passos) é refeita para ele
    const outroAgente = !!h && (h.agente ?? def.agentes.find((x) => x.principal)!.id) !== a.id && !h.session.isBusy;
    if (h && !(h.stale && !h.session.isBusy) && !outroAgente) return h.session;
    h?.off();
    const r = this.row(pid);
    // a bancada tem teto próprio de chamadas e de tempo (o do chat, stop.maxIterations, é pequeno para turnos de ferramenta)
    const base = this.cfgDoAgente(pid, bid, a);
    const cfg = { ...base, stop: limitesDaBancada(base.stop) };
    const ajuste = this.config.ajusteDe(def, a, pid);
    const dir = this.dirOf(r);
    const fases = temFases(def) && a.papel !== "verificador" ? ferramentasDaFase(this.cbDaFase(pid, bid), { tarefas: def.fases!.some((f) => f.agente === a.id && f.tipo === "descoberta") }) : [];
    const imagens = temFases(def) ? this.ferramentasDeImagem(pid, bid) : [];
    const s = new Session(cfg, benchWorkflow(def, ajuste, a.id), this.makeLlm(cfg), this.o.store, this.sessionOpts(r, benchSessionId(pid, bid), { extraTools: () => [...this.config.ferramentasDaBancada(pid, bid, def, dir), this.ferramentaArtefato(pid, bid), ...fases, ...imagens] }));
    live.benches.set(bid, { session: s, off: s.subscribe((e) => this.onEvent(pid, bid, e)), agente: a.id, ...(ajuste?.skills ? { skills: ajuste.skills } : {}), ...(ajuste?.usadas ? { usadas: ajuste.usadas } : {}) });
    s.recover();
    return s;
  }

  /** Configuração de modelos de um agente da bancada: modelo escolhido nesta instância (descoberta) > modelo fixo > papel/nível. */
  private cfgDoAgente(pid: string, bid: string, a: AgenteDef) {
    const aj = this.o.ajustes;
    const escolhido = this.o.projects.benches(pid).find((x) => x.id === bid)?.fase?.modelos?.[a.id];
    const modelo = escolhido ?? a.modelo;
    return aj?.cfgPara(this.o.cfg, { papel: a.papel, tier: a.tier, ...(modelo ? { modelo } : {}) }) ?? this.o.cfg;
  }

  /** Modelo que o agente vai usar (o mesmo que a sessão dele resolve). */
  private modeloDoAgente(pid: string, bid: string, a: AgenteDef): string {
    const escolhido = this.o.projects.benches(pid).find((x) => x.id === bid)?.fase?.modelos?.[a.id];
    if (escolhido) return escolhido;
    try {
      return this.makeLlm(this.cfgDoAgente(pid, bid, a)).modelFor(a.tier);
    } catch {
      return a.modelo ?? "";
    }
  }

  /** Workflow do chat com as ferramentas desligadas na configuração tiradas de cada nó (pelo papel do agente). */
  private chatFlow(): WorkflowDef {
    const aj = this.o.ajustes;
    const wf = this.o.chatWorkflow;
    if (!aj) return wf;
    let changed = false;
    const nodes = wf.nodes.map((n) => {
      const node = n as typeof n & { tools?: unknown; agent?: string; writePaths?: string[] };
      if (!node.tools) return n;
      const base = toolsOf(node.tools);
      const t = aj.ferramentas(aj.papelDoAgente(node.agent), base);
      if (t.length === base.length) return n;
      changed = true;
      const { tools: _t, writePaths, ...rest } = node;
      return { ...rest, ...(t.length ? { tools: t } : {}), ...(writePaths && t.some((x) => x === "write_file" || x === "edit_file") ? { writePaths } : {}) } as typeof n;
    });
    return changed ? { ...wf, nodes } : wf;
  }

  /**
   * Contexto do chefe do projeto (vai junto do pedido ao roteador dele): projeto, bancadas (com os ids para o campo
   * `bench` dos diagramas), bancada em foco, o resumo de estado (etapas, pendências, decisões, execuções, custo) e o
   * resumo do projeto, mais a instrução dos diagramas. A ordem importa: o corte de tamanho pega o fim, nunca a linha das bancadas.
   */
  private contextText(pid: string): string {
    const r = this.o.projects.getProject(pid);
    if (!r) return "";
    const benches = this.o.projects.benches(pid);
    const focus = this.lives.get(pid)?.focus;
    const dec = [...r.decisions, ...benches.flatMap((b) => b.decisions)].slice(-8).map((d) => `- ${d.q}: ${d.a}`);
    const head = [
      `Projeto: ${r.name} (${KIND_TXT[r.kind]}).`,
      `Bancadas: ${benches.map((b) => `${b.name} (${this.estadoParaOChefe(b)})`).join(", ")}.`,
      `Ids das bancadas: ${benches.map((b) => `${b.name} = ${b.id}`).join(", ")}.${focus ? ` Em foco: ${focus}.` : ""}`,
    ].join("\n");
    const estado = this.resumo(pid).texto.split("\n").slice(1).filter((l) => !l.startsWith("Bancadas:") && !l.startsWith("Decisões recentes:")).join("\n");
    const rest = `\n${this.aprovacaoParaOChefe(pid)}${estado}${dec.length ? `\nDecisões:\n${dec.join("\n")}` : ""}${r.summary ? `\nResumo: ${r.summary}` : ""}`;
    return `${clip(head + rest, 2400)}\n\n${BANCADA_HELP}\n\n${DIAGRAM_HELP}\nPedido para ver, desenhar ou mostrar a arquitetura, o fluxo ou o plano como diagrama NÃO é TAREFA: responda com o bloco diagrama.\n\n${ARTEFATO_HELP_BLOCO}\nPedido para ver um painel, uma tabela ou um gráfico NÃO é TAREFA: responda com o bloco artefato.`;
  }

  /**
   * Aprovação de fase aberta, como o chefe lê no contexto: a fase, o artefato dela (com quem fez e em que modelo) e os
   * modelos dos agentes da bancada. Com isso ele responde perguntas sobre a entrega e repassa ajustes com o bloco bancada.
   */
  private aprovacaoParaOChefe(pid: string): string {
    const q = this.perguntaAberta(pid);
    if (q) {
      const nome = this.o.projects.benches(pid).find((x) => x.id === q.ask!.bench)?.name ?? q.ask!.bench;
      return `Pergunta aberta: a bancada ${nome} (${q.ask!.bench}) espera a resposta do usuário a “${q.ask!.q}”. Opções: ${q.ask!.opts.join("; ")}${q.ask!.recomendada ? ` (recomendada: ${q.ask!.recomendada})` : ""}${q.ask!.livre ? "; aceita resposta livre" : ""}.\n`;
    }
    const card = this.cartaoDeFaseAberto(pid);
    if (!card) return "";
    const bid = card.ask!.bench!;
    const b = this.o.projects.benches(pid).find((x) => x.id === bid);
    const def = b && this.defOf(b);
    if (!b || !def) return "";
    const f = faseDe(def, card.ask!.fase ?? "");
    const modelos = def.agentes.map((a) => `${nomeDoAgente(a.id)} (${a.id}) → ${this.modeloDoAgente(pid, bid, a) || "modelo padrão"}`).join("; ");
    const art = this.artefatoDaFase(pid, bid, card.ask!.fase ?? "");
    const autor = f ? def.agentes.find((a) => a.id === f.agente) : undefined;
    const artTxt = art
      ? ` Artefato da fase: “${art.titulo}” (versão ${art.versao}, artefatos/${art.id}/index.html)${autor ? `, feito pelo ${nomeDoAgente(autor.id)} em ${this.modeloDoAgente(pid, bid, autor) || "modelo padrão"}` : ""}.`
      : "";
    return `Aprovação aberta: a bancada ${b.name} (${bid}) espera o usuário aprovar a fase “${f?.nome ?? card.ask!.fase}”.${artTxt} Modelos dos agentes da bancada: ${modelos}.${card.ask!.resumo ? ` Entrega: ${clip(card.ask!.resumo, 600)}` : ""}\n`;
  }

  /** Estado de uma bancada como o chefe lê no contexto (com a descoberta em fases, quando a bancada tem). */
  private estadoParaOChefe(b: BenchRow): string {
    const def = this.defOf(b);
    const est = { idle: "parada", running: "rodando", waiting: "esperando o usuário", done: "concluída" }[b.state] ?? b.state;
    if (!b.definida || !def) return `${est}, sem definição: não dá para iniciar`;
    if (!temFases(def)) return est;
    const f = b.fase;
    if (!f || (!f.aprovadas?.length && !f.passo && b.state === "idle" && !b.lastRun)) return `${est}, descoberta em fases ainda não começou`;
    const atual = f.atual ? faseDe(def, f.atual)?.nome : undefined;
    return `${est}, descoberta em fases${atual ? `: fase ${atual}` : ""}`;
  }

  /** Tira os blocos ```bancada da resposta do chefe: devolve os pedidos de bancadas que existem e anota os recusados. */
  private lerPedidosDeBancada(pid: string, msg: ProjectMessage): PedidoDeBancada[] {
    const ex = extrairBancadas(msg.t);
    if (!ex.pedidos.length && !ex.erros.length) return [];
    const benches = this.o.projects.benches(pid);
    const erros = [...ex.erros];
    const ok: PedidoDeBancada[] = [];
    for (const p of ex.pedidos) {
      const b = benches.find((x) => x.id === p.bench) ?? benches.find((x) => x.name.toLowerCase() === p.bench.toLowerCase());
      if (!b) erros.push(`não existe a bancada “${p.bench}” neste projeto`);
      else ok.push({ bench: b.id, pedido: p.pedido });
    }
    let t = ex.text;
    if (!t && ok.length) t = `Vou iniciar ${listPt(ok.map((p) => benches.find((x) => x.id === p.bench)!.name))}.`;
    if (erros.length) t = `${t}${t ? "\n\n" : ""}_(bancada não iniciada: ${erros.join("; ")})_`;
    msg.t = t;
    return ok;
  }

  /**
   * Uma bancada terminou: o chefe recebe um aviso no chat dele e decide o próximo passo (em geral, iniciar a próxima
   * bancada com o bloco ```bancada). Só bancada que o próprio chefe iniciou (a do botão Iniciar é do usuário). Até MAX_AVISOS_SEGUIDOS sem o usuário falar; projeto arquivado não recebe.
   */
  private avisarChefe(pid: string, bid: string, detalhe = "") {
    const r = this.o.projects.getProject(pid);
    if (!r || r.archived) return;
    const b = this.o.projects.benches(pid).find((x) => x.id === bid);
    if (!b || b.state !== "done" || !b.peloChefe) return;
    const live = this.live(pid);
    if (live.avisos >= MAX_AVISOS_SEGUIDOS) {
      this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, t: `${b.name} terminou. O chefe já seguiu sozinho ${MAX_AVISOS_SEGUIDOS} vezes seguidas; para continuar, diga no chat o que fazer.`, ts: this.now() });
      return;
    }
    live.avisos++;
    try {
      this.chat(pid).send(avisoDeFim(b.name, b.id, detalhe));
    } catch (err) {
      this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, t: `${b.name} terminou, mas não consegui avisar o chefe: ${err instanceof Error ? err.message : String(err)}`, ts: this.now() });
    }
  }

  /** Inicia as bancadas pedidas pelo chefe, uma de cada vez; o que não der certo vira aviso no chat. */
  private async iniciarPedidos(pid: string, pedidos: PedidoDeBancada[]) {
    for (const p of pedidos) {
      try {
        this.live(pid).focus = p.bench;
        // a bancada espera a aprovação de uma fase: o chefe repassa o ajuste (ou a aprovação) do usuário
        const card = this.cartaoDeFaseAberto(pid, p.bench);
        if (card) {
          if (!p.aprovar && !p.pedido) throw new ProjectError("diga o ajuste no pedido, ou aprove a fase");
          this.decidirDescoberta(pid, card, [p.aprovar ? OPC_APROVAR : OPC_AJUSTE], p.pedido, []);
          continue;
        }
        // a bancada fez uma pergunta: a resposta que o usuário deu ao chefe vai para ela (opção do cartão e/ou texto livre)
        const q = this.perguntaAberta(pid, p.bench);
        if (q) {
          const ask = q.ask!;
          const escolhas = opcoesDaResposta(ask.opts, !!ask.multipla, p.resposta, p.pedido);
          const texto = ask.livre && p.pedido && !(escolhas.length && semAcentos(p.pedido) === semAcentos(escolhas.join(" "))) ? clip(p.pedido, LIMITE_TEXTO_LIVRE) : "";
          if (!escolhas.length && !texto) throw new ProjectError(`a pergunta “${ask.q}” espera uma destas opções: ${ask.opts.join(", ")}`);
          this.decidirDescoberta(pid, q, escolhas, texto, []);
          continue;
        }
        await this.startBench(pid, p.bench, p.pedido || undefined, { peloChefe: true });
      } catch (err) {
        const nome = this.o.projects.benches(pid).find((x) => x.id === p.bench)?.name ?? p.bench;
        this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: p.bench, t: `Não consegui iniciar ${nome}: ${err instanceof Error ? err.message : String(err)}`, ts: this.now() });
      }
    }
  }

  /** Ao subir: bancadas que ficaram "rodando" voltam a parado; sessões de projeto com execução aberta são recriadas (o núcleo retoma ou encerra). */
  private reconcile() {
    for (const r of this.o.projects.listProjects()) {
      for (const b of this.o.projects.benches(r.id)) {
        if (b.state !== "running" && b.state !== "waiting") continue;
        b.state = "idle";
        delete b.pending;
        b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" ? { ...a, state: "idle", task: "Parado: o app foi fechado" } : a));
        // com evento: a tela que volta a se ligar (?after= o último que viu) recebe a mudança, e não fica com o estado velho
        this.saveBench(r.id, b);
      }
      for (const m of this.o.projects.messages(r.id)) {
        if (m.ask && !m.ask.picked && (m.ask.kind === "permission" || m.ask.kind === "approval")) {
          m.ask.picked = "—";
          m.ask.pending = false;
          this.saveMessage(r.id, { ...m, t: `${m.t}\n\n_(pergunta encerrada: o app foi fechado)_` });
        }
        // descoberta em fases: a pergunta e o cartão da fase não dependem da execução (que já terminou): continuam abertos
        if (m.ask && !m.ask.picked && (m.ask.kind === "question" || m.ask.kind === "phase") && m.ask.bench) {
          const benches = this.o.projects.benches(r.id);
          const i = benches.findIndex((x) => x.id === m.ask!.bench);
          const b = benches[i];
          if (b?.fase) {
            b.state = "waiting";
            b.pending = { q: m.ask.q, opts: m.ask.opts, kind: m.ask.kind, ref: m.id, work: "Aguardando sua resposta" };
            b.agents = b.agents.map((a) => ({ ...a, state: "waiting", task: "Aguardando sua resposta" }));
            this.saveBench(r.id, b);
          }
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
          const b = this.o.projects.benches(r.id).find((x) => x.id === m[3]);
          const def = b && this.defOf(b);
          if (def) this.benchSession(r.id, m[3], def);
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
      case "delta": {
        // o bloco ```diagrama não aparece ao vivo: só a parte visível do texto acumulado vai para o front
        const key = `${e.target}:${e.id}`;
        const st = live.streams.get(key) ?? { acc: "", sent: 0 };
        st.acc += e.text;
        live.streams.set(key, st);
        const vis = semBancadaAoVivo(semArtefatoAoVivo(visibleWhileStreaming(st.acc)));
        if (vis.length <= st.sent) return;
        const text = vis.slice(st.sent);
        st.sent = vis.length;
        this.emit(pid, { type: "delta", ...(bid ? { bench: bid } : {}), target: e.target, id: e.id, text }, false);
        return;
      }
      case "message": {
        if (e.streaming) {
          this.emit(pid, { type: "delta", ...(bid ? { bench: bid } : {}), target: "message", id: e.id, text: "", start: true }, false);
          return;
        }
        if (e.role === "user") {
          if (bid) return; // o pedido montado para a bancada não vai para o chat
          const prev = this.o.projects.getMessage(pid, e.id);
          if (typeof e.text === "string" && e.text.startsWith(AVISO_DO_ARMES)) {
            // aviso automático ao chefe (uma bancada terminou): no chat é uma nota do sistema, não fala do usuário
            const fim = /a bancada (.+?) \(id [^)]+\) terminou\.(.*?) Decida o próximo passo/.exec(e.text);
            this.saveMessage(pid, { id: e.id, from: "ai", system: true, t: fim ? `${fim[1]} terminou.${fim[2]} O chefe do projeto vai decidir o próximo passo.` : e.text.slice(AVISO_DO_ARMES.length).trim(), ts: prev?.ts ?? this.now() });
            break;
          }
          this.saveMessage(pid, {
            id: e.id,
            from: "me",
            t: e.text,
            ts: prev?.ts ?? this.now(),
            ...(e.queued ? { queued: true } : {}),
            ...(e.discarded ? { discarded: true } : {}),
            ...(e.anexos?.length ? { anexos: e.anexos } : {}),
          } as ProjectMessage);
          this.activate(r);
        } else {
          live.streams.delete(`message:${e.id}`);
          const msg: ProjectMessage = { id: e.id, from: "ai", t: e.text, ts: this.now(), ...(bid ? { bench: bid } : {}), ...(e.role === "system" ? { system: true } : {}), ...(e.falha ? { falha: e.falha } : {}) };
          if (e.role !== "system") {
            // artefato antes do diagrama: o HTML do bloco ```artefato não passa pela leitura dos diagramas
            this.artefatos.anexarDoTexto(pid, msg, { origem: bid ? "bancada" : "chefe", ...(bid ? { benchId: bid } : {}) });
            this.attachDiagrams(pid, msg, bid, "chat");
          }
          // o chefe do projeto inicia bancadas com o bloco ```bancada (src/projects/orquestracao.ts)
          const pedidos = !bid && e.role !== "system" ? this.lerPedidosDeBancada(pid, msg) : [];
          this.saveMessage(pid, msg);
          if (pedidos.length) void this.iniciarPedidos(pid, pedidos);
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
        if (bid && (e.name === "write_file" || e.name === "edit_file") && e.status === "ok") live.writes.set(bid, (live.writes.get(bid) ?? 0) + 1);
        if (bid && (e.name === "write_file" || e.name === "edit_file") && e.status === "ok" && typeof e.path === "string") {
          const b = this.bench(pid, bid);
          if (!b.files.includes(e.path)) {
            b.files.push(e.path);
            this.saveBench(pid, b);
          }
        }
        // o chat desenha uma linha de ação por evento: quem fez (agent), o comando (bash) e, se falhou, a última linha da saída
        const cmd = e.name === "bash" && typeof e.args?.command === "string" ? clip(String(e.args.command).replace(/\s+/g, " ").trim(), 160) : undefined;
        const out = e.status === "error" && typeof e.output === "string" ? clip(String(e.output).trim().split(/\r?\n/).filter((l: string) => l.trim()).pop() ?? "", 200) : undefined;
        this.emit(pid, { type: "tool", ...(bid ? { bench: bid } : {}), ...(e.agentId ? { agent: e.agentId } : {}), name: e.name, status: e.status, ...(e.path ? { path: e.path } : {}), ...(cmd ? { cmd } : {}), ...(out ? { out } : {}), ms: e.ms });
        break;
      }
      case "narration": {
        // a frase do agente antes das ferramentas: o chat a mostra entre as linhas de ação
        if (typeof e.text === "string" && e.text.trim()) this.emit(pid, { type: "narration", ...(bid ? { bench: bid } : {}), ...(e.agentId ? { agent: e.agentId } : {}), text: e.text });
        return;
      }
      case "agent": {
        this.trackAgent(pid, bid, e.agent as AgentInfo);
        if (!bid || e.agent.id === "commander") return;
        this.onBenchAgent(pid, bid, e.agent as AgentInfo);
        return;
      }
      case "run": {
        const run = e.run as RunInfo;
        const key = bid ?? "chat";
        if (live.runs.get(key) !== run.id) {
          live.runs.set(key, run.id);
          if (bid) live.writes.set(bid, 0);
          r.filesChars = 0;
          r.toolsChars = 0;
          this.o.projects.updateProject(r);
        }
        if (bid) {
          if (FINAL_RUN.includes(run.status)) {
            // marcado já aqui (antes dos awaits do snapshot): o passo seguinte da descoberta espera este fim terminar
            const lv = this.live(pid);
            lv.terminando.add(bid);
            void this.onBenchEnd(pid, bid, run).finally(() => lv.terminando.delete(bid));
          }
          else {
            const b = this.bench(pid, bid);
            const want = run.status === "waiting_approval" ? "waiting" : "running";
            if (b.state !== want && !(want === "running" && b.pending)) {
              b.state = want;
              this.saveBench(pid, b);
            }
          }
        }
        if (FINAL_RUN.includes(run.status)) {
          this.medir(pid, bid, run);
          this.dropStale(pid);
        }
        break;
      }
    }
    this.touch(pid);
  }

  /** Guarda modelo, custo e turnos dos agentes de cada execução (a medição sai quando a execução termina). */
  private trackAgent(pid: string, bid: string | undefined, a: AgentInfo) {
    if (!this.o.ajustes || !a?.runId) return;
    const live = this.live(pid);
    const key = `${bid ?? "chat"}:${a.runId}`;
    let m = live.medidas.get(key);
    if (!m) live.medidas.set(key, (m = new Map()));
    m.set(a.id, { model: a.model, cost: a.usage?.costUsd ?? 0, turns: a.turns ?? 1 });
  }

  /** Medição da execução que terminou (custo real, sucesso, turnos, modelo principal e técnicas ativas com a versão). */
  private medir(pid: string, bid: string | undefined, run: RunInfo) {
    const aj = this.o.ajustes;
    if (!aj) return;
    const live = this.live(pid);
    const key = `${bid ?? "chat"}:${run.id}`;
    const ags = [...(live.medidas.get(key)?.values() ?? [])];
    live.medidas.delete(key);
    const top = [...ags].sort((a, b) => b.cost - a.cost)[0];
    const skills = bid ? (live.benches.get(bid)?.skills ?? []) : [];
    aj.registrar({
      run: run.id,
      origem: bid ? "bancada" : "chat",
      projeto: pid,
      ...(bid ? { bancada: bid } : {}),
      modelo: top?.model ?? "desconhecido",
      custo: run.totalUsd,
      sucesso: run.status === "done",
      turnos: ags.reduce((s, a) => s + a.turns, 0),
      status: run.status,
      tecnicas: aj.tecnicasDaExecucao(bid ? "bancada" : "chat", skills, bid ? (live.benches.get(bid)?.usadas ?? []) : undefined),
      ts: this.now(),
    });
  }

  /** Teto de gasto do projeto (Configurações): nada novo começa depois de atingido. */
  private checkCap(r: ProjectRow) {
    const cap = this.o.ajustes?.limites().projetoUsd;
    if (cap !== undefined && this.cost(r).total >= cap)
      throw new ProjectError(`o projeto chegou ao teto de gasto (${fmtUsd(cap)}): aumente ou tire o teto em Configurações > Modelos`, 409);
  }

  /** O menu inicial ("Por onde você quer começar?") fecha no primeiro uso do chat ou quando o projeto avança. */
  private closeMenus(pid: string) {
    for (const m of this.o.projects.messages(pid, 300)) {
      if (m.ask?.kind !== "menu" || m.ask.picked) continue;
      m.ask = { ...m.ask, picked: "—", pending: false };
      this.saveMessage(pid, m);
    }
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

  // ---------------------------------------------------------------- diagramas apresentados pela IA

  /**
   * Resposta do chat (ou mensagem de uma bancada): tira os blocos ```diagrama, guarda os válidos e liga a mensagem a
   * eles (`diagram`/`diagrams`, o cartão "Ver diagrama" do front). Bloco inválido não vira diagrama: a mensagem ganha
   * uma nota com o motivo.
   */
  private attachDiagrams(pid: string, msg: ProjectMessage, bid: string | undefined, source: string) {
    const ex = extractDiagrams(msg.t);
    if (!ex.diagrams.length && !ex.errors.length) return;
    const refs: DiagramRef[] = [];
    const errors = [...ex.errors];
    for (const d of ex.diagrams) {
      const r = this.addDiagram(pid, d, bid, source);
      if ("error" in r) errors.push(r.error);
      else refs.push(r.ref);
    }
    let t = ex.text;
    if (!t && refs.length) t = `Apresentei ${refs.length > 1 ? "os diagramas" : "o diagrama"} ${listPt(refs.map((x) => `“${this.diagramTitle(pid, x)}”`))}.`;
    if (errors.length) t = `${t}${t ? "\n\n" : ""}_(diagrama recusado: ${errors.join("; ")})_`;
    msg.t = t;
    if (refs.length) msg.diagram = refs[0];
    if (refs.length > 1) msg.diagrams = refs;
  }

  /** Saída final de um agente de bancada: diagramas viram peças da bancada e uma mensagem no chat (com o cartão). */
  private benchOutputDiagrams(pid: string, bid: string, a: AgentInfo) {
    const live = this.live(pid);
    const key = `${a.runId}:${a.id}`;
    if (live.diagramsRead.has(key) || !a.output?.includes("```diagrama")) return;
    live.diagramsRead.add(key);
    const ex = extractDiagrams(a.output);
    const refs: DiagramRef[] = [];
    const errors = [...ex.errors];
    for (const d of ex.diagrams) {
      const r = this.addDiagram(pid, d, bid, a.id, true);
      if ("error" in r) errors.push(r.error);
      else refs.push(r.ref);
    }
    const name = this.bench(pid, bid).name;
    if (refs.length)
      this.saveMessage(pid, {
        id: randomUUID(),
        from: "ai",
        bench: bid,
        t: `${name} apresentou ${refs.length > 1 ? "os diagramas" : "o diagrama"} ${listPt(refs.map((x) => `“${this.diagramTitle(pid, x)}”`))}.`,
        ts: this.now(),
        diagram: refs[0],
        ...(refs.length > 1 ? { diagrams: refs } : {}),
      });
    if (errors.length) this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, t: `Diagrama de ${name} recusado: ${errors.join("; ")}.`, ts: this.now() });
  }

  /** `apresentar_artefato` do agente da bancada: registra artefatos/<id>/... e põe o cartão no chat (mensagem da bancada). */
  /** ver_imagem (referências e capturas) e, com a ponte do app de desktop, capturar_tela (src/projects/imagens.ts) */
  private ferramentasDeImagem(pid: string, bid: string) {
    const dir = () => this.dirOf(this.row(pid));
    const c = capturaDoAmbiente();
    return [
      ferramentaVerImagem(dir),
      ...(c
        ? [
            ferramentaCapturarTela(c, {
              dir,
              tamanhoPadrao: () => (this.row(pid).kind === "mobile" ? "celular" : "desktop"),
              htmlDoArtefato: (id) => {
                const a = this.artefatos.get(pid, id);
                if (!a || a.benchId !== bid) return null;
                try {
                  return this.artefatos.conteudo(pid, id).html;
                } catch {
                  return null;
                }
              },
            }),
          ]
        : []),
    ];
  }

  /** POST /api/projects/:id/asset: imagem anexada a um cartão da descoberta, gravada em referencias/ */
  salvarReferencia(id: string, body: Record<string, unknown>) {
    const r = this.row(id);
    const out = salvarReferencia(this.dirOf(r), body.nome, body.dados);
    this.touch(id);
    return { ok: true, ...out };
  }

  private ferramentaArtefato(pid: string, bid: string) {
    return this.artefatos.ferramenta(pid, bid, {
      nomeBancada: () => this.bench(pid, bid).name,
      salvarMensagem: (m) => this.saveMessage(pid, m),
      id: () => randomUUID(),
    });
  }

  // ---------------------------------------------------------------- descoberta em fases (src/projects/fases.ts)

  /** Ganchos das ferramentas perguntar, concluir_fase e definir_tarefas (leem e gravam o estado da instância na hora). */
  private cbDaFase(pid: string, bid: string) {
    return {
      perguntar: (a: PerguntaArgs) => this.perguntaDaFase(pid, bid, a),
      concluir: (resumo: string) => {
        const b = this.bench(pid, bid);
        if (!b.fase?.passo) return "não há fase em andamento nesta bancada";
        b.fase.passo.concluiu = resumo;
        this.saveBench(pid, b);
        return null;
      },
      definirTarefas: (fase: string, tarefas: { id: string; titulo: string; foco: string; arquivos?: string[] }[]) => {
        const b = this.bench(pid, bid);
        const def = this.defOf(b);
        const f = def && faseDe(def, fase);
        if (!def || !b.fase) return "não há fase em andamento nesta bancada";
        if (!f || f.tipo !== "implementacao") return `fase de implementação desconhecida: ${fase} (use ${(def.fases ?? []).filter((x) => x.tipo === "implementacao").map((x) => x.id).join(", ")})`;
        const outras = (b.fase.tarefas ?? []).filter((t) => t.fase !== fase);
        const ids = new Set(outras.map((t) => t.id));
        b.fase.tarefas = [...outras, ...tarefas.map((t) => ({ ...t, id: ids.has(t.id) ? `${fase}-${t.id}` : t.id, fase, feita: false }))];
        b.steps = passosDaBancada(def, b.fase);
        this.saveBench(pid, b);
        return null;
      },
    };
  }

  /** `perguntar`: cartão com opções (e resposta livre) no chat; a bancada fica esperando a resposta. */
  private perguntaDaFase(pid: string, bid: string, a: PerguntaArgs): string | null {
    const b = this.bench(pid, bid);
    if (!b.fase?.passo) return "não há fase em andamento nesta bancada";
    const mid = `q-${randomUUID()}`;
    const quem = nomeDoAgente(b.fase.passo.agente);
    this.saveMessage(pid, {
      id: mid,
      from: "ai",
      t: `${b.name} · ${quem} pergunta:`,
      ts: this.now(),
      bench: bid,
      ask: {
        q: a.pergunta, opts: a.opcoes, picked: null, kind: "question", ref: mid, pending: true, bench: bid,
        livre: a.livre, ...(a.multipla ? { multipla: true } : {}), ...(a.anexos ? { anexos: true } : {}), ...(a.recomendada ? { recomendada: a.recomendada } : {}),
      },
    });
    const cur = this.bench(pid, bid);
    cur.fase!.passo!.perguntou = true;
    this.saveBench(pid, cur);
    this.setBenchPending(pid, bid, { q: a.pergunta, opts: a.opcoes, kind: "question", ref: mid });
    return null;
  }

  /**
   * Artefato apresentado pela bancada nesta fase (o mais recente), para ir junto do cartão de aprovação: quem aprova vê
   * a entrega ali, sem procurar o cartão no meio das ações. Para no cartão de uma fase anterior.
   */
  /** O cartão de aprovação de fase ainda sem resposta (o mais recente), numa bancada com fases. */
  private cartaoDeFaseAberto(pid: string, bid?: string): ProjectMessage | undefined {
    return this.cartaoAberto(pid, "phase", bid);
  }

  /** A pergunta da bancada (descoberta em fases) ainda sem resposta, a mais recente. Escolha de modelo não conta. */
  private perguntaAberta(pid: string, bid?: string): ProjectMessage | undefined {
    const m = this.cartaoAberto(pid, "question", bid);
    return m && !m.ask!.modeloPara ? m : undefined;
  }

  private cartaoAberto(pid: string, kind: "phase" | "question", bid?: string): ProjectMessage | undefined {
    const msgs = this.o.projects.messages(pid);
    for (let i = msgs.length - 1; i >= 0; i--) {
      const a = msgs[i].ask;
      if (!a || a.picked || a.kind !== kind || !a.bench || (bid && a.bench !== bid)) continue;
      const b = this.o.projects.benches(pid).find((x) => x.id === a.bench);
      if (b && this.defOf(b)?.fases?.length) return msgs[i];
    }
    return undefined;
  }

  private artefatoDaFase(pid: string, bid: string, fase: string) {
    const msgs = this.o.projects.messages(pid);
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      if (m.bench !== bid) continue;
      if (m.ask?.kind === "phase" && m.ask.fase && m.ask.fase !== fase) return undefined;
      if (m.artefato && !m.ask) return m.artefato;
    }
    return undefined;
  }

  /** No pedido de ajuste: o artefato da fase é o assunto; o ajuste sai como versão nova dele, no mesmo caminho. */
  private notaDoArtefato(pid: string, bid: string, fase: string): string {
    const a = this.artefatoDaFase(pid, bid, fase);
    return a ? ` O ajuste é sobre o artefato “${a.titulo}” (artefatos/${a.id}/index.html): edite esse arquivo e apresente de novo com o mesmo caminho, como versão nova.` : "";
  }

  /** Cartão da fase (entrega para aprovar, ou checkpoint no fim de uma fase de implementação). */
  private cartaoDaFase(pid: string, bid: string, def: BancadaDef, fase: string, resumo: string, parecer?: string) {
    const f = faseDe(def, fase);
    if (!f) return;
    const mid = `fase-${randomUUID()}`;
    const b = this.bench(pid, bid);
    const veredito = parecer ? (/VEREDITO\s*:\s*\**\s*aprovado/i.test(parecer) ? "aprovou" : "ainda aponta correções (rodadas esgotadas)") : "";
    const opts = opcoesDoCartao(f);
    const artefato = this.artefatoDaFase(pid, bid, f.id);
    this.saveMessage(pid, {
      id: mid,
      from: "ai",
      ...(artefato ? { artefato } : {}),
      t: `${b.name}: a fase **${f.nome}** está pronta para a sua aprovação.${resumo ? `\n\n${clip(resumo, 2000)}` : ""}${veredito ? `\n\n_Verificador de design: ${veredito}._` : ""}`,
      ts: this.now(),
      bench: bid,
      ask: { q: `Aprovar a fase “${f.nome}”?`, opts, picked: null, kind: "phase", ref: mid, pending: true, bench: bid, livre: true, fase: f.id, recomendada: opts[0], ...(resumo ? { resumo: clip(resumo, 2000) } : {}), ...(parecer ? { parecer: clip(parecer, 4000) } : {}) },
    });
    this.setBenchPending(pid, bid, { q: `Aprovar a fase “${f.nome}”?`, opts, kind: "phase", ref: mid });
  }

  /**
   * Prepara o passo de uma bancada com fases: o pedido (passo explícito, o que ficou interrompido ou o início da fase
   * atual), a regra de outro provedor do verificador e a fase sem trabalho (vira cartão). `null` = não roda agora.
   */
  private prepararPasso(pid: string, bid: string, def: BancadaDef, pedido?: Passo): Passo | null {
    const b = this.bench(pid, bid);
    const e: EstadoFases = b.fase ?? estadoInicial(def);
    if (!e.atual && !pedido) {
      // tudo aprovado: um novo início é um pedido livre ao implementador, seguindo o plano
      const ultima = def.fases![def.fases!.length - 1];
      pedido = { tipo: "autor", fase: ultima.id, agente: def.agentes.find((x) => x.principal)!.id, rodada: 0 };
    }
    const aberto = e.passo && !e.passo.perguntou && !e.passo.concluiu ? { ...e.passo } : undefined;
    // o passo aberto parou antes de entregar (erro, limite, Parar): a próxima execução continua de onde ele parou
    if (aberto && !aberto.interrompido && b.lastRun && b.lastRun.status !== "done") aberto.interrompido = b.lastRun.reason || "parou antes de entregar";
    let passo = pedido ?? aberto ?? passoInicial(def, e);
    if (!passo) {
      // fase de implementação com todas as tarefas feitas: o checkpoint da fase
      b.fase = e;
      this.saveBench(pid, b);
      this.cartaoDaFase(pid, bid, def, e.atual, `Fase concluída.`, e.parecer);
      return null;
    }
    passo = { ...passo };
    delete passo.perguntou;
    delete passo.concluiu;
    // verificador de outro provedor: o modelo dele não pode ser do mesmo fabricante dos agentes citados
    const ag = def.agentes.find((x) => x.id === passo!.agente);
    if (ag?.outroProvedorQue?.length) {
      b.fase = { ...e, passo };
      this.saveBench(pid, b);
      if (!this.checarOutroProvedor(pid, bid, def, ag)) return null;
    }
    const cur = this.bench(pid, bid);
    cur.fase = { ...(cur.fase ?? e), passo };
    this.saveBench(pid, cur);
    return passo;
  }

  /**
   * Regra do verificador de design: o modelo dele precisa ser de outro fabricante que o dos agentes em `outroProvedorQue`.
   * Se não for, escolhe sozinha o modelo mais forte de outro fabricante do catálogo (vale só para esta bancada deste projeto) e avisa no chat.
   * Só para quando o catálogo não tem nenhum outro fabricante.
   */
  private checarOutroProvedor(pid: string, bid: string, def: BancadaDef, ag: AgenteDef): boolean {
    const meu = fabricanteDe(this.modeloDoAgente(pid, bid, ag));
    const deles = new Set(ag.outroProvedorQue!.map((id) => def.agentes.find((x) => x.id === id)).filter((x): x is AgenteDef => !!x).map((x) => fabricanteDe(this.modeloDoAgente(pid, bid, x))));
    if (meu && !deles.has(meu)) return true;
    const b = this.bench(pid, bid);
    const nivel: Record<string, number> = { heavy: 0, medium: 1, light: 2 };
    const outros = (this.o.ajustes?.modelosDoCatalogo() ?? []).filter((m) => !deles.has(fabricanteDe(m.id))).sort((x, y) => (nivel[x.nivelSugerido] ?? 1) - (nivel[y.nivelSugerido] ?? 1));
    const quem = nomeDoAgente(ag.id);
    const usados = [...deles].join(", ");
    if (!outros.length) {
      b.state = "idle";
      b.agents = [];
      this.saveBench(pid, b);
      this.saveMessage(pid, {
        id: randomUUID(), from: "ai", system: true, bench: bid, ts: this.now(),
        t: `${b.name}: o ${quem} precisa rodar num modelo de outro provedor que o dos outros agentes (${usados}), e o catálogo não tem nenhum. Configure um provedor com modelos de outros fabricantes (por exemplo, a chave do OpenRouter em Configurações > Modelos) e inicie a bancada de novo.`,
      });
      return false;
    }
    const escolhido = outros[0].id;
    b.fase = { ...(b.fase ?? { aprovadas: [] }), modelos: { ...(b.fase?.modelos ?? {}), [ag.id]: escolhido } } as EstadoFases;
    this.saveBench(pid, b);
    this.saveMessage(pid, {
      id: randomUUID(), from: "ai", system: true, bench: bid, ts: this.now(),
      t: `${b.name}: o ${quem} confere o trabalho com outro olhar, então roda em \`${escolhido}\`, o modelo mais forte do catálogo de um fabricante diferente dos outros agentes (${usados}).`,
    });
    return true;
  }

  /** Pedido de um passo (autor ou verificador), com o plano, a fase, os guias, as decisões e o que o usuário disse. */
  private pedidoDaFase(r: ProjectRow, def: BancadaDef, b: BenchRow, passo: Passo, extra: string): string {
    const dir = this.dirOf(r);
    const e = b.fase!;
    const f = faseDe(def, passo.fase)!;
    const ler = (rel: string) => {
      try {
        return readFileSync(join(def.pasta, rel), "utf8");
      } catch {
        return "";
      }
    };
    const ag = def.agentes.find((x) => x.id === passo.agente);
    const guias: [string, string][] =
      passo.tipo === "verificar"
        ? [...new Set([...(f.guias ?? []).filter((g) => /verifica/.test(g)), "guias/design-verificacao.md"])].map((g): [string, string] => [g, ler(g)]).filter(([, t]) => !!t)
        : (f.guias ?? []).map((g): [string, string] => [g, ler(g)]).filter(([, t]) => !!t);
    return pedidoDoPasso({
      projeto: r.name,
      tipoTxt: KIND_TXT[r.kind],
      tipo: r.kind,
      ...(r.summary ? { resumo: r.summary } : {}),
      def,
      e,
      passo,
      decisoes: [...r.decisions, ...b.decisions].slice(-40).map((d) => `- ${d.q}: ${d.a}`),
      extra,
      planoExiste: existsSync(join(dir, planoDe(def))),
      ...(def.modeloPlano ? { modelo: ler(def.modeloPlano).replace(/\{\{projeto\}\}/g, r.name) } : {}),
      guias,
      ...(passo.tipo === "verificar"
        ? { artefatos: this.artefatos.lista(r.id).filter((a) => a.benchId === b.id).map((a) => `${a.id} — “${a.titulo}” (versão ${a.versao})`), arquivos: b.files, captura: !!capturaDoAmbiente() }
        : {}),
      ...(ag?.gravarEm ? { gravarEm: ag.gravarEm } : {}),
    });
  }

  /** Fim de um passo de bancada com fases: decide o próximo (outro passo, cartão da fase, esperar a resposta ou parar). */
  private depoisDoPassoDaFase(pid: string, bid: string, def: BancadaDef, b: BenchRow, run: RunInfo): DepoisDoPasso {
    const live = this.live(pid);
    const passo = b.fase!.passo!;
    const saida = limparSaida(live.saidas.get(bid) ?? "");
    live.saidas.delete(bid);
    const d = depoisDoPasso(def, b.fase!, passo, run.status, saida);
    if (passo.tipo === "verificar" && run.status === "done") {
      const aprovado = /VEREDITO\s*:\s*\**\s*aprovado/i.test(saida);
      const ag = def.agentes.find((x) => x.id === passo.agente);
      const modelo = ag ? this.modeloDoAgente(pid, bid, ag) : "";
      this.saveMessage(pid, {
        id: randomUUID(), from: "ai", bench: bid, ts: this.now(),
        t: `Verificador de design${modelo ? ` (\`${modelo}\`)` : ""}: ${aprovado ? "aprovou" : d.acao === "rodar" ? `pediu correções (rodada ${passo.rodada + 1})` : "ainda vê problemas, mas as rodadas de correção acabaram"}.\n\n${clip(saida, 1800)}`,
      });
    }
    b.steps = passosDaBancada(def, b.fase!);
    return d;
  }

  /** Começa o passo seguinte quando a sessão da bancada ficar livre (o fim da execução chega antes de ela soltar). */
  private encadear(pid: string, bid: string, passo: Passo, extra = "") {
    const live = this.live(pid);
    let tries = 0;
    live.proximo.add(bid);
    const go = () => {
      const h = live.benches.get(bid);
      // espera a execução anterior acabar de vez: sessão livre e o fim dela (snapshot, estado) já gravado
      if ((h?.session.isBusy || live.terminando.has(bid)) && tries++ < 400) return void setTimeout(go, 25);
      live.proximo.delete(bid);
      this.startBench(pid, bid, extra, { passo }).catch((err) => {
        const b = this.o.projects.benches(pid).find((x) => x.id === bid);
        if (b && b.state === "running") {
          b.state = "idle";
          this.saveBench(pid, b);
        }
        this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, t: `Não consegui seguir para o próximo passo: ${err instanceof Error ? err.message : String(err)}`, ts: this.now() });
      });
    };
    setTimeout(go, 0);
  }

  /**
   * Resposta a um cartão da descoberta (pergunta, fase ou escolha de modelo): registra a decisão e começa o passo
   * seguinte. `answer` = opções escolhidas (várias com `multipla`); `texto` = resposta livre.
   */
  private decidirDescoberta(pid: string, m: ProjectMessage, escolhas: string[], texto: string, anexos: string[]) {
    this.live(pid).avisos = 0;
    const ask = m.ask!;
    const bid = ask.bench!;
    const b = this.bench(pid, bid);
    const def = this.defOf(b);
    if (!def || !temFases(def) || !b.fase) throw new ProjectError("essa bancada não tem descoberta em fases", 409);
    const answer = escolhas.join("; ");
    const cur = this.o.projects.getMessage(pid, m.id) ?? m;
    cur.ask = { ...cur.ask!, picked: answer || (texto ? "Outra resposta" : "Imagens anexadas"), pending: false, ...(texto ? { texto } : {}), ...(anexos.length ? { anexados: anexos } : {}) };
    this.saveMessage(pid, cur);
    const a = [answer, texto, anexos.length ? `imagens: ${anexos.join(", ")}` : ""].filter(Boolean).join(" — ");
    b.decisions.push({ q: clip(ask.q, 300), a: clip(a, 2000), at: this.now() });
    delete b.pending;
    b.state = "idle";
    const anexosTxt = anexos.length ? `\nImagens anexadas (olhe com ver_imagem): ${anexos.join(", ")}` : "";
    let passo: Passo | null = null;
    let extra = "";
    if (ask.modeloPara) {
      b.fase.modelos = { ...(b.fase.modelos ?? {}), [ask.modeloPara]: escolhas[0] };
      passo = b.fase.passo ?? null;
    } else if (ask.kind === "phase") {
      const f = faseDe(def, ask.fase ?? "");
      const opcao = escolhas[0] ?? OPC_AJUSTE;
      const r = decidirFase(def, b.fase, ask.fase ?? "", opcao, texto);
      b.steps = passosDaBancada(def, b.fase);
      if (r.fim) {
        b.state = "done";
        b.agents = b.agents.map((x) => ({ ...x, state: "done", task: "Concluído" }));
        this.saveBench(pid, b);
        this.saveMessage(pid, { id: randomUUID(), from: "ai", bench: bid, t: `${b.name}: todas as fases aprovadas. O plano está em \`${planoDe(def)}\`.`, ts: this.now() });
        this.touch(pid);
        this.live(pid).avisos = 0;
        queueMicrotask(() => this.avisarChefe(pid, bid, `Todas as fases foram aprovadas; o plano está em ${planoDe(def)}.`));
        return { ok: true, recorded: { bench: bid, q: ask.q, a } };
      }
      passo = r.passo;
      extra =
        opcao === OPC_AJUSTE
          ? `Ajuste pedido pelo usuário na fase “${f?.nome ?? ask.fase}”: ${texto || "(sem detalhes: pergunte o que ajustar)"}${anexosTxt}${this.notaDoArtefato(pid, bid, ask.fase ?? "")}`
          : `${opcao === OPC_AJUSTE ? "" : `O usuário respondeu “${opcao}” à fase “${f?.nome ?? ask.fase}”.`}${texto ? ` Comentário: ${texto}` : ""}${anexosTxt}`;
    } else {
      passo = b.fase.passo ? { ...b.fase.passo } : passoInicial(def, b.fase);
      extra = `Resposta do usuário à pergunta “${ask.q}”: ${a || "(sem resposta)"}${anexosTxt} Siga o raciocínio de onde parou: registre a decisão no plano e continue o trabalho a partir dela.`;
    }
    this.saveBench(pid, b);
    this.saveMessage(pid, { id: randomUUID(), from: "ai", t: `Anotado: ${clip(a, 300)}.`, ts: this.now(), bench: bid });
    if (passo) this.encadear(pid, bid, passo, extra);
    this.activate(this.row(pid));
    this.touch(pid);
    return { ok: true, recorded: { bench: bid, q: ask.q, a } };
  }

  private diagramTitle(pid: string, ref: DiagramRef) {
    return this.o.projects.benches(pid).find((b) => b.id === ref.benchId)?.diagrams.find((d) => d.id === ref.id)?.title ?? "Diagrama";
  }

  /**
   * Guarda um diagrama numa bancada e avisa no SSE (`diagram`). Bancada: a do bloco (`bench`), a da origem (agente da
   * bancada), a em foco no chat, a que está rodando ou a primeira. Mesmo tipo e título de um diagrama da IA que já
   * existe na bancada = atualização (mesmo id), para pedir de novo não encher a bancada de cópias.
   */
  private addDiagram(pid: string, d: DiagramInput, bid: string | undefined, source: string, fromBench = false): { ref: DiagramRef } | { error: string } {
    const benches = this.o.projects.benches(pid);
    if (!benches.length) return { error: "o projeto não tem bancadas" };
    let target: BenchRow | undefined;
    if (d.bench && !fromBench) {
      target = benches.find((b) => b.id === d.bench);
      if (!target) return { error: `bancada desconhecida: ${d.bench}` };
    }
    const focus = this.lives.get(pid)?.focus;
    target ??=
      (bid && benches.find((b) => b.id === bid)) ||
      (focus && benches.find((b) => b.id === focus)) ||
      benches.find((b) => b.state === "running" || b.state === "waiting") ||
      benches[0];
    const prev = target.diagrams.find((x) => x.ai && x.kind === d.kind && x.title === d.title);
    const diagram: StoredDiagram = { id: prev?.id ?? `d-${randomUUID().slice(0, 8)}`, title: d.title, kind: d.kind, data: d.data, ai: true, source, at: this.now() };
    if (prev) target.diagrams = target.diagrams.map((x) => (x.id === prev.id ? diagram : x));
    else target.diagrams = [...target.diagrams, diagram].slice(-DIAGRAM_LIMITS.perBench);
    this.saveBench(pid, target);
    this.emit(pid, { type: "diagram", projectId: pid, benchId: target.id, diagram });
    this.activate(this.row(pid));
    return { ref: { id: diagram.id, benchId: target.id, projectId: pid } };
  }

  private onBenchAgent(pid: string, bid: string, a: AgentInfo) {
    if (a.status === "done" || a.status === "error" || a.status === "stopped") this.live(pid).streams.delete(`agent:${a.id}`);
    if (a.status === "done" && a.output) this.benchOutputDiagrams(pid, bid, a);
    // descoberta em fases: o texto final do agente (parecer do verificador, resumo do autor) decide o próximo passo
    if (a.status === "done") this.live(pid).saidas.set(bid, a.output ?? "");
    const b = this.bench(pid, bid);
    const def = this.defOf(b);
    const found = def?.agentes.findIndex((x) => a.name.endsWith(`· ${x.id}`)) ?? -1;
    const idx = Math.max(0, found);
    const role = found >= 0 ? def?.agentes[found]?.papel : undefined;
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
    const ag: BenchAgent = { id: a.id, color: COLORS[idx % COLORS.length], state, task, ...(role ? { role } : {}) };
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
    const live = this.live(pid);
    const antes = live.antes.get(bid);
    live.antes.delete(bid);
    const writes = live.writes.get(bid) ?? 0;
    const snap = await createSnapshot(this.dirOf(r), `depois: bancada ${bid} (${run.status})`);
    // terminou "done" sem gravar nada (nenhuma gravação e a pasta igual ao snapshot de antes): não é "código entregue"
    const igual = run.status === "done" && antes && snap.ok ? await sameTree(this.dirOf(r), antes, snap.id) : undefined;
    const semAlteracoes = run.status === "done" && writes === 0 && igual !== false;
    const b = this.bench(pid, bid);
    if (snap.ok) b.snapshots = [...b.snapshots, { id: snap.id, label: snap.label, at: this.now() }].slice(-20);
    b.lastRun = {
      id: run.id,
      status: run.status,
      ...(semAlteracoes ? { reason: "concluída sem alterações" } : run.stopReason ? { reason: run.stopReason } : {}),
      ...(run.endedAt ? { endedAt: run.endedAt } : {}),
    };
    const def = this.defOf(b);
    if (def && temFases(def) && b.fase?.passo) {
      // descoberta em fases: o passo acabou; o próximo é outro passo, o cartão da fase, a resposta do usuário ou parar
      delete b.semAlteracoes;
      // a pergunta já foi respondida antes deste fim terminar: o próximo passo está na fila (encadear); nada de voltar a esperar
      if (live.proximo.has(bid) && b.fase.passo.perguntou && run.status === "done") {
        b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" ? { ...a, state: "done", task: "Passando para o próximo passo" } : a));
        this.saveBench(pid, b);
        this.touch(pid);
        return;
      }
      const passo = b.fase.passo;
      if (run.status === "done") { delete passo.interrompido; delete passo.retomadas; }   // entregou: a nota de continuação não vale mais
      if (run.status !== "done" && !passo.perguntou && !passo.concluiu) {
        // parou antes de entregar: a próxima execução deste passo continua de onde esta parou (os arquivos ficaram)
        passo.interrompido = run.stopReason || "parou antes de entregar";
        if (parouPorTurnos(run.stopReason) && (passo.retomadas ?? 0) < MAX_RETOMADAS) {
          // limite de turnos no meio do trabalho: o app continua sozinho uma vez, em vez de deixar a bancada parada
          passo.retomadas = (passo.retomadas ?? 0) + 1;
          live.saidas.delete(bid);
          b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" ? { ...a, state: "done", task: "Continuando de onde parou" } : a));
          this.saveBench(pid, b);
          this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, ts: this.now(), t: `O agente ${passo.agente} da bancada chegou ao limite de turnos antes de entregar. Continuando de onde parou: o que já foi feito fica.` });
          this.encadear(pid, bid, { ...passo });
          this.touch(pid);
          return;
        }
      }
      const d = this.depoisDoPassoDaFase(pid, bid, def, b, run);
      const espera = d.acao === "esperar" || d.acao === "cartao";
      if (!espera) delete b.pending;
      b.state = d.acao === "parar" ? "idle" : d.acao === "rodar" ? "running" : "waiting";
      const task = d.acao === "parar" ? "Parado" : d.acao === "rodar" ? "Passando para o próximo passo" : "Aguardando sua resposta";
      b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" || a.state === "done" ? { ...a, state: d.acao === "rodar" ? "done" : espera ? "waiting" : "idle", task } : a));
      this.saveBench(pid, b);
      if (d.acao === "cartao") this.cartaoDaFase(pid, bid, def, d.fase, d.resumo, d.parecer);
      if (d.acao === "rodar") this.encadear(pid, bid, d.passo);
      this.touch(pid);
      return;
    }
    delete b.pending;
    if (semAlteracoes) b.semAlteracoes = true;
    else delete b.semAlteracoes;
    if (run.status === "done") {
      b.state = "done";
      b.steps = b.steps.map((s) => ({ ...s, done: true }));
    } else b.state = "idle";
    if (run.status === "done") queueMicrotask(() => this.avisarChefe(pid, bid, semAlteracoes ? "Ela terminou sem gravar arquivos." : ""));
    const fim = run.status === "done" ? (semAlteracoes ? "Concluído sem alterações" : "Concluído") : "Parado";
    b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" ? { ...a, state: run.status === "done" ? "done" : "idle", task: fim } : a.state === "done" && semAlteracoes ? { ...a, task: fim } : a));
    this.saveBench(pid, b);
    if (semAlteracoes)
      this.saveMessage(pid, {
        id: randomUUID(),
        from: "ai",
        system: true,
        bench: bid,
        t: `${b.name} terminou sem gravar nenhum arquivo (concluída sem alterações). Confira se o papel do agente tem ferramentas de escrita ligadas (Configurações > Ferramentas) e se o pedido pedia mudanças.`,
        ts: this.now(),
      });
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

  /** Mensagem no chat do projeto: o chefe do projeto responde ou abre o workflow na pasta do projeto. */
  send(pid: string, text: unknown, bench?: unknown, tier?: unknown, anexos?: unknown) {
    this.checkCap(this.active(pid));
    const ax = this.anexosDaMensagem(pid, anexos);
    if (typeof text !== "string" || !text.trim()) throw new ProjectError("informe o texto da mensagem (text)");
    if (tier !== undefined && tier !== null && tier !== "light" && tier !== "medium" && tier !== "heavy") throw new ProjectError("tier precisa ser light, medium ou heavy");
    if (text.length > MAX_MESSAGE) throw new ProjectError(`mensagem longa demais (máximo ${MAX_MESSAGE} caracteres)`, 413);
    // restauração em andamento reescreve a pasta inteira: o chat (que pode gravar) espera
    if (this.lives.get(pid)?.restoring) throw new ProjectError("restaurando um snapshot do projeto: tente de novo em instantes", 409);
    this.closeMenus(pid);
    if (bench !== undefined && bench !== null) {
      // bancada aberta na tela (getContext().benchId do chat do projeto): vai no contexto do chefe e recebe os diagramas do chat
      if (typeof bench !== "string") throw new ProjectError("bench precisa ser o id da bancada");
      this.bench(pid, bench);
      this.live(pid).focus = bench;
    }
    this.live(pid).avisos = 0;
    const r = this.chat(pid).send(text, (tier ?? undefined) as "light" | "medium" | "heavy" | undefined, ax);
    return { ok: true, ...(r.queued ? { queued: true, position: r.position } : {}) };
  }

  /** Imagens coladas na mensagem: caminhos em referencias/ (enviados antes por /asset), lidos para o chefe ver. */
  private anexosDaMensagem(pid: string, anexos: unknown) {
    if (anexos === undefined || anexos === null) return undefined;
    if (!Array.isArray(anexos) || anexos.some((x) => typeof x !== "string")) throw new ProjectError("anexos precisa ser uma lista de caminhos");
    const caminhos = [...new Set((anexos as string[]).map((x) => x.replace(/\\/g, "/").trim()).filter(Boolean))];
    if (!caminhos.length) return undefined;
    if (caminhos.length > ANEXOS_POR_MENSAGEM) throw new ProjectError(`no máximo ${ANEXOS_POR_MENSAGEM} imagens por mensagem`);
    if (caminhos.some((x) => !/^referencias\/[^/]+$/.test(x) || x.includes(".."))) throw new ProjectError("anexos precisam estar em referencias/ (envie as imagens antes)");
    const dir = this.dirOf(this.row(pid));
    const images: { data: string; mimeType: string }[] = [];
    for (const c of caminhos) {
      try {
        const i = lerImagem(dir, c);
        images.push({ data: i.data, mimeType: i.mime });
      } catch (err) {
        // grande demais para o modelo: o caminho segue no texto e a bancada ainda pode abrir
        if (!(err instanceof ProjectFileError) || (err as ProjectFileError).status !== 413) throw new ProjectError(`não consegui ler ${c}: ${(err as Error).message}`);
      }
    }
    return { caminhos, images };
  }

  /**
   * Resposta a uma pergunta (`opts` + Confirmar). Com `messageId` (ou só `bench`, ou a última pergunta aberta):
   * aprovação do plano → Aprovar/Rejeitar no núcleo; permissão → Permitir/Negar; menu → envia o pedido escolhido.
   * Sem pergunta aberta, `bench` + `q` + `answer` só registra a decisão na bancada.
   */
  decide(pid: string, body: { messageId?: unknown; bench?: unknown; answer?: unknown; q?: unknown; texto?: unknown; anexos?: unknown }) {
    const r = this.active(pid);
    // descoberta em fases: várias opções (lista), resposta livre (texto) e imagens anexadas (caminhos em referencias/)
    const escolhas = (Array.isArray(body.answer) ? body.answer : [body.answer]).filter((x) => typeof x === "string" && x.trim()).map((x) => (x as string).trim());
    const texto = typeof body.texto === "string" ? body.texto.trim() : "";
    if (body.texto !== undefined && typeof body.texto !== "string") throw new ProjectError("texto precisa ser texto");
    if (texto.length > LIMITE_TEXTO_LIVRE) throw new ProjectError(`resposta longa demais (máximo ${LIMITE_TEXTO_LIVRE} caracteres)`);
    if (body.anexos !== undefined && (!Array.isArray(body.anexos) || body.anexos.some((x) => typeof x !== "string"))) throw new ProjectError("anexos precisa ser uma lista de caminhos");
    const anexos = ((body.anexos as string[] | undefined) ?? []).map((x) => x.replace(/\\/g, "/").trim()).filter(Boolean);
    if (anexos.some((x) => !/^referencias\/[^/]+$/.test(x) || x.includes(".."))) throw new ProjectError("anexos precisam estar em referencias/ (envie as imagens antes)");
    if (body.messageId !== undefined && typeof body.messageId === "string") {
      const q = this.o.projects.getMessage(pid, body.messageId);
      if (q?.ask && !q.ask.picked && (q.ask.kind === "question" || q.ask.kind === "phase") && q.ask.bench && this.defOf(this.bench(pid, q.ask.bench))?.fases?.length) {
        if (!escolhas.length && !(texto && q.ask.livre) && !(anexos.length && q.ask.anexos)) throw new ProjectError(q.ask.livre ? "escolha uma opção ou escreva a resposta" : "escolha uma opção");
        if (escolhas.length > 1 && !q.ask.multipla) throw new ProjectError("essa pergunta aceita uma opção só");
        const fora = escolhas.filter((x) => !q.ask!.opts.includes(x));
        if (fora.length) throw new ProjectError(`resposta fora das opções: ${q.ask.opts.join(", ")}`);
        if (texto && !q.ask.livre) throw new ProjectError("essa pergunta não aceita resposta livre");
        if (anexos.length && !q.ask.anexos) throw new ProjectError("essa pergunta não aceita imagens");
        return this.decidirDescoberta(pid, q, escolhas, texto, anexos);
      }
    }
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
    if ((ask.kind === "question" || ask.kind === "phase") && ask.bench && this.defOf(this.bench(pid, ask.bench))?.fases?.length) {
      if (!ask.opts.includes(answer)) throw new ProjectError(`resposta fora das opções: ${ask.opts.join(", ")}`);
      return this.decidirDescoberta(pid, m, [answer], texto, anexos);
    }
    if (!ask.opts.includes(answer)) throw new ProjectError(`resposta fora das opções: ${ask.opts.join(", ")}`);
    if (ask.kind === "proposal") return this.config.decidirCartao(pid, ask.ref ?? "", answer, { explicita: !!body.messageId });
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
  async startBench(pid: string, bid: string, task?: unknown, opts: { passo?: Passo; peloChefe?: boolean } = {}) {
    const r = this.active(pid);
    const b0 = this.bench(pid, bid);
    if (task !== undefined && (typeof task !== "string" || task.length > MAX_MESSAGE)) throw new ProjectError(`task precisa ser texto de até ${MAX_MESSAGE} caracteres`);
    if (!b0.definida) throw new ProjectError(`a bancada ${b0.name} ainda não tem definição na biblioteca (bancadas/)`, 409);
    const def = this.defOf(b0);
    if (!def) throw new ProjectError(`a definição da bancada ${b0.name} não está mais na biblioteca`, 409);
    const fases = temFases(def);
    const encadeado = !!opts.passo && b0.state === "running" && !this.lives.get(pid)?.benches.get(bid)?.session.isBusy;
    if (fases && b0.state === "waiting" && !opts.passo) throw new ProjectError(`${b0.name} está esperando a sua resposta no cartão do chat`, 409);
    if ((b0.state === "running" || b0.state === "waiting") && !encadeado) throw new ProjectError("essa bancada já está rodando", 409);
    if (this.lives.get(pid)?.restoring) throw new ProjectError("restaurando um snapshot do projeto: tente de novo em instantes", 409);
    this.checkCap(r);
    const dir = this.dirOf(r);
    if (!existsSync(dir)) throw new ProjectError("pasta do projeto ausente: ela foi apagada ou movida", 409);
    const principal = def.agentes.find((a) => a.principal)!;
    // descoberta em fases: o passo da vez (pode não rodar agora: cartão da fase ou escolha do modelo do verificador)
    let passo: Passo | null = null;
    if (fases) {
      passo = this.prepararPasso(pid, bid, def, opts.passo);
      if (!passo) {
        this.touch(pid);
        return { ok: true, bench: benchView(this.bench(pid, bid)), waiting: true };
      }
    }
    const b = this.bench(pid, bid);

    // marca antes de esperar o snapshot: dois pedidos seguidos não começam duas execuções
    const prev = { state: b.state, agents: b.agents, steps: b.steps };
    b.state = "running";
    b.agents = [{ id: `${bid}-inicial`, color: COLORS[0], state: "working", task: passo ? `Começando: ${faseDe(def, passo.fase)?.nome ?? passo.fase}${passo.tipo === "verificar" ? " (verificação)" : ""}` : "Começando" }];
    // execução nova: o progresso recomeça (na descoberta em fases o progresso é o das fases)
    b.steps = fases ? passosDaBancada(def, b.fase!) : def.etapas.map((t) => ({ t, done: false }));
    b.versao = def.versao;
    // quem iniciou: o chefe (segue sozinho no fim) ou o usuário (Iniciar); os passos encadeados mantêm o que estava
    if (!opts.passo) {
      if (opts.peloChefe) b.peloChefe = true;
      else delete b.peloChefe;
    }
    delete b.semAlteracoes;
    delete b.restaurado;
    this.saveBench(pid, b);
    this.activate(r);
    this.closeMenus(pid);
    this.touch(pid);
    // "iniciando": o Parar (e o arquivar) durante o snapshot cancela o início
    const live = this.live(pid);
    const ticket = { cancelled: false };
    live.starting.set(bid, ticket);
    const undo = (msg: string, status = 409): never => {
      const cur = this.o.projects.benches(pid).find((x) => x.id === bid);
      if (cur) {
        cur.state = prev.state;
        cur.agents = prev.agents;
        cur.steps = prev.steps;
        this.saveBench(pid, cur);
      }
      this.touch(pid);
      throw new ProjectError(msg, status);
    };

    let snap: Awaited<ReturnType<typeof createSnapshot>>;
    try {
      ensureGitignore(dir);
      snap = await createSnapshot(dir, `antes: bancada ${bid}`);
    } catch {
      live.starting.delete(bid);
      return undo("pasta do projeto ausente: ela foi apagada ou movida");
    } finally {
      if (live.starting.get(bid) === ticket) live.starting.delete(bid);
    }
    // o mundo pode ter mudado durante o snapshot: Parar, arquivar ou restaurar
    const now = this.o.projects.getProject(pid);
    if (ticket.cancelled || !now || now.archived) return undo(now?.archived ? "projeto arquivado durante o início: a bancada não começou" : "parado antes de começar: a bancada não começou");
    if (live.restoring) return undo("restaurando um snapshot do projeto: tente de novo em instantes");
    if (!existsSync(dir)) return undo("pasta do projeto ausente: ela foi apagada ou movida");
    const extra = typeof task === "string" ? task.trim() : "";
    const text = passo ? this.pedidoDaFase(r, def, this.bench(pid, bid), passo, extra) : benchTask(r, def, b, extra);
    let ok = false;
    try {
      ok = this.benchSession(pid, bid, def, passo?.agente).startTask(text);
    } catch (e) {
      ok = false;
      this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, t: `Não consegui iniciar ${b.name}: ${e instanceof Error ? e.message : String(e)}`, ts: this.now() });
    }
    const cur = this.bench(pid, bid);
    if (snap.ok) cur.snapshots = [...cur.snapshots, { id: snap.id, label: snap.label, at: this.now() }].slice(-20);
    if (snap.ok) live.antes.set(bid, snap.id);
    else live.antes.delete(bid);
    if (!ok) {
      cur.state = prev.state;
      cur.agents = [];
      cur.steps = prev.steps;
      this.saveBench(pid, cur);
      this.touch(pid);
      throw new ProjectError("não consegui iniciar a bancada (a sessão dela está ocupada)", 409);
    }
    this.saveBench(pid, cur);
    return { ok: true, bench: benchView(cur), agent: passo?.agente ?? principal.id, ...(snap.ok ? { snapshot: snap.id } : { snapshotError: "snapshot indisponível (git ausente?)" }) };
  }

  /**
   * Restaura a pasta do projeto para um snapshot da bancada (`src/workbench/git-snapshot.ts`). O snapshot é da pasta
   * inteira, então nada do projeto pode estar rodando (chat ou qualquer bancada): 409. Antes de restaurar tira um
   * snapshot "antes de restaurar" (dá para desfazer a restauração com ele).
   */
  async restoreBench(pid: string, bid: string, snapshotId: unknown) {
    const r = this.active(pid);
    const b = this.bench(pid, bid);
    if (typeof snapshotId !== "string" || !snapshotId.trim()) throw new ProjectError("informe o snapshot (snapshotId)");
    const snap = b.snapshots.find((s) => s.id === snapshotId.trim());
    if (!snap) throw new ProjectError("snapshot não encontrado nesta bancada", 404);
    if (b.state === "running" || b.state === "waiting") throw new ProjectError("essa bancada está rodando: pare antes de restaurar", 409);
    const live = this.lives.get(pid);
    const busy = this.o.projects.benches(pid).some((x) => x.state === "running" || x.state === "waiting") || live?.chat?.session.isBusy;
    if (busy) throw new ProjectError("há trabalho rodando no projeto: pare antes de restaurar (o snapshot vale para a pasta inteira)", 409);
    if (live?.restoring) throw new ProjectError("já existe uma restauração em andamento", 409);
    const l = this.live(pid);
    l.restoring = true;
    try {
      const dir = this.dirOf(r);
      const backup = await createSnapshot(dir, `antes de restaurar: ${snap.label}`);
      const res = await restoreSnapshot(dir, snap.id);
      if (!res.ok) throw new ProjectError("não consegui restaurar o snapshot", 500);
      ensureGitignore(dir);
      // o disco voltou: arquivos de cada bancada = os que ainda existem; a bancada restaurada deixa de estar concluída
      for (const x of this.o.projects.benches(pid)) {
        const files = x.files.filter((f) => existsSync(join(dir, f)));
        if (x.id === bid || files.length !== x.files.length) {
          x.files = files;
          if (x.id !== bid) this.saveBench(pid, x);
        }
      }
      const cur = this.bench(pid, bid);
      if (backup.ok) cur.snapshots = [...cur.snapshots, { id: backup.id, label: backup.label, at: this.now() }].slice(-20);
      cur.files = cur.files.filter((f) => existsSync(join(dir, f)));
      if (cur.state === "done") cur.state = "idle";
      cur.steps = cur.steps.map((s) => ({ ...s, done: false }));
      cur.agents = [];
      delete cur.semAlteracoes;
      cur.restaurado = { id: snap.id, label: snap.label, at: this.now() };
      this.saveBench(pid, cur);
      this.saveMessage(pid, {
        id: randomUUID(),
        from: "ai",
        system: true,
        bench: bid,
        t: `Restaurei a pasta do projeto para “${snap.label}” (${res.restored} arquivos; ${res.removed} removidos).${backup.ok ? " O estado anterior ficou guardado em “" + backup.label + "”." : ""}`,
        ts: this.now(),
      });
      this.touch(pid, true);
      return { ok: true, restored: res.restored, removed: res.removed, ...(backup.ok ? { backup: backup.id } : {}), bench: benchView(cur) };
    } finally {
      l.restoring = false;
    }
  }

  /** Parar tudo do projeto: chat e bancadas (o núcleo aborta chamadas, mata o bash e nega permissões abertas). */
  stop(pid: string) {
    this.row(pid);
    const live = this.lives.get(pid);
    let discarded = 0;
    for (const t of live?.starting.values() ?? []) t.cancelled = true; // bancada ainda no snapshot de antes: não começa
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
    const g = this.o.store.getSession(GLOBAL_SESSION_ID);
    const global = r6(g ? g.runsUsd + g.chatUsd : 0);
    return { total: r6(projects.reduce((s, p) => s + p.total, 0) + nucleo + global), nucleo, global, projects };
  }

  // ---------------------------------------------------------------- chefe do projeto: resumo de estado

  /**
   * Resumo de estado do projeto, mantido pelo núcleo e montado na hora a partir do que já está guardado (bancadas,
   * etapas, decisões, perguntas abertas, custo real, última execução de cada bancada). Não chama modelo. Vai no
   * contexto do chefe e é o que o chat global consulta (GET /api/projects/:id/resumo).
   */
  resumo(pid: string): ResumoEstado {
    const r = this.row(pid);
    const benches = this.o.projects.benches(pid);
    const status = this.status(r, benches);
    const msgs = this.o.projects.messages(pid, 300);
    const pendencias: ResumoEstado["pendencias"] = msgs
      .filter((m) => m.ask && !m.ask.picked)
      .map((m) => ({ q: m.ask!.q, opts: m.ask!.opts, tipo: m.ask!.kind, ...(m.ask!.bench ? { bancada: m.ask!.bench } : {}) }));
    for (const b of benches) if (b.pending && !pendencias.some((p) => p.bancada === b.id && p.q === b.pending!.q)) pendencias.push({ q: b.pending.q, opts: b.pending.opts, tipo: b.pending.kind, bancada: b.id });
    const decisoes = [...r.decisions.map((d) => ({ ...d })), ...benches.flatMap((b) => b.decisions.map((d) => ({ ...d, bancada: b.id })))].sort((a, b) => a.at - b.at).slice(-8);
    const ultimasExecucoes = benches
      .filter((b) => b.lastRun)
      .map((b) => ({ bancada: b.name, status: b.lastRun!.status, ...(b.lastRun!.reason ? { motivo: b.lastRun!.reason } : {}), ...(b.lastRun!.endedAt ? { fim: b.lastRun!.endedAt } : {}) }))
      .sort((a, b) => (b.fim ?? 0) - (a.fim ?? 0))
      .slice(0, 5);
    const base: Omit<ResumoEstado, "texto"> = {
      projeto: { id: r.id, nome: r.name, tipo: r.kind, status, arquivado: r.archived, resumo: r.summary },
      chefe: { nome: nomeDoChefe(r.name), ...(r.chefe?.instrucoes ? { instrucoes: r.chefe.instrucoes } : {}) },
      etapas: this.steps(r, benches, status),
      bancadas: benches.map((b) => ({
        id: b.id,
        nome: b.name,
        estado: b.state,
        progresso: progress(b),
        definida: b.definida,
        agentesTrabalhando: b.agents.filter((a) => a.state === "working").length,
        ...(b.pending ? { pendente: b.pending.q } : {}),
        ...(b.lastRun ? { ultimaExecucao: { status: b.lastRun.status, ...(b.lastRun.reason ? { motivo: b.lastRun.reason } : {}), ...(b.lastRun.endedAt ? { fim: b.lastRun.endedAt } : {}) } } : {}),
      })),
      decisoes,
      pendencias,
      custo: this.cost(r, benches),
      ultimasExecucoes,
      ocupado: !!this.lives.get(pid)?.chat?.session.isBusy,
      atualizadoEm: this.now(),
    };
    return { ...base, texto: textoDoResumo(base) };
  }

  /** Cartão curto de cada projeto para o chat global (estado, bancadas, pendências, custo). */
  cartao(): CartaoProjeto[] {
    return this.o.projects.listProjects().map((r) => {
      const benches = this.o.projects.benches(r.id);
      const abertas = this.o.projects.messages(r.id, 300).filter((m) => m.ask && !m.ask.picked).length;
      return {
        id: r.id,
        nome: r.name,
        status: this.status(r, benches),
        arquivado: r.archived,
        chefe: nomeDoChefe(r.name),
        bancadas: benches.length,
        rodando: benches.filter((b) => b.state === "running").length,
        pendencias: Math.max(abertas, benches.filter((b) => b.state === "waiting").length),
        custo: this.cost(r, benches).total,
      };
    });
  }

  // ---------------------------------------------------------------- anexar bancada da biblioteca

  /**
   * Anexa uma bancada da biblioteca a um projeto existente (POST /api/projects/:id/benches { id }). A definição precisa
   * existir e servir ao tipo do projeto (`tipos` da definição); a instância usa o id da definição e começa parada.
   */
  addBench(pid: string, body: { id?: unknown }) {
    const r = this.active(pid);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id) throw new ProjectError("informe o id da bancada da biblioteca (id)");
    const def = this.def(id);
    if (!def) throw new ProjectError(`a bancada ${id} não está na biblioteca`, 404);
    if (!def.tipos.includes(r.kind)) throw new ProjectError(`a bancada ${def.nome} não serve a projetos do tipo ${r.kind} (serve a: ${def.tipos.join(", ") || "nenhum tipo"})`, 422);
    const benches = this.o.projects.benches(pid);
    if (benches.some((b) => b.id === id || (b.def ?? b.id) === id)) throw new ProjectError(`o projeto já tem a bancada ${def.nome}`, 409);
    const b: BenchRow = {
      id,
      name: def.nome,
      short: def.nomeCurto,
      icon: def.icone,
      definida: true,
      versao: def.versao,
      state: "idle",
      steps: def.etapas.map((t) => ({ t, done: false })),
      agents: [],
      decisions: [],
      files: [],
      diagrams: [],
      snapshots: [],
    };
    this.o.projects.saveBench(pid, benches.length, b);
    this.emit(pid, { type: "bench", bench: benchView(b) });
    this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: id, t: `Bancada ${def.nome} adicionada ao projeto.`, ts: this.now() });
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    this.touch(pid, true);
    return { ok: true, bench: benchView(b), project: this.view(pid) };
  }

  /**
   * Tira uma bancada do projeto (DELETE /api/projects/:id/benches/:bid). Só com a bancada parada: rodando ou esperando
   * resposta, 409. Os arquivos que ela gravou ficam na pasta do projeto; a definição na biblioteca não muda.
   */
  removeBench(pid: string, bid: string) {
    const r = this.active(pid);
    const b = this.o.projects.benches(pid).find((x) => x.id === bid);
    if (!b) throw new ProjectError("bancada não encontrada neste projeto", 404);
    if (b.state === "running" || b.state === "waiting") throw new ProjectError(`a bancada ${b.name} está ${b.state === "running" ? "rodando" : "esperando resposta"}: pare ou responda antes de tirar`, 409);
    this.o.projects.deleteBench(pid, bid);
    this.lives.get(pid)?.benches.delete(bid);
    this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, t: `Bancada ${b.name} tirada do projeto. Os arquivos que ela gravou continuam na pasta.`, ts: this.now() });
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    this.touch(pid, true);
    return { ok: true, removed: bid, project: this.view(pid) };
  }

  /** Para todas as sessões (ao fechar o servidor). */
  close() {
    for (const live of this.lives.values()) for (const h of [live.chat, ...live.benches.values()]) h?.off();
    this.lives.clear();
    this.listeners.clear();
  }
}

// ---------------------------------------------------------------- auxiliares

/** Teto do quadro gravado (o corpo do PUT tem o mesmo limite). */
export const BOARD_MAX_CHARS = 5 * 1024 * 1024;
const ASSET_MAX_BYTES = 20 * 1024 * 1024;
const ASSET_MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp" };

/** Forma de cima do quadro do BoardApp (`{ v: 1, n, pan, z, items, folders, objs }`). Devolve o motivo ou null. */
export function boardShapeError(b: unknown): string | null {
  const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!obj(b)) return "precisa ser um objeto";
  if (b.v !== 1) return "versão desconhecida (v precisa ser 1)";
  if (!obj(b.n)) return "falta n (contadores)";
  if (!obj(b.pan) || !num(b.pan.x) || !num(b.pan.y)) return "pan precisa ter x e y numéricos";
  if (!num(b.z) || (b.z as number) <= 0) return "z precisa ser um número positivo";
  for (const k of ["items", "folders", "objs"] as const) if (!Array.isArray(b[k])) return `${k} precisa ser uma lista`;
  const okItem = (q: unknown) => obj(q) && typeof q.id === "string" && typeof q.kind === "string" && obj(q.spec) && num(q.x) && num(q.y);
  if (!(b.items as unknown[]).every(okItem)) return "item sem id, kind, spec, x ou y";
  if (!(b.folders as unknown[]).every((f) => obj(f) && typeof f.id === "string" && Array.isArray(f.items) && f.items.every(okItem))) return "pasta sem id ou com itens inválidos";
  if (!(b.objs as unknown[]).every(obj)) return "traço inválido";
  return null;
}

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
    ...(b.semAlteracoes ? { semAlteracoes: true } : {}),
    ...(b.restaurado ? { restaurado: b.restaurado } : {}),
    ...(b.fase
      ? {
          fase: {
            atual: b.fase.atual,
            nome: b.fase.atualNome ?? "",
            aprovadas: b.fase.aprovadas,
            ...(b.fase.puladas?.length ? { puladas: b.fase.puladas } : {}),
            ...(b.fase.passo ? { passo: { tipo: b.fase.passo.tipo, agente: b.fase.passo.agente, rodada: b.fase.passo.rodada, ...(b.fase.passo.tarefa ? { tarefa: b.fase.tarefas?.find((t) => t.id === b.fase!.passo!.tarefa)?.titulo ?? b.fase.passo.tarefa } : {}) } } : {}),
            ...(b.fase.modelos ? { modelos: b.fase.modelos } : {}),
          },
        }
      : {}),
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

/**
 * Workflow de uma bancada: um nó com ferramentas, o agente principal, `writePaths` = `gravarEm`. `ajuste` vem da
 * configuração do usuário (src/ajustes): as ferramentas que sobram para o papel e as skills efetivas do agente.
 */
export function benchWorkflow(def: BancadaDef, ajuste?: AjusteBancada | { ferramentas?: ToolName[]; prompt?: PromptOpts }, agenteId?: string): WorkflowDef {
  const a = (agenteId && def.agentes.find((x) => x.id === agenteId)) || def.agentes.find((x) => x.principal)!;
  // descoberta em fases: designer, infra e verificador não programam; "teste antes de parar" devolveria o turno à toa
  const semTeste = temFases(def) && a.papel !== "implementador";
  const aj = (ajuste ?? {}) as AjusteBancada;
  const regra = aj.regra ? `\n\nAntes de encerrar (verificador da bancada): ${aj.regra}` : "";
  // o system do nó passa pelo motor de modelos ({{...}}): chaves duplas da definição viram texto
  const base = toolsOf(a.ferramentas);
  const tools = !ajuste?.ferramentas || ajuste.ferramentas.length === base.length ? a.ferramentas : ajuste.ferramentas.length ? ajuste.ferramentas : undefined;
  const grava = tools !== undefined && toolsOf(tools).some((t) => t === "write_file" || t === "edit_file");
  // artefatos HTML (src/projects/artefatos.ts): quem grava pode escrever em artefatos/** e chamar apresentar_artefato
  const system = `${promptDoAgente(def, a.id, ajuste?.prompt)}${regra}\n\n${DIAGRAM_HELP}${grava ? `\n\n${ARTEFATO_HELP_FERRAMENTA}` : ""}`.replace(/\{\{/g, "{ {").replace(/\}\}/g, "} }");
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
        ...(tools !== undefined ? { tools } : {}),
        ...(a.gravarEm && grava ? { writePaths: a.gravarEm.includes("artefatos/**") ? a.gravarEm : [...a.gravarEm, "artefatos/**"] } : {}),
        ...(tools !== undefined && aj.check ? { check: aj.check } : {}),
        ...(aj.perfil || semTeste ? { perfil: { ...(aj.perfil ?? {}), ...(semTeste ? { verifyBeforeStop: 0 } : {}) } } : {}),
        ...(aj.descricoes ? { descricoes: aj.descricoes } : {}),
        ...(temFases(def) ? { maxTurns: a.papel === "verificador" ? TURNOS_VERIFICADOR : TURNOS_AUTOR } : {}),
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
    `Bancada ${b.name ?? def.nome} do projeto “${r.name}” (${KIND_TXT[r.kind]}).`,
    r.summary ? `Resumo do projeto: ${r.summary}` : "",
    `Etapas da bancada:\n${def.etapas.map((e, i) => `${i + 1}. ${e}`).join("\n")}`,
    dec.length ? `Decisões já tomadas:\n${dec.join("\n")}` : "",
    `Pedido: ${extra || "execute as etapas da bancada, na ordem."}`,
    a.gravarEm ? `Grave só nos caminhos permitidos: ${a.gravarEm.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const semAcentos = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Opções do cartão que a resposta do usuário (repassada pelo chefe) escolhe: a `resposta` exata, se veio; senão, as
 * opções citadas no texto como palavra inteira ("pouco, pode seguir" → "Pouco"). Uma só, a não ser em pergunta múltipla.
 */
export function opcoesDaResposta(opts: string[], multipla: boolean, resposta?: string, pedido?: string): string[] {
  if (resposta) {
    const r = resposta.split(/\s*;\s*/).map((x) => opts.find((o) => semAcentos(o) === semAcentos(x))).filter((x): x is string => !!x);
    if (r.length) return multipla ? [...new Set(r)] : [r[0]];
  }
  const t = semAcentos(pedido ?? "");
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const hits = opts.filter((o) => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(semAcentos(o))}($|[^\\p{L}\\p{N}])`, "u").test(t));
  return multipla ? hits : hits.length === 1 ? hits : [];
}
