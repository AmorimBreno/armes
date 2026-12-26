import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Message } from "@earendil-works/pi-ai";
import { ENTRE_O_APP_E_O_AGENTE } from "./eventos.js";
import type { Esforco, Nivel } from "./tipos.js";

/**
 * Registro ligado das delegações (docs/PLANO-VERSAO-SIMPLES.md, 3.10) e o histórico do agente principal.
 * Cada mensagem do usuário abre um nó raiz (o principal); cada delegação é um nó filho, com o pedido, a entrega,
 * as ferramentas, tokens, custo, modelo (e se foi o de reserva) e as conferências que dispararam.
 */

export interface ItemFerramenta {
  nome: string;
  resumo: string;
  status: string;
  ms: number;
}

export interface NoRegistro {
  id: string;
  projeto: string;
  /** mensagem do usuário que originou tudo */
  mensagem: string;
  /** nó pai (vazio = o principal desta mensagem) */
  pai: string;
  agente: string;
  pedido?: unknown;
  entrega?: unknown;
  estado: "rodando" | "ok" | "parcial" | "falhou" | "parado";
  modelo: string;
  reserva?: string;
  /** nível do trabalho e esforço do modelo; ausentes nos nós de antes de o app gravar isso */
  nivel?: Nivel;
  esforco?: Esforco;
  input: number;
  output: number;
  /** ausente = não foi registrado, que não é o mesmo que zero */
  cacheRead?: number;
  cacheWrite?: number;
  custoUsd: number;
  turnos: number;
  inicio: number;
  fim?: number;
  ferramentas: ItemFerramenta[];
  disparos: string[];
}

const J = <T>(s: unknown, d: T): T => {
  if (typeof s !== "string" || !s) return d;
  try {
    return JSON.parse(s) as T;
  } catch {
    return d;
  }
};

const MAX_FERRAMENTAS = 400;

export class RegistroConversa {
  private db: DatabaseSync;
  private proprio: boolean;

  /** `path`: arquivo SQLite (ou ":memory:"); ou a conexão já aberta do projeto (não é fechada aqui). */
  constructor(path: string | DatabaseSync) {
    if (typeof path === "string" && path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.proprio = typeof path === "string";
    this.db = typeof path === "string" ? new DatabaseSync(path) : path;
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS conversa_nos (
        id TEXT PRIMARY KEY, projeto TEXT, mensagem TEXT, pai TEXT, agente TEXT, pedido TEXT, entrega TEXT, estado TEXT,
        modelo TEXT, reserva TEXT, input INTEGER DEFAULT 0, output INTEGER DEFAULT 0, custo REAL DEFAULT 0, turnos INTEGER DEFAULT 0,
        inicio INTEGER, fim INTEGER, ferramentas TEXT DEFAULT '[]', disparos TEXT DEFAULT '[]'
      );
      CREATE INDEX IF NOT EXISTS conversa_nos_projeto ON conversa_nos (projeto, inicio);
      CREATE TABLE IF NOT EXISTS conversa_historico (projeto TEXT PRIMARY KEY, mensagens TEXT, atualizado INTEGER);
    `);
    this.acrescentar("conversa_nos", [["nivel", "TEXT"], ["esforco", "TEXT"], ["cache_read", "INTEGER"], ["cache_write", "INTEGER"]]);
    this.acrescentar("conversa_historico", [["prefixo", "TEXT"], ["fila", "TEXT"]]);
  }

  /** Banco de uma versão anterior não tem as colunas novas. */
  private acrescentar(tabela: string, colunas: [nome: string, tipo: string][]) {
    const tem = new Set((this.db.prepare(`PRAGMA table_info(${tabela})`).all() as { name: string }[]).map((c) => c.name));
    for (const [nome, tipo] of colunas) if (!tem.has(nome)) this.db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${nome} ${tipo}`);
  }

  close() {
    if (this.proprio) this.db.close();
  }

