import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * Medições das execuções (fase base da melhoria contínua, docs/TECNICAS.md): cada execução de bancada ou do chat de
 * um projeto grava custo, sucesso, turnos e o modelo, ligada às técnicas que estavam ativas nela (com a versão).
 * Fica no mesmo SQLite do núcleo (`metricas_execucoes` + `metricas_tecnicas`). Nada aqui promove técnica sozinho:
 * os resumos servem para comparar uma versão com a anterior.
 */

export interface Medicao {
  /** id da execução do núcleo (uma medição por execução) */
  run: string;
  origem: "bancada" | "chat";
  projeto: string;
  bancada?: string;
  modelo: string;
  custo: number;
  sucesso: boolean;
  turnos: number;
  status: string;
  tecnicas: { id: string; versao: string }[];
  ts: number;
}

export interface ResumoMetricas {
  amostras: number;
  custoTotal: number;
  custoMedio: number;
  /** 0 a 1 (null sem amostras) */
  taxaSucesso: number | null;
  turnosMedios: number;
}

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const r3 = (n: number) => Math.round(n * 1e3) / 1e3;

interface Agg {
  n: number;
  custo: number | null;
  ok: number | null;
  turnos: number | null;
}
const resumo = (a: Agg | undefined): ResumoMetricas => {
  const n = Number(a?.n ?? 0);
  return {
    amostras: n,
    custoTotal: r6(Number(a?.custo ?? 0)),
    custoMedio: n ? r6(Number(a?.custo ?? 0) / n) : 0,
    taxaSucesso: n ? r3(Number(a?.ok ?? 0) / n) : null,
    turnosMedios: n ? r3(Number(a?.turnos ?? 0) / n) : 0,
  };
};

export class MetricStore {
  private db: DatabaseSync;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS metricas_execucoes (
        run TEXT PRIMARY KEY, origem TEXT, projeto TEXT, bancada TEXT, modelo TEXT,
        custo REAL, sucesso INTEGER, turnos INTEGER, status TEXT, ts INTEGER
      );
      CREATE TABLE IF NOT EXISTS metricas_tecnicas (
        run TEXT, tecnica TEXT, versao TEXT, PRIMARY KEY (run, tecnica)
      );
      CREATE INDEX IF NOT EXISTS metricas_tecnicas_id ON metricas_tecnicas (tecnica);
    `);
  }

  /** Grava a medição de uma execução (a mesma execução só conta uma vez). Devolve false se já existia. */
  registrar(m: Medicao): boolean {
    const r = this.db
      .prepare(`INSERT OR IGNORE INTO metricas_execucoes (run, origem, projeto, bancada, modelo, custo, sucesso, turnos, status, ts) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(m.run, m.origem, m.projeto, m.bancada ?? null, m.modelo, m.custo, m.sucesso ? 1 : 0, m.turnos, m.status, m.ts);
    if (!Number(r.changes)) return false;
    const ins = this.db.prepare(`INSERT OR IGNORE INTO metricas_tecnicas (run, tecnica, versao) VALUES (?,?,?)`);
    for (const t of m.tecnicas) ins.run(m.run, t.id, t.versao);
    return true;
  }

  /** Resumo de uma técnica: total, por versão (para comparar com a anterior), por modelo e as últimas execuções. */
  daTecnica(id: string) {
    const base = `FROM metricas_tecnicas t JOIN metricas_execucoes e ON e.run = t.run WHERE t.tecnica = ?`;
    const tot = this.db.prepare(`SELECT COUNT(*) n, SUM(e.custo) custo, SUM(e.sucesso) ok, SUM(e.turnos) turnos ${base}`).get(id) as unknown as Agg;
    const porVersao = (this.db.prepare(`SELECT t.versao v, COUNT(*) n, SUM(e.custo) custo, SUM(e.sucesso) ok, SUM(e.turnos) turnos ${base} GROUP BY t.versao ORDER BY MIN(e.ts)`).all(id) as unknown as (Agg & { v: string })[]).map(
      (a) => ({ versao: a.v, ...resumo(a) }),
    );
    const porModelo = (this.db.prepare(`SELECT e.modelo m, COUNT(*) n, SUM(e.custo) custo, SUM(e.sucesso) ok, SUM(e.turnos) turnos ${base} GROUP BY e.modelo ORDER BY n DESC`).all(id) as unknown as (Agg & { m: string })[]).map(
      (a) => ({ modelo: a.m, ...resumo(a) }),
    );
    const ultimas = (this.db.prepare(`SELECT e.* , t.versao versao ${base} ORDER BY e.ts DESC LIMIT 20`).all(id) as Record<string, unknown>[]).map((e) => ({
      run: e.run,
      origem: e.origem,
      projeto: e.projeto,
      ...(e.bancada ? { bancada: e.bancada } : {}),
      modelo: e.modelo,
      versao: e.versao,
      custo: r6(Number(e.custo)),
      sucesso: !!e.sucesso,
      turnos: Number(e.turnos),
      status: e.status,
      ts: Number(e.ts),
    }));
    return { ...resumo(tot), porVersao, porModelo, ultimas };
  }

  /** Resumo curto de todas as técnicas com medição (para a lista). */
  resumoPorTecnica(): Map<string, ResumoMetricas> {
    const rows = this.db
      .prepare(`SELECT t.tecnica id, COUNT(*) n, SUM(e.custo) custo, SUM(e.sucesso) ok, SUM(e.turnos) turnos FROM metricas_tecnicas t JOIN metricas_execucoes e ON e.run = t.run GROUP BY t.tecnica`)
      .all() as unknown as (Agg & { id: string })[];
    return new Map(rows.map((r) => [r.id, resumo(r)]));
  }

  /** Resumo por modelo (todas as execuções). */
  porModelo() {
    return (this.db.prepare(`SELECT modelo m, COUNT(*) n, SUM(custo) custo, SUM(sucesso) ok, SUM(turnos) turnos FROM metricas_execucoes GROUP BY modelo ORDER BY n DESC`).all() as unknown as (Agg & { m: string })[]).map(
      (a) => ({ modelo: a.m, ...resumo(a) }),
    );
  }

  close() {
    this.db.close();
  }
}
