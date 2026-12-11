import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { PermissionMode } from "../core/types.js";
import type { Falha } from "../core/falhas.js";
import type { TipoProjeto } from "../workbench/bancada.js";
import type { EstadoFases } from "./fases.js";

/**
 * Persistência dos projetos (tabelas `projects`, `project_benches`, `project_messages`, `project_events`) no mesmo
 * arquivo SQLite do `Store` do núcleo (conexão própria; WAL deixa as duas conviverem). Os gastos reais ficam nas
 * sessões do `Store` (`projeto:<id>:chat`, `projeto:<id>:bancada:<bid>`); aqui fica o que é do projeto.
 */

export type ProjectStatus = "draft" | "running" | "waiting" | "done" | "archived";
export type BenchState = "idle" | "running" | "waiting" | "done";

export interface ProjectRow {
  id: string;
  slug: string;
  name: string;
  kind: TipoProjeto;
  /** estado gravado: `draft` até a primeira atividade, depois `running` (o resto é derivado ao montar a visão) */
  status: ProjectStatus;
  summary: string;
  createdAt: number;
  updatedAt: number;
  archived: boolean;
  permissionMode: PermissionMode;
  /** decisões que não são de uma bancada (ex.: aprovação do plano no chat do projeto) */
  decisions: { q: string; a: string; at: number }[];
  /** caracteres lidos por read_file e devolvidos pelas outras ferramentas (estimativa de contexto) */
  filesChars: number;
  toolsChars: number;
  /** chefe do projeto: instruções do usuário somadas ao prompt padrão do chefe (src/projects/chefe.ts) */
  chefe?: { instrucoes?: string };
  /**
   * Técnicas e skills aprovadas com escopo `projeto` (propostas dos agentes): valem só para as bancadas DESTE projeto.
   * Ficam aqui, não na definição da bancada (que é compartilhada com outros projetos).
   */
  extras?: { tecnicas?: string[]; skills?: string[] };
}

/** Pergunta aberta: aprovação do plano, permissão de ferramenta, menu de próximos passos ou pergunta simples. */
export interface Ask {
  q: string;
  opts: string[];
  picked: string | null;
  /** proposal = cartão Aprovar/Editar/Recusar de uma proposta de agente (`ref` = id da proposta; src/projects/propostas.ts) */
  kind: "menu" | "approval" | "permission" | "question" | "proposal" | "relay" | "phase";
  bench?: string;
  /** a bancada está parada esperando esta resposta */
  pending?: boolean;
  /** id do pedido de permissão (kind permission) ou `<runId>|<stepId>` da aprovação */
  ref?: string;
  /** menu: texto enviado ao chat para cada opção */
  runs?: string[];
  /** relay (chat global): projeto e texto que vão para o chefe do projeto se o usuário confirmar */
  relay?: { projeto: string; texto: string };
  /** question/phase (descoberta em fases, src/projects/fases.ts): aceita resposta livre (campo de texto) */
  livre?: boolean;
  /** question: o usuário pode escolher várias opções */
  multipla?: boolean;
  /** question: o usuário pode anexar imagens (vão para referencias/ na pasta do projeto) */
  anexos?: boolean;
  /** a opção que o agente recomenda (o front destaca) */
  recomendada?: string;
  /** phase: id da fase entregue (cartão Aprovar e seguir / Pedir ajuste) */
  fase?: string;
  /** phase: resumo da entrega; parecer do verificador de design */
  resumo?: string;
  parecer?: string;
  /** question: escolha do modelo de um agente (id do agente) — a resposta é o id do modelo */
  modeloPara?: string;
  /** resposta livre dada pelo usuário (texto e imagens anexadas) */
  texto?: string;
  anexados?: string[];
}

