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
    `);
  }

  saveRun(r: RunInfo) {
    this.db
      .prepare(
        `INSERT INTO runs VALUES (?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET status=excluded.status, stop_reason=excluded.stop_reason,
         iterations=excluded.iterations, total_usd=excluded.total_usd, ended_at=excluded.ended_at`,
      )
      .run(r.id, r.task, r.workflow, r.status, r.stopReason ?? null, r.iterations, r.totalUsd, r.startedAt, r.endedAt ?? null);
  }

  saveStep(runId: string, a: AgentInfo) {
    this.db
      .prepare(`INSERT OR REPLACE INTO steps VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(runId, a.stepId ?? a.id, a.name, a.tier, a.model, a.status, a.usage.input, a.usage.output, a.usage.costUsd, a.output ?? null, a.startedAt ?? 0, a.endedAt ?? null);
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

  stepsOf(runId: string) {
    return this.db.prepare(`SELECT * FROM steps WHERE run_id = ? ORDER BY started_at`).all(runId);
  }

  close() {
    this.db.close();
  }
}
