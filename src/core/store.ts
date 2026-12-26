import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** Prefixo das sessões que o fluxo de bancadas gravava por projeto. Só existe em bancos antigos. */
export const PROJECT_SESSION_PREFIX = "projeto:";

/** Gasto do antigo chat global (tabela `sessions`), no mesmo arquivo SQLite dos projetos. */
export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY, title TEXT, started_at INTEGER, last_event_at INTEGER, chat_usd REAL DEFAULT 0, project TEXT
      );
    `);
  }

  createSession(id: string, ts: number) {
    this.db.prepare("INSERT OR IGNORE INTO sessions (id, title, started_at, last_event_at) VALUES (?,?,?,?)").run(id, "", ts, ts);
  }

  getSession(id: string): { id: string; chatUsd: number } | undefined {
    const r = this.db.prepare("SELECT id, chat_usd FROM sessions WHERE id = ?").get(id) as { id: string; chat_usd: number | null } | undefined;
    return r && { id: r.id, chatUsd: r.chat_usd ?? 0 };
  }

  addSessionChatUsd(id: string, usd: number) {
    this.db.prepare("UPDATE sessions SET chat_usd = COALESCE(chat_usd, 0) + ? WHERE id = ?").run(usd, id);
  }

  /** Apaga as sessões cujo id começa com `prefixo` e o que é delas nas tabelas de versões antigas. Numa transação. */
  apagarSessoes(prefixo: string) {
    if (!prefixo) throw new Error("prefixo vazio");
    const n = prefixo.length;
    const existe = (t: string) => !!this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
    this.db.exec("BEGIN");
    try {
      if (existe("runs")) {
        const dela = `SELECT id FROM runs WHERE substr(session_id, 1, ${n}) = ?`;
        for (const t of ["steps", "checkpoints", "loop_checkpoints", "events"]) if (existe(t)) this.db.prepare(`DELETE FROM ${t} WHERE run_id IN (${dela})`).run(prefixo);
        this.db.prepare(`DELETE FROM runs WHERE substr(session_id, 1, ${n}) = ?`).run(prefixo);
      }
      if (existe("events")) this.db.prepare(`DELETE FROM events WHERE substr(session_id, 1, ${n}) = ?`).run(prefixo);
      this.db.prepare(`DELETE FROM sessions WHERE substr(id, 1, ${n}) = ?`).run(prefixo);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  close() {
    this.db.close();
  }
}