export interface ProjectMessage {
  id: string;
  from: "me" | "ai";
  t: string;
  ts: number;
  /** bancada que falou (mensagens da execução de uma bancada) */
  bench?: string;
  /** aviso do sistema (erro, modo de permissão), não uma resposta do modelo */
  system?: boolean;
  /** mensagem do usuário esperando na fila (o chat estava ocupado) / descartada pelo Parar */
  queued?: boolean;
  discarded?: boolean;
  ask?: Ask;
  /** diagrama apresentado nesta mensagem (o front mostra o cartão "Ver diagrama"); `diagrams` quando há mais de um */
  diagram?: DiagramRef;
  diagrams?: DiagramRef[];
  /** artefato HTML apresentado nesta mensagem (cartão "Ver artefato"; src/projects/artefatos.ts) */
  artefato?: { id: string; projectId: string; titulo: string; versao: number; benchId?: string; chars?: number };
  /** a execução parou por erro ou limite: título, causa, o que fazer e link (src/core/falhas.ts) */
  falha?: Falha;
  /** imagens que o usuário colou na mensagem (caminhos em referencias/) */
  anexos?: string[];
}

export interface DiagramRef {
  id: string;
  benchId: string;
  projectId: string;
}

export interface BenchAgent {
  id: string;
  color: string;
  state: "idle" | "working" | "waiting" | "done" | "error";
  task: string;
  /** papel do agente na definição da bancada (planejador, implementador, verificador, pesquisador, revisor): o chat desenha o blob dele */
  role?: string;
}

export interface BenchRow {
  id: string;
  name: string;
  short: string;
  icon: string;
  /** id da definição na biblioteca quando é diferente do id da instância (ex.: interface → front-end) */
  def?: string;
  /** existe uma definição na biblioteca `bancadas/` */
  definida: boolean;
  /** versão da definição com que o projeto começou a bancada */
  versao?: number;
  state: BenchState;
  steps: { t: string; done: boolean }[];
  agents: BenchAgent[];
  decisions: { q: string; a: string; at: number }[];
  files: string[];
  /** diagramas da bancada; os apresentados pela IA levam `ai`, `source` (chat ou id do agente) e `at` (src/projects/diagrams.ts) */
  diagrams: { id: string; title: string; kind: string; data?: unknown; ai?: boolean; source?: string; at?: number }[];
  pending?: { q: string; opts: string[]; kind: Ask["kind"]; ref?: string; work?: string };
  snapshots: { id: string; label: string; at: number }[];
  lastRun?: { id: string; status: string; reason?: string; endedAt?: number };
  /** presa a uma versão arquivada da definição (o usuário editou a bancada criando uma nova versão; ver ConfigBancadas) */
  versaoFixa?: number;
  /** a última execução terminou `done` sem gravar nada (nenhuma gravação e a pasta igual ao snapshot de antes) */
  semAlteracoes?: boolean;
  /** iniciada pelo chefe do projeto (bloco bancada): quando terminar, o chefe segue sozinho para a próxima */
  peloChefe?: boolean;
  /** a pasta foi restaurada para este snapshot depois da última execução (estado e progresso voltaram a "não concluída") */
  restaurado?: { id: string; label: string; at: number };
  /** descoberta em fases (definições com `fases`): fase atual, aprovadas, tarefas, passo em andamento */
  fase?: EstadoFases;
}

const J = (v: unknown) => JSON.stringify(v);
const P = <T>(s: string | null | undefined, d: T): T => {
  if (!s) return d;
  try {
    return JSON.parse(s) as T;
  } catch {
    return d;
  }
};

export class ProjectStore {
  private db: DatabaseSync;

