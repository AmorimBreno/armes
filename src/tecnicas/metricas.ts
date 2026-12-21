import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

/**
 * Medições das execuções (ECON-01, docs/TECNICAS.md): cada execução de bancada ou do chat de um projeto grava quatro
 * grupos de sinais — tokens, custo (provedor e tabela lado a lado), resultado e carga do usuário — além das técnicas
 * ativas (`metricas_tecnicas`) e dos custos por agente/papel (`metricas_agentes`). Fica no mesmo SQLite do núcleo.
 * Nada aqui promove técnica sozinho: os resumos servem para comparar versões e alimentar custos/retrabalho/ledger.
 */

export type FonteCusto = "provider" | "table" | "catalog" | "demo";
export type VereditoMedicao = "aprovado" | "corrigir" | "inconclusivo" | "fail" | "pass";
export type NivelVerificacao = "economica" | "equilibrada" | "forte";
/** `status` de uma resposta do chefe na conversa: só custo, nem entrega nem execução perdida */
export const STATUS_CONVERSA = "conversa";
export type GatilhoExecucao = "tarefa" | "resposta" | "ajuste" | "retomada" | "verificacao" | "chefe" | "direto";

export interface Medicao {
  /** id da execução do núcleo (uma medição por execução) */
  run: string;
  origem: "bancada" | "chat";
  projeto: string;
  bancada?: string;
  fase?: string;
  modelo: string;
  custo: number;
  sucesso: boolean;
  turnos: number;
  status: string;
  tecnicas: { id: string; versao: string }[];
  ts: number;

  // Grupo 1 — Tokens (INC-17/19, ECON-01)
  /** tokens de prompt; no contrato do núcleo (`Usage.input`) já inclui cacheRead + cacheWrite */
  tokensInput?: number;
  tokensOutput?: number;
  cacheRead?: number;
  cacheWrite?: number;
  cacheEscritaPrimeiroTurno?: number;
  imagens?: number;
  tokensEstimados?: boolean;

  // Grupo 2 — Custo
  custoProvedor?: number;
  custoTabela?: number;
  fonteCusto?: FonteCusto;
  custoVerificacao?: number;

  // Grupo 3 — Resultado
  veredito?: VereditoMedicao;
  stopKind?: string;
  rodadasVerificador?: number;
  semAlteracoes?: boolean;
  ajustesPedidos?: number;
  classeFalha?: string;
  nivelVerificacao?: NivelVerificacao;
  gatilho?: GatilhoExecucao;

  // Grupo 4 — Usuário
  cartoesAbertos?: number;
  cartoesRespondidos?: number;
  esperaUsuarioMs?: number;
  mensagensUsuario?: number;
  tempoPrimeiroArtefatoMs?: number;
}

export interface MedicaoRegistro extends Omit<Medicao, "tecnicas"> {
  tecnicas?: { id: string; versao: string }[];
}

export interface MedicaoAgente {
  runId: string;
  projeto: string;
  bancada?: string;
  fase?: string;
  agente: string;
  papel: string;
  tier?: string;
  modelo: string;
  rodada?: number;
  gatilho?: GatilhoExecucao | string;
  custo: number;
  custoTabela?: number;
  turnos?: number;
  tokensInput?: number;
  tokensOutput?: number;
  cacheRead?: number;
  cacheWrite?: number;
  ts: number;
}

export interface FiltroExecucoes {
  projeto?: string;
  bancada?: string;
  desde?: number;
  limite?: number;
}

export interface FiltroAgentes {
  runId?: string;
  projeto?: string;
  bancada?: string;
  fase?: string;
  papel?: string;
  gatilho?: string;
  desde?: number;
  limite?: number;
}