  abrir(n: Omit<NoRegistro, "ferramentas" | "disparos" | "input" | "output" | "custoUsd" | "turnos" | "estado"> & Partial<NoRegistro>) {
    this.db
      .prepare(
        `INSERT INTO conversa_nos (id, projeto, mensagem, pai, agente, pedido, estado, modelo, inicio, nivel, esforco, ferramentas, disparos)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,'[]','[]')`,
      )
      .run(n.id, n.projeto, n.mensagem, n.pai, n.agente, n.pedido === undefined ? null : JSON.stringify(n.pedido), "rodando", n.modelo, n.inicio, n.nivel ?? null, n.esforco ?? null);
  }

  private get(id: string): NoRegistro | undefined {
    const r = this.db.prepare("SELECT * FROM conversa_nos WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    return r ? this.deLinha(r) : undefined;
  }

  ferramenta(id: string, item: ItemFerramenta) {
    const n = this.get(id);
    if (!n || n.ferramentas.length >= MAX_FERRAMENTAS) return;
    // o app pediu para completar: para quem lê, nada falhou
    const status = item.status === "error" && ENTRE_O_APP_E_O_AGENTE.has(item.nome) ? "devolvida" : item.status;
    n.ferramentas.push({ ...item, status, resumo: item.resumo.slice(0, 300) });
    this.db.prepare("UPDATE conversa_nos SET ferramentas = ? WHERE id = ?").run(JSON.stringify(n.ferramentas), id);
  }

  disparo(id: string, texto: string) {
    const n = this.get(id);
    if (!n) return;
    n.disparos.push(texto.slice(0, 500));
    this.db.prepare("UPDATE conversa_nos SET disparos = ? WHERE id = ?").run(JSON.stringify(n.disparos), id);
  }

  /** Atualiza uso e modelo enquanto roda (a árvore mostra o custo ao vivo). */
  uso(id: string, u: { input: number; output: number; custoUsd: number; turnos: number; modelo?: string; reserva?: string; cacheRead?: number; cacheWrite?: number }) {
    this.db
      .prepare("UPDATE conversa_nos SET input = ?, output = ?, custo = ?, turnos = ?, modelo = COALESCE(?, modelo), reserva = COALESCE(?, reserva), cache_read = COALESCE(?, cache_read), cache_write = COALESCE(?, cache_write) WHERE id = ?")
      .run(u.input, u.output, u.custoUsd, u.turnos, u.modelo ?? null, u.reserva ?? null, u.cacheRead ?? null, u.cacheWrite ?? null, id);
  }

  fechar(id: string, f: { estado: NoRegistro["estado"]; entrega?: unknown }) {
    this.db.prepare("UPDATE conversa_nos SET estado = ?, entrega = ?, fim = ? WHERE id = ?").run(f.estado, f.entrega === undefined ? null : JSON.stringify(f.entrega), Date.now(), id);
  }

  /** Nós ainda "rodando" de um projeto (o app fechou no meio): viram "parado". */
  fecharAbertos(projeto: string) {
    this.db.prepare("UPDATE conversa_nos SET estado = 'parado', fim = ? WHERE projeto = ? AND estado = 'rodando'").run(Date.now(), projeto);
  }

  private deLinha(r: Record<string, unknown>): NoRegistro {
    return {
      id: String(r.id),
      projeto: String(r.projeto),
      mensagem: String(r.mensagem ?? ""),
      pai: String(r.pai ?? ""),
      agente: String(r.agente),
      ...(r.pedido ? { pedido: J(r.pedido, undefined) } : {}),
      ...(r.entrega ? { entrega: J(r.entrega, undefined) } : {}),
      estado: String(r.estado) as NoRegistro["estado"],
      modelo: String(r.modelo ?? ""),
      ...(r.reserva ? { reserva: String(r.reserva) } : {}),
      ...(r.nivel ? { nivel: String(r.nivel) as Nivel } : {}),
      ...(r.esforco ? { esforco: String(r.esforco) as Esforco } : {}),
      input: Number(r.input ?? 0),
      output: Number(r.output ?? 0),
      ...(r.cache_read != null ? { cacheRead: Number(r.cache_read) } : {}),
      ...(r.cache_write != null ? { cacheWrite: Number(r.cache_write) } : {}),
      custoUsd: Number(r.custo ?? 0),
      turnos: Number(r.turnos ?? 0),
      inicio: Number(r.inicio ?? 0),
      ...(r.fim ? { fim: Number(r.fim) } : {}),
      ferramentas: J(r.ferramentas, []),
      disparos: J(r.disparos, []),
    };
  }

  nos(projeto: string, limite = 500): NoRegistro[] {
    const rs = this.db.prepare("SELECT * FROM conversa_nos WHERE projeto = ? ORDER BY inicio DESC LIMIT ?").all(projeto, limite) as Record<string, unknown>[];
    return rs.map((r) => this.deLinha(r)).reverse();
  }

  /** Árvore por mensagem: o nó do principal com os filhos (delegações) dentro. */
  arvore(projeto: string, limite = 500) {
    const nos = this.nos(projeto, limite);
    const filhos = new Map<string, NoRegistro[]>();
    for (const n of nos) if (n.pai) filhos.set(n.pai, [...(filhos.get(n.pai) ?? []), n]);
    type No = NoRegistro & { filhos: No[] };
    const montar = (n: NoRegistro): No => ({ ...n, filhos: (filhos.get(n.id) ?? []).map(montar) });
    return nos.filter((n) => !n.pai).map(montar);
  }

  /** Soma do gasto de todos os agentes da conversa do projeto. */
  custoTotal(projeto: string): number {
    const r = this.db.prepare("SELECT COALESCE(SUM(custo), 0) AS c FROM conversa_nos WHERE projeto = ?").get(projeto) as { c: number };
    return Number(r.c) || 0;
  }

  removerProjeto(projeto: string) {
    this.db.prepare("DELETE FROM conversa_nos WHERE projeto = ?").run(projeto);
    this.db.prepare("DELETE FROM conversa_historico WHERE projeto = ?").run(projeto);
  }

  historico(projeto: string): Message[] {
    const r = this.db.prepare("SELECT mensagens FROM conversa_historico WHERE projeto = ?").get(projeto) as { mensagens?: string } | undefined;
    return J<Message[]>(r?.mensagens, []);
  }

  salvarHistorico(projeto: string, mensagens: Message[]) {
    this.db
      .prepare(
        `INSERT INTO conversa_historico (projeto, mensagens, atualizado) VALUES (?,?,?)
         ON CONFLICT(projeto) DO UPDATE SET mensagens = excluded.mensagens, atualizado = excluded.atualizado`,
      )
      .run(projeto, JSON.stringify(mensagens), Date.now());
  }

  /** Começo do pedido do Chefe, igual em todas as mensagens para o cache valer; `undefined` = ainda não foi montado. */
  prefixo(projeto: string): string | undefined {
    const r = this.db.prepare("SELECT prefixo FROM conversa_historico WHERE projeto = ?").get(projeto) as { prefixo?: string | null } | undefined;
    return r?.prefixo ?? undefined;
  }

  /** Não mexe no histórico: na primeira mensagem o prefixo é salvo antes de haver um. */
  salvarPrefixo(projeto: string, prefixo: string) {
    this.gravar("prefixo", projeto, prefixo);
  }

  /** Mensagens que esperavam a vez, como quem chama as guardou: se o app fechar, a pessoa fica sabendo que não rodaram. */
  fila<T>(projeto: string): T[] {
    const r = this.db.prepare("SELECT fila FROM conversa_historico WHERE projeto = ?").get(projeto) as { fila?: string | null } | undefined;
    const l = J<unknown>(r?.fila, []);
    return Array.isArray(l) ? (l as T[]) : [];
  }

  salvarFila(projeto: string, fila: readonly unknown[]) {
    this.gravar("fila", projeto, fila.length ? JSON.stringify(fila) : null);
  }

  private gravar(coluna: "prefixo" | "fila", projeto: string, valor: string | null) {
    this.db
      .prepare(
        `INSERT INTO conversa_historico (projeto, ${coluna}, atualizado) VALUES (?,?,?)
         ON CONFLICT(projeto) DO UPDATE SET ${coluna} = excluded.${coluna}, atualizado = excluded.atualizado`,
      )
      .run(projeto, valor, Date.now());
  }
}