  /** A mesma conexão, para módulos com tabelas próprias no arquivo dos projetos (src/projects/artefatos.ts). */
  get conexao(): DatabaseSync {
    return this.db;
  }

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY, slug TEXT UNIQUE, name TEXT, kind TEXT, status TEXT, summary TEXT,
        created_at INTEGER, updated_at INTEGER, archived INTEGER DEFAULT 0, permission_mode TEXT,
        decisions TEXT DEFAULT '[]', files_chars INTEGER DEFAULT 0, tools_chars INTEGER DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS project_benches (
        project_id TEXT, bench_id TEXT, pos INTEGER, payload TEXT, PRIMARY KEY (project_id, bench_id)
      );
      CREATE TABLE IF NOT EXISTS project_messages (
        project_id TEXT, id TEXT, seq INTEGER, payload TEXT, PRIMARY KEY (project_id, id)
      );
      CREATE TABLE IF NOT EXISTS project_events (
        project_id TEXT, seq INTEGER, ts INTEGER, payload TEXT, PRIMARY KEY (project_id, seq)
      );
      CREATE TABLE IF NOT EXISTS project_boards (
        project_id TEXT PRIMARY KEY, payload TEXT, updated_at INTEGER, rev INTEGER DEFAULT 0
      );
    `);
    // coluna do chefe do projeto: bancos antigos ganham a coluna (já existente = erro ignorado)
    for (const col of ["chefe", "extras"]) {
      try {
        this.db.exec(`ALTER TABLE projects ADD COLUMN ${col} TEXT`);
      } catch {
        /* já existe */
      }
    }
  }

  // ---------------------------------------------------------------- quadro (whiteboard) do projeto

  /** Quadro gravado (JSON do BoardApp) ou undefined. `rev` sobe a cada gravação. */
  getBoard(projectId: string): { board: unknown; updatedAt: number; rev: number } | undefined {
    const r = this.db.prepare("SELECT payload, updated_at, rev FROM project_boards WHERE project_id = ?").get(projectId) as any;
    if (!r) return undefined;
    return { board: P(r.payload, null), updatedAt: r.updated_at, rev: r.rev ?? 0 };
  }

  /** Grava o quadro numa instrução só (o SQLite troca a linha inteira ou nada: nunca fica meio escrito). */
  saveBoard(projectId: string, json: string, at: number): { updatedAt: number; rev: number } {
    this.db
      .prepare(
        `INSERT INTO project_boards (project_id, payload, updated_at, rev) VALUES (?,?,?,1)
         ON CONFLICT(project_id) DO UPDATE SET payload=excluded.payload, updated_at=excluded.updated_at, rev=project_boards.rev + 1`,
      )
      .run(projectId, json, at);
    const r = this.db.prepare("SELECT rev FROM project_boards WHERE project_id = ?").get(projectId) as { rev: number };
    return { updatedAt: at, rev: r.rev };
  }

  deleteBoard(projectId: string) {
    this.db.prepare("DELETE FROM project_boards WHERE project_id = ?").run(projectId);
  }

  /**
   * Apaga o projeto e tudo o que é dele nestas tabelas (bancadas, mensagens, eventos, quadro), numa transação.
   * Usado por "Excluir projeto" (ProjectManager.excluir, que também apaga a pasta, os artefatos e as sessões) e pelo
   * importador opcional (`--force`). A pasta do projeto não é tocada aqui.
   */
  deleteProject(id: string) {
    this.db.exec("BEGIN");
    try {
      for (const t of ["project_benches", "project_messages", "project_events", "project_boards"]) this.db.prepare(`DELETE FROM ${t} WHERE project_id = ?`).run(id);
      this.db.prepare("DELETE FROM projects WHERE id = ?").run(id);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  // ---------------------------------------------------------------- projetos

  insertProject(p: ProjectRow) {
    this.db
      .prepare(
        `INSERT INTO projects (id, slug, name, kind, status, summary, created_at, updated_at, archived, permission_mode, decisions, files_chars, tools_chars)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(p.id, p.slug, p.name, p.kind, p.status, p.summary, p.createdAt, p.updatedAt, p.archived ? 1 : 0, p.permissionMode, J(p.decisions), p.filesChars, p.toolsChars);
  }

  updateProject(p: ProjectRow) {
    this.db
      .prepare(
        `UPDATE projects SET name=?, status=?, summary=?, updated_at=?, archived=?, permission_mode=?, decisions=?, files_chars=?, tools_chars=?, chefe=?, extras=? WHERE id=?`,
      )
      .run(p.name, p.status, p.summary, p.updatedAt, p.archived ? 1 : 0, p.permissionMode, J(p.decisions), p.filesChars, p.toolsChars, p.chefe ? J(p.chefe) : null, p.extras ? J(p.extras) : null, p.id);
  }

  getProject(id: string): ProjectRow | undefined {
    const r = this.db.prepare("SELECT * FROM projects WHERE id = ?").get(id) as any;
    return r && this.toProject(r);
  }

  slugTaken(slug: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM projects WHERE slug = ?").get(slug);
  }

  listProjects(): ProjectRow[] {
    return (this.db.prepare("SELECT * FROM projects ORDER BY updated_at DESC, rowid DESC").all() as any[]).map((r) => this.toProject(r));
  }

  private toProject(r: any): ProjectRow {
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      kind: r.kind,
      status: r.status,
      summary: r.summary ?? "",
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      archived: !!r.archived,
      permissionMode: r.permission_mode,
      decisions: P(r.decisions, []),
      filesChars: r.files_chars ?? 0,
      toolsChars: r.tools_chars ?? 0,
      ...(r.chefe ? { chefe: P(r.chefe, {}) } : {}),
      ...(r.extras ? { extras: P(r.extras, {}) } : {}),
    };
  }

  // ---------------------------------------------------------------- bancadas (instância projeto × bancada)

  saveBench(projectId: string, pos: number, b: BenchRow) {
    this.db
      .prepare(`INSERT INTO project_benches (project_id, bench_id, pos, payload) VALUES (?,?,?,?) ON CONFLICT(project_id, bench_id) DO UPDATE SET payload=excluded.payload`)
      .run(projectId, b.id, pos, J(b));
  }

  /** Tira a instância e refaz as posições (0..n-1) das que ficam. */
  deleteBench(projectId: string, benchId: string) {
    this.db.prepare("DELETE FROM project_benches WHERE project_id = ? AND bench_id = ?").run(projectId, benchId);
    const left = this.db.prepare("SELECT bench_id FROM project_benches WHERE project_id = ? ORDER BY pos").all(projectId) as { bench_id: string }[];
    left.forEach((r, i) => this.db.prepare("UPDATE project_benches SET pos = ? WHERE project_id = ? AND bench_id = ?").run(i, projectId, r.bench_id));
  }

  benches(projectId: string): BenchRow[] {
    return (this.db.prepare("SELECT payload FROM project_benches WHERE project_id = ? ORDER BY pos").all(projectId) as any[]).map((r) => JSON.parse(r.payload));
  }

  // ---------------------------------------------------------------- mensagens (upsert por id, na ordem da primeira gravação)

  saveMessage(projectId: string, m: ProjectMessage) {
    const seq = (this.db.prepare("SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM project_messages WHERE project_id = ?").get(projectId) as { n: number }).n;
    this.db
      .prepare(`INSERT INTO project_messages (project_id, id, seq, payload) VALUES (?,?,?,?) ON CONFLICT(project_id, id) DO UPDATE SET payload=excluded.payload`)
      .run(projectId, m.id, seq, J(m));
  }

  messages(projectId: string, limit = 500): ProjectMessage[] {
    const rows = this.db.prepare("SELECT payload FROM project_messages WHERE project_id = ? ORDER BY seq DESC LIMIT ?").all(projectId, limit) as any[];
    return rows.reverse().map((r) => JSON.parse(r.payload));
  }

  getMessage(projectId: string, id: string): ProjectMessage | undefined {
    const r = this.db.prepare("SELECT payload FROM project_messages WHERE project_id = ? AND id = ?").get(projectId, id) as any;
    return r ? JSON.parse(r.payload) : undefined;
  }

  // ---------------------------------------------------------------- eventos do projeto (SSE com Last-Event-ID)

  appendEvent(projectId: string, payload: Record<string, unknown>): { seq: number; ts: number } {
    const ts = Date.now();
    const seq = (this.db.prepare("SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM project_events WHERE project_id = ?").get(projectId) as { n: number }).n;
    this.db.prepare("INSERT INTO project_events (project_id, seq, ts, payload) VALUES (?,?,?,?)").run(projectId, seq, ts, J(payload));
    return { seq, ts };
  }

  events(projectId: string, afterSeq = 0): Record<string, unknown>[] {
    const rows = this.db.prepare("SELECT seq, ts, payload FROM project_events WHERE project_id = ? AND seq > ? ORDER BY seq").all(projectId, afterSeq) as any[];
    return rows.map((r) => ({ ...JSON.parse(r.payload), seq: r.seq, ts: r.ts, project: projectId }));
  }

  close() {
    this.db.close();
  }
}