export interface ResumoMetricas {
  amostras: number;
  custoTotal: number;
  custoMedio: number;
  /** 0 a 1 (null sem amostras) */
  taxaSucesso: number | null;
  turnosMedios: number;
  /** custo total dividido pelas execuções bem-sucedidas (null sem amostras ou 0 sucessos) */
  custoPorSucesso: number | null;
  /** fração dos tokens de prompt lidos do cache, 0 a 1 (null sem tokens medidos) */
  taxaCacheTokens: number | null;
  /** "não medido" quando amostras === 0; "medido" quando amostras > 0 */
  estado: "não medido" | "medido";
  /** resumo curto pronto para exibição ("não medido" sem amostras) */
  rotulo: string;
}

export interface Agg {
  n: number;
  custo: number | null;
  ok: number | null;
  turnos: number | null;
  promptTokens?: number | null;
  cacheRead?: number | null;
}

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const r3 = (n: number) => Math.round(n * 1e3) / 1e3;

/**
 * Total de tokens de prompt considerando as duas convenções possíveis: no núcleo (`Usage.input`), `tokensInput` já
 * inclui `cacheRead + cacheWrite`; em entradas cruas de provedor onde `tokensInput < cacheRead + cacheWrite`, soma os
 * três para manter a taxa de cache sempre em [0, 1].
 */
export function totalTokensPrompt(tokensInput: number, cacheRead: number, cacheWrite: number): number {
  const inp = Math.max(0, Number(tokensInput) || 0);
  const cr = Math.max(0, Number(cacheRead) || 0);
  const cw = Math.max(0, Number(cacheWrite) || 0);
  return inp >= cr + cw ? inp : inp + cr + cw;
}

export const resumo = (a: Agg | undefined): ResumoMetricas => {
  const n = Number(a?.n ?? 0);
  const custo = Number(a?.custo ?? 0);
  const ok = Number(a?.ok ?? 0);
  const turnos = Number(a?.turnos ?? 0);
  const promptTokens = Number(a?.promptTokens ?? 0);
  const cacheRead = Number(a?.cacheRead ?? 0);
  const custoTotal = r6(custo);
  const custoMedio = n ? r6(custo / n) : 0;
  const taxaSucesso = n ? r3(ok / n) : null;
  const turnosMedios = n ? r3(turnos / n) : 0;
  const custoPorSucesso = n && ok > 0 ? r6(custo / ok) : null;
  const taxaCacheTokens = promptTokens > 0 ? r3(Math.min(1, cacheRead / promptTokens)) : null;
  const estado = n === 0 ? "não medido" : "medido";
  const rotulo =
    n === 0
      ? "não medido"
      : `${n} ${n === 1 ? "amostra" : "amostras"} · US$ ${custoMedio.toFixed(4)}/exec · ${Math.round((taxaSucesso ?? 0) * 100)}% sucesso`;
  return {
    amostras: n,
    custoTotal,
    custoMedio,
    taxaSucesso,
    turnosMedios,
    custoPorSucesso,
    taxaCacheTokens,
    estado,
    rotulo,
  };
};

const AGG_COLS = (p = "") => {
  const col = (c: string) => (p ? `${p}.${c}` : c);
  return `
    COUNT(*) n,
    SUM(${col("custo")}) custo,
    SUM(${col("sucesso")}) ok,
    SUM(${col("turnos")}) turnos,
    SUM(CASE
      WHEN COALESCE(${col("tokens_input")}, 0) >= COALESCE(${col("cache_read")}, 0) + COALESCE(${col("cache_write")}, 0)
        THEN COALESCE(${col("tokens_input")}, 0)
      ELSE COALESCE(${col("tokens_input")}, 0) + COALESCE(${col("cache_read")}, 0) + COALESCE(${col("cache_write")}, 0)
    END) promptTokens,
    SUM(COALESCE(${col("cache_read")}, 0)) cacheRead
  `;
};

