import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { lerNivel } from "../conversa/niveis.js";
import type { BotaoTrabalho, CartaoConversa, Contrato, Nivel, Recibo } from "../conversa/tipos.js";
import { comFalha, type Falha } from "../core/falhas.js";
import type { PermissionMode } from "../core/types.js";
import type { PlataformaProjeto, TipoProjeto } from "../workbench/plataformas.js";
import type { CorDoChefe } from "./chefe.js";

/**
 * Persistência dos projetos (tabelas `projects`, `project_messages`, `project_events`, `project_boards`) no mesmo
 * arquivo SQLite do `Store` do núcleo (conexão própria; WAL deixa as duas conviverem). Bancos de versões antigas têm
 * colunas e tabelas a mais, das bancadas: ficam onde estão, sem uso.
 */

export type ProjectStatus = "draft" | "running" | "waiting" | "done" | "archived";

/**
 * O que a linha é, quando não é um projeto:
 * - `conversa`: outra conversa de um projeto (`pai`). Usa a pasta, o quadro, as instruções e as permissões dele.
 * - `pasta`: conversa solta numa pasta do computador (`pastaExterna`).
 * - `chat`: conversa sem pasta do computador; o que ela produz fica numa pasta privada do Armes.
 */
export const TIPOS_CONVERSA = ["conversa", "pasta", "chat"] as const;
export type TipoConversa = (typeof TIPOS_CONVERSA)[number];

export interface ProjectRow {
  id: string;
  slug: string;
  name: string;
  /** ausente = projeto */
  tipo?: TipoConversa;
  /** só em `conversa`: o projeto dela */
  pai?: string;
  /** só em `conversa`, lido do projeto: nome, pasta e o que mais ela divide com ele (ver `comOProjeto`) */
  projeto?: { nome: string; slug: string };
  kind: TipoProjeto;
  /** plataformas selecionadas ou descobertas para o produto (multiplataforma evolutivo) */
  plataformas?: PlataformaProjeto[];
  /** true quando múltiplas plataformas visuais compartilham o mesmo Design System */
  designSystemCompartilhado?: boolean;
  /** nível escolhido pelo usuário; ausente = Médio */
  nivel?: Nivel;
  /** hash dos scripts/comandos aprovados uma única vez junto do plano (EXEC-03) */
  comandosAprovadosHash?: string;
  /** CHEF-22: caminho absoluto quando o projeto foi aberto de uma pasta existente (nunca apagada ao excluir) */
  pastaExterna?: string;
  /** CHEF-22: false enquanto o usuário não confirmar confiança para rodar comandos/edições na pasta aberta */
  pastaConfiavel?: boolean;
  /** DESC-15: timestamp do último reconhecimento determinístico (F0) gravado */
  reconhecidoEm?: number;
  /** estado gravado: `draft` até a primeira atividade, depois `running` (o resto é derivado ao montar a visão) */
  status: ProjectStatus;
  summary: string;
  createdAt: number;
  updatedAt: number;
  archived: boolean;
  permissionMode: PermissionMode;
  /** chefe do projeto: a cor dele e as instruções do usuário, somadas ao prompt padrão (src/projects/chefe.ts) */
  chefe?: { instrucoes?: string; conselho?: boolean; cor?: CorDoChefe };
}

/** Tipos de pergunta que o app ainda responde. Os outros, de versões antigas, são fechados ao abrir (ProjectManager). */
export const TIPOS_DE_PERGUNTA = ["permission", "question", "portao", "limite", "plano", "mcp", "ultracode"] as const;

/** Pergunta aberta: permissão de ferramenta, pergunta do chefe ou de um especialista, ou um dos cartões do chat. */
export interface Ask {
  q: string;
  opts: string[];
  picked: string | null;
  /** portao = confiar na pasta aberta */
  kind: (typeof TIPOS_DE_PERGUNTA)[number];
  /** alguém está parado esperando esta resposta */
  pending?: boolean;
  /** id do pedido na conversa, ou `confiar-pasta` */
  ref?: string;
  /** cartões do chat por nível (kind de mesmo nome) */
  limite?: CartaoConversa["limite"];
  plano?: CartaoConversa["plano"];
  mcp?: CartaoConversa["mcp"];
  ultracode?: CartaoConversa["ultracode"];
  explica?: CartaoConversa["explica"];
  prazoMin?: CartaoConversa["prazoMin"];
  /** quando `picked` foi gravado, em ms */
  respondidaEm?: number;
  /** aceita resposta escrita */
  livre?: boolean;
  /** nome do especialista que pergunta (conversa direta); ausente = o chefe */
  quem?: string;
  /** a opção que o agente recomenda (o front destaca) */
  recomendada?: string;
  /** resposta escrita pelo usuário */
  texto?: string;
  /** portao: o que o Armes viu na pasta, os alertas e o que ele já fez nela */
  resumo?: string;
  avisos?: string[];
  notas?: string[];
}

