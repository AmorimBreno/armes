import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AgentInfo, ArmesEvent, RunInfo, StoredEvent } from "./types.js";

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
    `);
    // Bancos criados por versões anteriores ganham as colunas novas.
    this.addColumn("runs", "active_ms", "INTEGER DEFAULT 0");
    this.addColumn("runs", "cost_estimated", "INTEGER DEFAULT 0");
    this.addColumn("steps", "estimated", "INTEGER DEFAULT 0");
    this.addColumn("steps", "agent_id", "TEXT");
    this.addColumn("steps", "papel", "TEXT");
    this.addColumn("steps", "ramo", "TEXT");
  }

  private addColumn(table: string, col: string, decl: string) {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === col)) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${decl}`);
  }

  saveRun(r: RunInfo) {
    this.db
      .prepare(
        `INSERT INTO runs (id, task, workflow, status, stop_reason, iterations, total_usd, started_at, ended_at, active_ms, cost_estimated)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET status=excluded.status, stop_reason=excluded.stop_reason,
         iterations=excluded.iterations, total_usd=excluded.total_usd, ended_at=excluded.ended_at,
         active_ms=excluded.active_ms, cost_estimated=excluded.cost_estimated`,
      )
      .run(
        r.id, r.task, r.workflow, r.status, r.stopReason ?? null, r.iterations, r.totalUsd,
        r.startedAt, r.endedAt ?? null, Math.round(r.activeMs), r.costEstimated ? 1 : 0,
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
    return {
      id: r.id,
      task: r.task,
      workflow: r.workflow,
      status: r.status,
      stopReason: r.stop_reason ?? undefined,
      iterations: r.iterations,
      totalUsd: r.total_usd,
      costEstimated: !!r.cost_estimated,
      activeMs: r.active_ms ?? 0,
      startedAt: r.started_at,
      endedAt: r.ended_at ?? undefined,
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

  appendEvent(runId: string | undefined, e: ArmesEvent): StoredEvent {
    const ts = Date.now();
    const r = this.db
      .prepare(`INSERT INTO events (ts, run_id, type, payload) VALUES (?,?,?,?)`)
      .run(ts, runId ?? null, e.type, JSON.stringify(e));
    return { ...e, seq: Number(r.lastInsertRowid), ts } as StoredEvent;
  }

  events(afterSeq = 0): StoredEvent[] {
    const rows = this.db.prepare(`SELECT seq, ts, payload FROM events WHERE seq > ? ORDER BY seq`).all(afterSeq) as {
      seq: number;
      ts: number;
      payload: string;
    }[];
    return rows.map((r) => ({ ...JSON.parse(r.payload), seq: r.seq, ts: r.ts }));
  }

  eventsOf(runId: string): StoredEvent[] {
    const rows = this.db.prepare(`SELECT seq, ts, payload FROM events WHERE run_id = ? ORDER BY seq`).all(runId) as any[];
    return rows.map((r) => ({ ...JSON.parse(r.payload), seq: r.seq, ts: r.ts }));
  }

  lastEvent(type: string): StoredEvent | undefined {
    const r = this.db.prepare(`SELECT seq, ts, payload FROM events WHERE type = ? ORDER BY seq DESC LIMIT 1`).get(type) as any;
    return r && { ...JSON.parse(r.payload), seq: r.seq, ts: r.ts };
  }

  stepsOf(runId: string) {
    return this.db.prepare(`SELECT * FROM steps WHERE run_id = ? ORDER BY started_at`).all(runId) as any[];
  }

  close() {
    this.db.close();
  }
}