const EXEC_MIGRATIONS: [string, string][] = [
  // Tokens
  ["tokens_input", "INTEGER DEFAULT 0"],
  ["tokens_output", "INTEGER DEFAULT 0"],
  ["cache_read", "INTEGER DEFAULT 0"],
  ["cache_write", "INTEGER DEFAULT 0"],
  ["cache_escrita_primeiro_turno", "INTEGER DEFAULT 0"],
  ["imagens", "INTEGER DEFAULT 0"],
  ["tokens_estimados", "INTEGER DEFAULT 0"],
  // Custo
  ["custo_provedor", "REAL"],
  ["custo_tabela", "REAL"],
  ["fonte_custo", "TEXT"],
  ["custo_verificacao", "REAL DEFAULT 0"],
  // Resultado
  ["fase", "TEXT"],
  ["veredito", "TEXT"],
  ["stop_kind", "TEXT"],
  ["rodadas_verificador", "INTEGER DEFAULT 0"],
  ["sem_alteracoes", "INTEGER DEFAULT 0"],
  ["ajustes_pedidos", "INTEGER DEFAULT 0"],
  ["classe_falha", "TEXT"],
  ["nivel_verificacao", "TEXT"],
  ["gatilho", "TEXT"],
  // Usuário
  ["cartoes_abertos", "INTEGER DEFAULT 0"],
  ["cartoes_respondidos", "INTEGER DEFAULT 0"],
  ["espera_usuario_ms", "INTEGER DEFAULT 0"],
  ["mensagens_usuario", "INTEGER DEFAULT 0"],
  ["tempo_primeiro_artefato_ms", "INTEGER"],
];

function rowToExecucao(e: Record<string, unknown>): MedicaoRegistro {
  const out: MedicaoRegistro = {
    run: String(e.run),
    origem: (e.origem === "chat" ? "chat" : "bancada") as "bancada" | "chat",
    projeto: String(e.projeto),
    modelo: String(e.modelo),
    custo: r6(Number(e.custo ?? 0)),
    sucesso: Boolean(e.sucesso),
    turnos: Number(e.turnos ?? 0),
    status: String(e.status ?? ""),
    ts: Number(e.ts ?? 0),
    tokensInput: Number(e.tokens_input ?? 0),
    tokensOutput: Number(e.tokens_output ?? 0),
    cacheRead: Number(e.cache_read ?? 0),
    cacheWrite: Number(e.cache_write ?? 0),
    cacheEscritaPrimeiroTurno: Number(e.cache_escrita_primeiro_turno ?? 0),
    imagens: Number(e.imagens ?? 0),
    tokensEstimados: Boolean(e.tokens_estimados),
    custoVerificacao: r6(Number(e.custo_verificacao ?? 0)),
    rodadasVerificador: Number(e.rodadas_verificador ?? 0),
    semAlteracoes: Boolean(e.sem_alteracoes),
    ajustesPedidos: Number(e.ajustes_pedidos ?? 0),
    cartoesAbertos: Number(e.cartoes_abertos ?? 0),
    cartoesRespondidos: Number(e.cartoes_respondidos ?? 0),
    esperaUsuarioMs: Number(e.espera_usuario_ms ?? 0),
    mensagensUsuario: Number(e.mensagens_usuario ?? 0),
  };
  if (e.bancada != null && e.bancada !== "") out.bancada = String(e.bancada);
  if (e.fase != null && e.fase !== "") out.fase = String(e.fase);
  if (e.custo_provedor != null) out.custoProvedor = r6(Number(e.custo_provedor));
  if (e.custo_tabela != null) out.custoTabela = r6(Number(e.custo_tabela));
  if (e.fonte_custo != null && e.fonte_custo !== "") out.fonteCusto = String(e.fonte_custo) as FonteCusto;
  if (e.veredito != null && e.veredito !== "") out.veredito = String(e.veredito) as VereditoMedicao;
  if (e.stop_kind != null && e.stop_kind !== "") out.stopKind = String(e.stop_kind);
  if (e.classe_falha != null && e.classe_falha !== "") out.classeFalha = String(e.classe_falha);
  if (e.nivel_verificacao != null && e.nivel_verificacao !== "") out.nivelVerificacao = String(e.nivel_verificacao) as NivelVerificacao;
  if (e.gatilho != null && e.gatilho !== "") out.gatilho = String(e.gatilho) as GatilhoExecucao;
  if (e.tempo_primeiro_artefato_ms != null) out.tempoPrimeiroArtefatoMs = Number(e.tempo_primeiro_artefato_ms);
  return out;
}

