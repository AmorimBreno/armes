import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AgentInfo, CoreEvent, RunInfo, StoredEvent } from "./types.js";

/** Linha da tabela `sessions` com os totais calculados (a `Session` monta o `SessionInfo` da API). */
export interface SessionRow {
  id: string;
  title: string;
  startedAt: number;
  lastEventAt: number;
  chatUsd: number;
  runsUsd: number;
  runs: number;
  project?: string;
}

/** Sessão que recebe os eventos gravados antes de T16 (sem sessão). */
export const LEGACY_SESSION = "legado";

/**
 * Prefixo das sessões dos projetos (src/projects): `projeto:<id>:chat` e `projeto:<id>:bancada:<bid>`. A sessão
 * principal (UI antiga, `/api/sessions`, `/events`) não lista, não retoma e não recupera essas sessões.
 */
export const PROJECT_SESSION_PREFIX = "projeto:";

/** Log de execuções, passos e eventos em SQLite (WAL). */
export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY, task TEXT, workflow TEXT, status TEXT, stop_reason TEXT,
        iterations INTEGER, total_usd REAL, started_at INTEGER, ended_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS steps (
        run_id TEXT, step_id TEXT, agent TEXT, tier TEXT, model TEXT, status TEXT,
        input_tokens INTEGER, output_tokens INTEGER, cost_usd REAL, output TEXT,
        started_at INTEGER, ended_at INTEGER, PRIMARY KEY (run_id, step_id, started_at)
      );
      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, run_id TEXT, type TEXT, payload TEXT
      );
      CREATE TABLE IF NOT EXISTS checkpoints (
        run_id TEXT PRIMARY KEY, ts INTEGER, seq INTEGER, payload TEXT
      );
      CREATE TABLE IF NOT EXISTS loop_checkpoints (
        run_id TEXT, step_id TEXT, ts INTEGER, payload TEXT, PRIMARY KEY (run_id, step_id)
      );
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY, title TEXT, started_at INTEGER, last_event_at INTEGER, chat_usd REAL DEFAULT 0, project TEXT
      );
    `);
    // Bancos criados por versões anteriores ganham as colunas novas.
    this.addColumn("runs", "active_ms", "INTEGER DEFAULT 0");
    this.addColumn("runs", "cost_estimated", "INTEGER DEFAULT 0");
    this.addColumn("steps", "estimated", "INTEGER DEFAULT 0");
    this.addColumn("steps", "agent_id", "TEXT");
    this.addColumn("steps", "papel", "TEXT");
    this.addColumn("steps", "ramo", "TEXT");
    // T16: sessões (conversas) com numeração própria dos eventos
    this.addColumn("events", "session_id", "TEXT");
    this.addColumn("events", "sseq", "INTEGER");
    this.addColumn("runs", "session_id", "TEXT");
    this.addColumn("runs", "stop_kind", "TEXT");
    this.addColumn("runs", "verificacao", "TEXT");
    this.db.exec("CREATE INDEX IF NOT EXISTS events_session ON events(session_id, sseq)");
    this.migrateLegacy();
  }

  /** Eventos e execuções de antes de T16 (sem sessão) vão para uma sessão "legado", numerados na ordem do log. */
  private migrateLegacy() {
    const rows = this.db.prepare("SELECT seq, ts FROM events WHERE session_id IS NULL ORDER BY seq").all() as { seq: number; ts: number }[];
    if (!rows.length) return;
    this.db.exec("BEGIN");
    try {
      const had = this.db.prepare("SELECT COALESCE(MAX(sseq), 0) AS n FROM events WHERE session_id = ?").get(LEGACY_SESSION) as { n: number };
      const upd = this.db.prepare("UPDATE events SET session_id = ?, sseq = ? WHERE seq = ?");
      rows.forEach((r, i) => upd.run(LEGACY_SESSION, had.n + i + 1, r.seq));
      this.db.prepare("UPDATE runs SET session_id = ? WHERE session_id IS NULL").run(LEGACY_SESSION);
      const first = this.db.prepare("SELECT payload FROM events WHERE session_id = ? AND type = 'message' ORDER BY sseq").all(LEGACY_SESSION) as { payload: string }[];
      const user = first.map((r) => JSON.parse(r.payload)).find((m) => m.role === "user");
      this.db
        .prepare(`INSERT INTO sessions (id, title, started_at, last_event_at) VALUES (?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET last_event_at = MAX(last_event_at, excluded.last_event_at)`)
        .run(LEGACY_SESSION, user ? String(user.text).slice(0, 80) : "Histórico anterior às sessões", rows[0].ts, rows[rows.length - 1].ts);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  // ---------------------------------------------------------------- checkpoint do laço com ferramentas (P2)

  /** Histórico do laço de um nó ao fim de um turno completo (substitui o anterior). */
  saveLoopCheckpoint(runId: string, stepId: string, payload: unknown) {
    this.db.prepare("INSERT OR REPLACE INTO loop_checkpoints (run_id, step_id, ts, payload) VALUES (?,?,?,?)").run(runId, stepId, Date.now(), JSON.stringify(payload));
  }

  loadLoopCheckpoint<T>(runId: string, stepId: string): T | undefined {
    const r = this.db.prepare("SELECT payload FROM loop_checkpoints WHERE run_id = ? AND step_id = ?").get(runId, stepId) as { payload: string } | undefined;
    return r ? (JSON.parse(r.payload) as T) : undefined;
  }

  clearLoopCheckpoint(runId: string, stepId: string) {
    this.db.prepare("DELETE FROM loop_checkpoints WHERE run_id = ? AND step_id = ?").run(runId, stepId);
  }

  // ---------------------------------------------------------------- sessões (T16)

  createSession(id: string, ts: number, project?: string) {
    this.db.prepare("INSERT OR IGNORE INTO sessions (id, title, started_at, last_event_at, project) VALUES (?,?,?,?,?)").run(id, "", ts, ts, project ?? null);
  }

  /** Sessão com o evento mais recente (a que o app retoma ao abrir). */
  latestSession(skipPrefix?: string): SessionRow | undefined {
    const r = (
      skipPrefix
        ? this.db.prepare("SELECT id FROM sessions WHERE substr(id, 1, ?) <> ? ORDER BY last_event_at DESC, rowid DESC LIMIT 1").get(skipPrefix.length, skipPrefix)
        : this.db.prepare("SELECT id FROM sessions ORDER BY last_event_at DESC, rowid DESC LIMIT 1").get()
    ) as { id: string } | undefined;
    return r && this.getSession(r.id);
  }

  getSession(id: string): SessionRow | undefined {
    return this.listSessions(id)[0];
  }

  /** Sessões da mais recente para a mais antiga, com o custo somado das execuções e da conversa. */
  listSessions(only?: string): SessionRow[] {
    const rows = this.db
      .prepare(
        `SELECT s.id, s.title, s.started_at, s.last_event_at, s.chat_usd, s.project,
           (SELECT COALESCE(SUM(total_usd), 0) FROM runs r WHERE r.session_id = s.id) AS runs_usd,
           (SELECT COUNT(*) FROM runs r WHERE r.session_id = s.id) AS runs
         FROM sessions s ${only ? "WHERE s.id = ?" : ""} ORDER BY s.last_event_at DESC, s.rowid DESC`,
      )
      .all(...(only ? [only] : [])) as any[];
    return rows.map((r) => ({
      id: r.id,
      title: r.title ?? "",
      startedAt: r.started_at,
      lastEventAt: r.last_event_at,
      chatUsd: r.chat_usd ?? 0,
      runsUsd: r.runs_usd ?? 0,
      runs: r.runs ?? 0,
      ...(r.project ? { project: r.project } : {}),
    }));
  }

  addSessionChatUsd(id: string, usd: number) {
    this.db.prepare("UPDATE sessions SET chat_usd = COALESCE(chat_usd, 0) + ? WHERE id = ?").run(usd, id);
  }

  /** Eventos de uma sessão com `sseq > after`, na ordem. */
  sessionEvents(id: string, afterSseq = 0): StoredEvent[] {
    const rows = this.db.prepare(`SELECT seq, ts, session_id, sseq, payload FROM events WHERE session_id = ? AND sseq > ? ORDER BY sseq`).all(id, afterSseq) as any[];
    return rows.map((r) => this.toEvent(r));
  }

  private toEvent(r: { seq: number; ts: number; session_id?: string | null; sseq?: number | null; payload: string }): StoredEvent {
    return { ...JSON.parse(r.payload), seq: r.seq, ts: r.ts, ...(r.session_id ? { session: r.session_id, sseq: r.sseq } : {}) };
  }

  private addColumn(table: string, col: string, decl: string) {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === col)) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${decl}`);
  }

  saveRun(r: RunInfo) {
    this.db
      .prepare(
        `INSERT INTO runs (id, task, workflow, status, stop_reason, stop_kind, verificacao, iterations, total_usd, started_at, ended_at, active_ms, cost_estimated, session_id)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET status=excluded.status, stop_reason=excluded.stop_reason,
         stop_kind=excluded.stop_kind, verificacao=excluded.verificacao,
         iterations=excluded.iterations, total_usd=excluded.total_usd, ended_at=excluded.ended_at,
         active_ms=excluded.active_ms, cost_estimated=excluded.cost_estimated`,
      )
      .run(
        r.id, r.task, r.workflow, r.status, r.stopReason ?? null, r.stopKind ?? null,
        r.verificacao ? JSON.stringify(r.verificacao) : null,
        r.iterations, r.totalUsd,
        r.startedAt, r.endedAt ?? null, Math.round(r.activeMs), r.costEstimated ? 1 : 0, r.session ?? null,
      );
  }

  getRun(id: string): RunInfo | undefined {
    const r = this.db.prepare(`SELECT * FROM runs WHERE id = ?`).get(id) as any;
    return r && this.toRun(r);
  }

  /** Execuções que ficaram abertas (o app fechou no meio), da mais recente para a mais antiga. */
  openRuns(): RunInfo[] {
    const rows = this.db
      .prepare(`SELECT * FROM runs WHERE status IN ('running','waiting_approval') ORDER BY started_at DESC`)
      .all() as any[];
    return rows.map((r) => this.toRun(r));
  }

  private toRun(r: any): RunInfo {
    let verificacao: RunInfo["verificacao"] | undefined;
    if (r.verificacao) {
      try {
        verificacao = JSON.parse(r.verificacao);
      } catch {
        /* ignora json quebrado */
      }
    }
    return {
      id: r.id,
      task: r.task,
      workflow: r.workflow,
      status: r.status,
      stopReason: r.stop_reason ?? undefined,
      ...(r.stop_kind ? { stopKind: r.stop_kind } : {}),
      ...(verificacao ? { verificacao } : {}),
      iterations: r.iterations,
      totalUsd: r.total_usd,
      costEstimated: !!r.cost_estimated,
      activeMs: r.active_ms ?? 0,
      startedAt: r.started_at,
      endedAt: r.ended_at ?? undefined,
      ...(r.session_id ? { session: r.session_id } : {}),
    };
  }

  /** Grava o passo de qualquer agente, inclusive o do Commander. */
  saveStep(runId: string, a: AgentInfo) {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO steps
         (run_id, step_id, agent, tier, model, status, input_tokens, output_tokens, cost_usd, output, started_at, ended_at, estimated, agent_id, papel, ramo)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        runId, a.stepId ?? a.id, a.name, a.tier, a.model, a.status, a.usage.input, a.usage.output, a.usage.costUsd,
        a.output ?? null, a.startedAt ?? 0, a.endedAt ?? null, a.usage.estimated ? 1 : 0, a.id, a.papel ?? null, a.ramo ?? null,
      );
  }

  /** Checkpoint do motor de grafo (T9): o último estado salvo de cada execução, para retomar. */
  saveCheckpoint(runId: string, cp: { seq: number }) {
    this.db
      .prepare(`INSERT INTO checkpoints (run_id, ts, seq, payload) VALUES (?,?,?,?)
         ON CONFLICT(run_id) DO UPDATE SET ts=excluded.ts, seq=excluded.seq, payload=excluded.payload`)
      .run(runId, Date.now(), cp.seq, JSON.stringify(cp));
  }

  loadCheckpoint<T = unknown>(runId: string): T | undefined {
    const r = this.db.prepare(`SELECT payload FROM checkpoints WHERE run_id = ?`).get(runId) as { payload: string } | undefined;
    return r ? (JSON.parse(r.payload) as T) : undefined;
  }

  /**
   * Grava um evento. Com `sessionId`, numera dentro da sessão (`sseq`), atualiza a hora do último evento e,
   * na primeira mensagem do usuário, o título da sessão.
   */
  appendEvent(runId: string | undefined, e: CoreEvent, sessionId?: string): StoredEvent {
    const ts = Date.now();
    let sseq: number | null = null;
    if (sessionId) {
      sseq = (this.db.prepare("SELECT COALESCE(MAX(sseq), 0) + 1 AS n FROM events WHERE session_id = ?").get(sessionId) as { n: number }).n;
      this.db.prepare("UPDATE sessions SET last_event_at = ? WHERE id = ?").run(ts, sessionId);
      if (e.type === "message" && e.role === "user" && !e.queued)
        this.db.prepare("UPDATE sessions SET title = ? WHERE id = ? AND (title IS NULL OR title = '')").run(e.text.replace(/\s+/g, " ").slice(0, 80), sessionId);
    }
    const r = this.db
      .prepare(`INSERT INTO events (ts, run_id, type, payload, session_id, sseq) VALUES (?,?,?,?,?,?)`)
      .run(ts, runId ?? null, e.type, JSON.stringify(e), sessionId ?? null, sseq);
    return { ...e, seq: Number(r.lastInsertRowid), ts, ...(sessionId ? { session: sessionId, sseq: sseq! } : {}) } as StoredEvent;
  }

  events(afterSeq = 0): StoredEvent[] {
    const rows = this.db.prepare(`SELECT seq, ts, session_id, sseq, payload FROM events WHERE seq > ? ORDER BY seq`).all(afterSeq) as any[];
    return rows.map((r) => this.toEvent(r));
  }

  eventsOf(runId: string): StoredEvent[] {
    const rows = this.db.prepare(`SELECT seq, ts, session_id, sseq, payload FROM events WHERE run_id = ? ORDER BY seq`).all(runId) as any[];
    return rows.map((r) => this.toEvent(r));
  }

  /** Último evento do tipo; com `skipPrefix`, ignora as sessões com esse prefixo (ex.: as dos projetos). */
  lastEvent(type: string, skipPrefix?: string): StoredEvent | undefined {
    const r = (
      skipPrefix
        ? this.db
            .prepare(`SELECT seq, ts, session_id, sseq, payload FROM events WHERE type = ? AND (session_id IS NULL OR substr(session_id, 1, ?) <> ?) ORDER BY seq DESC LIMIT 1`)
            .get(type, skipPrefix.length, skipPrefix)
        : this.db.prepare(`SELECT seq, ts, session_id, sseq, payload FROM events WHERE type = ? ORDER BY seq DESC LIMIT 1`).get(type)
    ) as any;
    return r && this.toEvent(r);
  }

  /**
   * Apaga as sessões cujo id começa com `prefixo` e tudo o que é delas: eventos, execuções, passos e checkpoints
   * (excluir um projeto apaga `projeto:<id>:*`). Numa transação.
   */
  apagarSessoes(prefixo: string) {
    if (!prefixo) throw new Error("prefixo vazio");
    const n = prefixo.length;
    const doPrefixo = `substr(session_id, 1, ${n}) = ?`;
    this.db.exec("BEGIN");
    try {
      const runs = (this.db.prepare(`SELECT id FROM runs WHERE ${doPrefixo}`).all(prefixo) as { id: string }[]).map((r) => r.id);
      for (const id of runs) for (const t of ["steps", "checkpoints", "loop_checkpoints", "events"]) this.db.prepare(`DELETE FROM ${t} WHERE run_id = ?`).run(id);
      this.db.prepare(`DELETE FROM runs WHERE ${doPrefixo}`).run(prefixo);
      this.db.prepare(`DELETE FROM events WHERE ${doPrefixo}`).run(prefixo);
      this.db.prepare(`DELETE FROM sessions WHERE substr(id, 1, ${n}) = ?`).run(prefixo);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  stepsOf(runId: string) {
    return this.db.prepare(`SELECT * FROM steps WHERE run_id = ? ORDER BY started_at`).all(runId) as any[];
  }

  close() {
    this.db.close();
  }
}