export interface ProjectMessage {
  id: string;
  from: "me" | "ai";
  t: string;
  ts: number;
  /** chat simples: o especialista que fala (o front mostra o nome e o rosto do papel); ausente = o chefe */
  quem?: { nome: string; papel: string };
  /** aviso do sistema (erro, modo de permissão), não uma resposta do modelo */
  system?: boolean;
  /** mensagem do usuário esperando na fila (o chat estava ocupado) / descartada pelo Parar */
  queued?: boolean;
  discarded?: boolean;
  /** chat simples: escrita na caixa com um cartão aberto, e usada como a resposta dele */
  entendida?: "pergunta" | "plano";
  ask?: Ask;
  /** artefato HTML apresentado nesta mensagem (cartão "Ver artefato"; src/projects/artefatos.ts) */
  artefato?: { id: string; projectId: string; titulo: string; versao: number; chars?: number };
  /** a execução parou por erro ou limite: título, causa, o que fazer e link (src/core/falhas.ts) */
  falha?: Falha;
  /** imagens que o usuário colou na mensagem (caminhos em referencias/) */
  anexos?: string[];
  /** chat simples por nível: src/conversa/tipos.ts, MensagemConversa */
  nivel?: Nivel;
  soNesta?: boolean;
  trabalho?: string;
  recibo?: Recibo;
  contrato?: Contrato;
  acoes?: BotaoTrabalho[];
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
        created_at INTEGER, updated_at INTEGER, archived INTEGER DEFAULT 0, permission_mode TEXT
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
    // colunas aditivas em bancos antigos (já existente = erro ignorado)
    for (const col of [
      "chefe",
      "plataformas",
      "design_system_compartilhado",
      "comandos_aprovados_hash",
      "pasta_externa",
      "pasta_confiavel",
      "reconhecido_em",
      "nivel",
      "tipo",
      "pai",
    ]) {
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
   * Apaga o projeto e tudo o que é dele nestas tabelas (mensagens, eventos, quadro), numa transação.
   * Usado por "Excluir projeto" (ProjectManager.excluir, que também apaga a pasta, os artefatos e as sessões). A pasta do projeto não é tocada aqui.
   */
  deleteProject(id: string) {
    this.db.exec("BEGIN");
    try {
      for (const t of ["project_messages", "project_events", "project_boards"]) this.db.prepare(`DELETE FROM ${t} WHERE project_id = ?`).run(id);
      // tabelas do fluxo de bancadas, só em bancos antigos
      for (const t of ["project_benches", "project_decisions", "project_handoffs", "artefatos_passagem", "project_observations"]) {
        try {
          this.db.prepare(`DELETE FROM ${t} WHERE project_id = ?`).run(id);
        } catch {
          /* banco novo: a tabela não existe */
        }
      }
      try {
        this.db.prepare("DELETE FROM conversa_processos WHERE projeto = ?").run(id);
      } catch {
        /* só existe depois da primeira subida do servidor */
      }
      try {
        this.db.prepare("DELETE FROM conversa_mcp WHERE projeto = ?").run(id);
      } catch {
        /* só existe depois que o gerente de projetos abriu o banco */
      }
      try {
        this.db.prepare("DELETE FROM project_memoria_fts WHERE project_id = ?").run(id);
      } catch {
        /* idem */
      }
      this.db.prepare("DELETE FROM projects WHERE id = ?").run(id);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  // ---------------------------------------------------------------- projetos

  /** As colunas de um projeto, fora id, slug e data de criação, que não mudam. */
  private colunas(p: ProjectRow): Record<string, string | number | null> {
    const sim = (v: boolean | undefined) => (v === undefined ? null : v ? "1" : "0");
    // o que a conversa divide com o projeto só se grava no projeto: uma cópia velha aqui não pode mudar nada
    if (p.pai) return { name: p.name, kind: p.kind, status: p.status, summary: p.summary, updated_at: p.updatedAt, archived: p.archived ? 1 : 0, nivel: p.nivel ?? null, tipo: p.tipo ?? null, pai: p.pai };
    return {
      name: p.name,
      kind: p.kind,
      status: p.status,
      summary: p.summary,
      updated_at: p.updatedAt,
      archived: p.archived ? 1 : 0,
      permission_mode: p.permissionMode,
      chefe: p.chefe ? J(p.chefe) : null,
      plataformas: p.plataformas ? J(p.plataformas) : null,
      design_system_compartilhado: sim(p.designSystemCompartilhado),
      comandos_aprovados_hash: p.comandosAprovadosHash ?? null,
      pasta_externa: p.pastaExterna ?? null,
      pasta_confiavel: sim(p.pastaConfiavel),
      reconhecido_em: p.reconhecidoEm !== undefined ? String(p.reconhecidoEm) : null,
      nivel: p.nivel ?? null,
      tipo: p.tipo ?? null,
      pai: null,
    };
  }

  /** A conversa como o app a usa: a pasta, a confiança, as permissões e as instruções são sempre as do projeto, lidas agora. */
  private comOProjeto(c: ProjectRow, pai: ProjectRow | undefined): ProjectRow {
    if (!pai) return c;
    const { kind, plataformas, designSystemCompartilhado, permissionMode, pastaExterna, pastaConfiavel, chefe, comandosAprovadosHash, reconhecidoEm } = pai;
    return {
      ...c,
      kind,
      permissionMode,
      ...(plataformas ? { plataformas } : {}),
      ...(designSystemCompartilhado !== undefined ? { designSystemCompartilhado } : {}),
      ...(pastaExterna ? { pastaExterna } : {}),
      ...(pastaConfiavel !== undefined ? { pastaConfiavel } : {}),
      ...(chefe ? { chefe } : {}),
      ...(comandosAprovadosHash ? { comandosAprovadosHash } : {}),
      ...(reconhecidoEm !== undefined ? { reconhecidoEm } : {}),
      // projeto arquivado leva as conversas junto, e elas voltam com ele
      archived: c.archived || pai.archived,
      projeto: { nome: pai.name, slug: pai.slug },
    };
  }

  insertProject(p: ProjectRow) {
    const c = { id: p.id, slug: p.slug, created_at: p.createdAt, ...this.colunas(p) };
    this.db.prepare(`INSERT INTO projects (${Object.keys(c).join(", ")}) VALUES (${Object.keys(c).map(() => "?").join(",")})`).run(...Object.values(c));
  }

  updateProject(p: ProjectRow) {
    const c = this.colunas(p);
    this.db.prepare(`UPDATE projects SET ${Object.keys(c).map((k) => `${k}=?`).join(", ")} WHERE id=?`).run(...Object.values(c), p.id);
  }

  getProject(id: string): ProjectRow | undefined {
    const r = this.db.prepare("SELECT * FROM projects WHERE id = ?").get(id) as any;
    if (!r) return undefined;
    const p = this.toProject(r);
    return p.pai ? this.comOProjeto(p, this.getProject(p.pai)) : p;
  }

  /** As outras conversas de um projeto, da mais nova para a mais antiga. */
  conversasDe(pai: string): ProjectRow[] {
    const dono = this.getProject(pai);
    return (this.db.prepare("SELECT * FROM projects WHERE pai = ? ORDER BY updated_at DESC, rowid DESC").all(pai) as any[]).map((r) => this.comOProjeto(this.toProject(r), dono));
  }

  slugTaken(slug: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM projects WHERE slug = ?").get(slug);
  }

  listProjects(): ProjectRow[] {
    const todos = (this.db.prepare("SELECT * FROM projects ORDER BY updated_at DESC, rowid DESC").all() as any[]).map((r) => this.toProject(r));
    const porId = new Map(todos.map((p) => [p.id, p]));
    return todos.map((p) => (p.pai ? this.comOProjeto(p, porId.get(p.pai)) : p));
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
      ...((TIPOS_CONVERSA as readonly unknown[]).includes(r.tipo) ? { tipo: r.tipo as TipoConversa } : {}),
      ...(r.pai ? { pai: String(r.pai) } : {}),
      ...(r.chefe ? { chefe: P(r.chefe, {}) } : {}),
      ...(r.plataformas ? { plataformas: P(r.plataformas, undefined) } : {}),
      ...(r.design_system_compartilhado != null ? { designSystemCompartilhado: r.design_system_compartilhado === "1" || r.design_system_compartilhado === 1 } : {}),
      ...(r.comandos_aprovados_hash ? { comandosAprovadosHash: String(r.comandos_aprovados_hash) } : {}),
      ...(r.pasta_externa ? { pastaExterna: String(r.pasta_externa) } : {}),
      ...(r.pasta_confiavel != null ? { pastaConfiavel: r.pasta_confiavel === "1" || r.pasta_confiavel === 1 } : {}),
      ...(r.reconhecido_em != null && r.reconhecido_em !== "" ? { reconhecidoEm: Number(r.reconhecido_em) } : {}),
      // projeto de antes dos cinco níveis: vale o que a coluna antiga diz
      ...(r.nivel || r.verificacao ? { nivel: lerNivel(r.nivel || r.verificacao) } : {}),
    };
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
    return rows.reverse().map((r) => comFalha(JSON.parse(r.payload) as ProjectMessage));
  }

  getMessage(projectId: string, id: string): ProjectMessage | undefined {
    const r = this.db.prepare("SELECT payload FROM project_messages WHERE project_id = ? AND id = ?").get(projectId, id) as any;
    return r ? comFalha(JSON.parse(r.payload) as ProjectMessage) : undefined;
  }

  /** Leva a conversa inteira de um id para outro, com a ordem que tinha. */
  moverConversa(de: string, para: string) {
    this.db.exec("BEGIN");
    try {
      for (const t of ["project_messages", "project_events"]) this.db.prepare(`UPDATE ${t} SET project_id = ? WHERE project_id = ?`).run(para, de);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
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