function rowToAgente(r: Record<string, unknown>): MedicaoAgente {
  const out: MedicaoAgente = {
    runId: String(r.run_id),
    projeto: String(r.projeto),
    agente: String(r.agente),
    papel: String(r.papel),
    modelo: String(r.modelo),
    rodada: Number(r.rodada ?? 0),
    custo: r6(Number(r.custo ?? 0)),
    turnos: Number(r.turnos ?? 0),
    tokensInput: Number(r.tokens_input ?? 0),
    tokensOutput: Number(r.tokens_output ?? 0),
    cacheRead: Number(r.cache_read ?? 0),
    cacheWrite: Number(r.cache_write ?? 0),
    ts: Number(r.ts ?? 0),
  };
  if (r.bancada != null && r.bancada !== "") out.bancada = String(r.bancada);
  if (r.fase != null && r.fase !== "") out.fase = String(r.fase);
  if (r.tier != null && r.tier !== "") out.tier = String(r.tier);
  if (r.gatilho != null && r.gatilho !== "") out.gatilho = String(r.gatilho);
  if (r.custo_tabela != null) out.custoTabela = r6(Number(r.custo_tabela));
  return out;
}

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
      CREATE TABLE IF NOT EXISTS metricas_agentes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        projeto TEXT NOT NULL,
        bancada TEXT,
        fase TEXT,
        agente TEXT NOT NULL,
        papel TEXT NOT NULL,
        tier TEXT,
        modelo TEXT NOT NULL,
        rodada INTEGER DEFAULT 0,
        gatilho TEXT,
        custo REAL DEFAULT 0,
        custo_tabela REAL,
        turnos INTEGER DEFAULT 0,
        tokens_input INTEGER DEFAULT 0,
        tokens_output INTEGER DEFAULT 0,
        cache_read INTEGER DEFAULT 0,
        cache_write INTEGER DEFAULT 0,
        ts INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS metricas_agentes_run ON metricas_agentes (run_id);
      CREATE INDEX IF NOT EXISTS metricas_agentes_projeto ON metricas_agentes (projeto, bancada);
    `);
    for (const [col, def] of EXEC_MIGRATIONS) {
      try {
        this.db.exec(`ALTER TABLE metricas_execucoes ADD COLUMN ${col} ${def}`);
      } catch {
        /* já existe */
      }
    }
  }

  /** Grava a medição de uma execução (a mesma execução só conta uma vez). Devolve false se já existia. */
  registrar(m: Medicao): boolean {
    const r = this.db
      .prepare(`
        INSERT OR IGNORE INTO metricas_execucoes (
          run, origem, projeto, bancada, fase, modelo, custo, sucesso, turnos, status, ts,
          tokens_input, tokens_output, cache_read, cache_write, cache_escrita_primeiro_turno, imagens, tokens_estimados,
          custo_provedor, custo_tabela, fonte_custo, custo_verificacao,
          veredito, stop_kind, rodadas_verificador, sem_alteracoes, ajustes_pedidos, classe_falha, nivel_verificacao, gatilho,
          cartoes_abertos, cartoes_respondidos, espera_usuario_ms, mensagens_usuario, tempo_primeiro_artefato_ms
        ) VALUES (
          ?,?,?,?,?,?,?,?,?,?,?,
          ?,?,?,?,?,?,?,
          ?,?,?,?,
          ?,?,?,?,?,?,?,?,
          ?,?,?,?,?
        )
      `)
      .run(
        m.run,
        m.origem,
        m.projeto,
        m.bancada ?? null,
        m.fase ?? null,
        m.modelo,
        m.custo,
        m.sucesso ? 1 : 0,
        m.turnos,
        m.status,
        m.ts,
        m.tokensInput ?? 0,
        m.tokensOutput ?? 0,
        m.cacheRead ?? 0,
        m.cacheWrite ?? 0,
        m.cacheEscritaPrimeiroTurno ?? 0,
        m.imagens ?? 0,
        m.tokensEstimados ? 1 : 0,
        m.custoProvedor ?? null,
        m.custoTabela ?? null,
        m.fonteCusto ?? null,
        m.custoVerificacao ?? 0,
        m.veredito ?? null,
        m.stopKind ?? null,
        m.rodadasVerificador ?? 0,
        m.semAlteracoes ? 1 : 0,
        m.ajustesPedidos ?? 0,
        m.classeFalha ?? null,
        m.nivelVerificacao ?? null,
        m.gatilho ?? null,
        m.cartoesAbertos ?? 0,
        m.cartoesRespondidos ?? 0,
        m.esperaUsuarioMs ?? 0,
        m.mensagensUsuario ?? 0,
        m.tempoPrimeiroArtefatoMs ?? null,
      );
    if (!Number(r.changes)) return false;
    const ins = this.db.prepare(`INSERT OR IGNORE INTO metricas_tecnicas (run, tecnica, versao) VALUES (?,?,?)`);
    for (const t of m.tecnicas) ins.run(m.run, t.id, t.versao);
    return true;
  }

  /** Grava uma linha na tabela filha `metricas_agentes` (custo e tokens atribuídos a um agente/papel). */
  registrarAgente(a: MedicaoAgente): number {
    const r = this.db
      .prepare(`
        INSERT INTO metricas_agentes (
          run_id, projeto, bancada, fase, agente, papel, tier, modelo, rodada, gatilho,
          custo, custo_tabela, turnos, tokens_input, tokens_output, cache_read, cache_write, ts
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `)
      .run(
        a.runId,
        a.projeto,
        a.bancada ?? null,
        a.fase ?? null,
        a.agente,
        a.papel,
        a.tier ?? null,
        a.modelo,
        a.rodada ?? 0,
        a.gatilho ?? null,
        a.custo,
        a.custoTabela ?? null,
        a.turnos ?? 0,
        a.tokensInput ?? 0,
        a.tokensOutput ?? 0,
        a.cacheRead ?? 0,
        a.cacheWrite ?? 0,
        a.ts,
      );
    return Number(r.lastInsertRowid);
  }

  /** Lista os agentes registrados para uma execução específica (em ordem cronológica/de rodada). */
  agentesDaExecucao(runId: string): MedicaoAgente[] {
    const rows = this.db
      .prepare(`SELECT * FROM metricas_agentes WHERE run_id = ? ORDER BY rodada ASC, ts ASC, id ASC`)
      .all(runId) as Record<string, unknown>[];
    return rows.map(rowToAgente);
  }

  /** Lista registros da tabela `metricas_agentes` com filtros opcionais. */
  listarAgentes(filtro?: FiltroAgentes): MedicaoAgente[] {
    const where: string[] = [];
    const params: SQLInputValue[] = [];
    if (filtro?.runId !== undefined) {
      where.push("run_id = ?");
      params.push(filtro.runId);
    }
    if (filtro?.projeto !== undefined) {
      where.push("projeto = ?");
      params.push(filtro.projeto);
    }
    if (filtro?.bancada !== undefined) {
      where.push("bancada = ?");
      params.push(filtro.bancada);
    }
    if (filtro?.fase !== undefined) {
      where.push("fase = ?");
      params.push(filtro.fase);
    }
    if (filtro?.papel !== undefined) {
      where.push("papel = ?");
      params.push(filtro.papel);
    }
    if (filtro?.gatilho !== undefined) {
      where.push("gatilho = ?");
      params.push(filtro.gatilho);
    }
    if (filtro?.desde !== undefined) {
      where.push("ts >= ?");
      params.push(filtro.desde);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    let limitSql = "";
    if (filtro?.limite !== undefined) {
      limitSql = " LIMIT ?";
      params.push(Math.max(0, Math.floor(filtro.limite)));
    }
    const rows = this.db
      .prepare(`SELECT * FROM metricas_agentes ${clause} ORDER BY ts DESC, id DESC${limitSql}`)
      .all(...params) as Record<string, unknown>[];
    return rows.map(rowToAgente);
  }

  /** Lista execuções registradas em `metricas_execucoes` com filtros opcionais. */
  listarExecucoes(filtro?: FiltroExecucoes): MedicaoRegistro[] {
    const where: string[] = [];
    const params: SQLInputValue[] = [];
    if (filtro?.projeto !== undefined) {
      where.push("projeto = ?");
      params.push(filtro.projeto);
    }
    if (filtro?.bancada !== undefined) {
      where.push("bancada = ?");
      params.push(filtro.bancada);
    }
    if (filtro?.desde !== undefined) {
      where.push("ts >= ?");
      params.push(filtro.desde);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    let limitSql = "";
    if (filtro?.limite !== undefined) {
      limitSql = " LIMIT ?";
      params.push(Math.max(0, Math.floor(filtro.limite)));
    }
    const rows = this.db
      .prepare(`SELECT * FROM metricas_execucoes ${clause} ORDER BY ts DESC${limitSql}`)
      .all(...params) as Record<string, unknown>[];
    return rows.map(rowToExecucao);
  }

  /** Resumo geral (ou filtrado por projeto/bancada/período). */
  resumo(filtro?: Omit<FiltroExecucoes, "limite">): ResumoMetricas {
    const where: string[] = [];
    const params: SQLInputValue[] = [];
    if (filtro?.projeto !== undefined) {
      where.push("projeto = ?");
      params.push(filtro.projeto);
    }
    if (filtro?.bancada !== undefined) {
      where.push("bancada = ?");
      params.push(filtro.bancada);
    }
    if (filtro?.desde !== undefined) {
      where.push("ts >= ?");
      params.push(filtro.desde);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const row = this.db
      .prepare(`SELECT ${AGG_COLS()} FROM metricas_execucoes ${clause}`)
      .get(...params) as unknown as Agg | undefined;
    return resumo(row);
  }

  /** Resumo de uma técnica: total, por versão (para comparar com a anterior), por modelo e as últimas execuções. */
  daTecnica(id: string) {
    const base = `FROM metricas_tecnicas t JOIN metricas_execucoes e ON e.run = t.run WHERE t.tecnica = ?`;
    const tot = this.db.prepare(`SELECT ${AGG_COLS("e")} ${base}`).get(id) as unknown as Agg;
    const porVersao = (
      this.db
        .prepare(`SELECT t.versao v, ${AGG_COLS("e")} ${base} GROUP BY t.versao ORDER BY MIN(e.ts)`)
        .all(id) as unknown as (Agg & { v: string })[]
    ).map((a) => ({ versao: a.v, ...resumo(a) }));
    const porModelo = (
      this.db
        .prepare(`SELECT e.modelo m, ${AGG_COLS("e")} ${base} GROUP BY e.modelo ORDER BY n DESC`)
        .all(id) as unknown as (Agg & { m: string })[]
    ).map((a) => ({ modelo: a.m, ...resumo(a) }));
    const ultimas = (
      this.db.prepare(`SELECT e.*, t.versao versao ${base} ORDER BY e.ts DESC LIMIT 20`).all(id) as Record<string, unknown>[]
    ).map((e) => ({
      run: e.run,
      origem: e.origem,
      projeto: e.projeto,
      ...(e.bancada ? { bancada: e.bancada } : {}),
      ...(e.fase ? { fase: e.fase } : {}),
      modelo: e.modelo,
      versao: e.versao,
      custo: r6(Number(e.custo)),
      sucesso: !!e.sucesso,
      turnos: Number(e.turnos),
      status: e.status,
      ts: Number(e.ts),
      ...(Number(e.tokens_input) ? { tokensInput: Number(e.tokens_input) } : {}),
      ...(Number(e.tokens_output) ? { tokensOutput: Number(e.tokens_output) } : {}),
      ...(Number(e.cache_read) ? { cacheRead: Number(e.cache_read) } : {}),
      ...(Number(e.cache_write) ? { cacheWrite: Number(e.cache_write) } : {}),
      ...(Number(e.cache_escrita_primeiro_turno) ? { cacheEscritaPrimeiroTurno: Number(e.cache_escrita_primeiro_turno) } : {}),
      ...(Number(e.imagens) ? { imagens: Number(e.imagens) } : {}),
      ...(e.tokens_estimados ? { tokensEstimados: true } : {}),
      ...(e.custo_provedor != null ? { custoProvedor: r6(Number(e.custo_provedor)) } : {}),
      ...(e.custo_tabela != null ? { custoTabela: r6(Number(e.custo_tabela)) } : {}),
      ...(e.fonte_custo ? { fonteCusto: e.fonte_custo } : {}),
      ...(Number(e.custo_verificacao) ? { custoVerificacao: r6(Number(e.custo_verificacao)) } : {}),
      ...(e.veredito ? { veredito: e.veredito } : {}),
      ...(e.stop_kind ? { stopKind: e.stop_kind } : {}),
      ...(Number(e.rodadas_verificador) ? { rodadasVerificador: Number(e.rodadas_verificador) } : {}),
      ...(e.sem_alteracoes ? { semAlteracoes: true } : {}),
      ...(Number(e.ajustes_pedidos) ? { ajustesPedidos: Number(e.ajustes_pedidos) } : {}),
      ...(e.classe_falha ? { classeFalha: e.classe_falha } : {}),
      ...(e.nivel_verificacao ? { nivelVerificacao: e.nivel_verificacao } : {}),
      ...(e.gatilho ? { gatilho: e.gatilho } : {}),
      ...(Number(e.cartoes_abertos) ? { cartoesAbertos: Number(e.cartoes_abertos) } : {}),
      ...(Number(e.cartoes_respondidos) ? { cartoesRespondidos: Number(e.cartoes_respondidos) } : {}),
      ...(Number(e.espera_usuario_ms) ? { esperaUsuarioMs: Number(e.espera_usuario_ms) } : {}),
      ...(Number(e.mensagens_usuario) ? { mensagensUsuario: Number(e.mensagens_usuario) } : {}),
      ...(e.tempo_primeiro_artefato_ms != null ? { tempoPrimeiroArtefatoMs: Number(e.tempo_primeiro_artefato_ms) } : {}),
    }));
    return { ...resumo(tot), porVersao, porModelo, ultimas };
  }

  /** Resumo curto de todas as técnicas com medição (para a lista). */
  resumoPorTecnica(): Map<string, ResumoMetricas> {
    const rows = this.db
      .prepare(`SELECT t.tecnica id, ${AGG_COLS("e")} FROM metricas_tecnicas t JOIN metricas_execucoes e ON e.run = t.run GROUP BY t.tecnica`)
      .all() as unknown as (Agg & { id: string })[];
    return new Map(rows.map((r) => [r.id, resumo(r)]));
  }

  /** Resumo por modelo (todas as execuções). */
  porModelo() {
    return (
      this.db
        .prepare(`SELECT modelo m, ${AGG_COLS()} FROM metricas_execucoes GROUP BY modelo ORDER BY n DESC`)
        .all() as unknown as (Agg & { m: string })[]
    ).map((a) => ({ modelo: a.m, ...resumo(a) }));
  }

  close() {
    this.db.close();
  }
}

/** Alias semântico usado pelos módulos da régua de medição (ECON-02+). */
export { MetricStore as Metricas };

/** Helper funcional exportado para listar execuções de um `MetricStore`. */
export function listarExecucoes(store: MetricStore, filtro?: FiltroExecucoes): MedicaoRegistro[] {
  return store.listarExecucoes(filtro);
}
