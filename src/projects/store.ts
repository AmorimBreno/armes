import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { NIVEIS, type BotaoTrabalho, type CartaoConversa, type Contrato, type Nivel, type Recibo } from "../conversa/tipos.js";
import type { PermissionMode, StopKind, VerificacaoResultado } from "../core/types.js";
import type { Falha } from "../core/falhas.js";
import type { TipoProjeto } from "../workbench/bancada.js";
import type { PlataformaProjeto } from "../workbench/plataformas.js";
import type { EstadoFases, PerguntaArgs } from "./fases.js";
import type { ParecerEstruturado } from "./parecer.js";
import type { NivelVerificacao } from "./verificacao.js";

/** Pergunta em fila quando outra pergunta já está aberta no projeto (DESC-22). */
export interface FilaPerguntaItem {
  id: string;
  benchId: string;
  agente: string;
  args: PerguntaArgs;
  criadaEm: number;
}

/**
 * Persistência dos projetos (tabelas `projects`, `project_benches`, `project_messages`, `project_events`) no mesmo
 * arquivo SQLite do `Store` do núcleo (conexão própria; WAL deixa as duas conviverem). Os gastos reais ficam nas
 * sessões do `Store` (`projeto:<id>:chat`, `projeto:<id>:bancada:<bid>`); aqui fica o que é do projeto.
 */

export type ProjectStatus = "draft" | "running" | "waiting" | "done" | "archived";
export type BenchState = "idle" | "running" | "waiting" | "done" | "nao_se_aplica";

export interface ProjectRow {
  id: string;
  slug: string;
  name: string;
  kind: TipoProjeto;
  /** plataformas selecionadas ou descobertas para o produto (multiplataforma evolutivo) */
  plataformas?: PlataformaProjeto[];
  /** true quando múltiplas plataformas visuais compartilham o mesmo Design System */
  designSystemCompartilhado?: boolean;
  /** nível de verificação escolhido pelo usuário (VERI-07a) */
  verificacao?: NivelVerificacao;
  /** nível do chat simples escolhido pelo usuário; ausente = vale o que `verificacao` diz (lerNivel) */
  nivel?: Nivel;
  /** hash dos scripts/comandos aprovados uma única vez junto do plano (EXEC-03) */
  comandosAprovadosHash?: string;
  /** etapa atual do ciclo de vida do projeto (CHEF-04 / CHEF-16a) */
  ciclo?: { etapa: string; faltas: string[] };
  /** projeto legado já recebeu a mensagem fixa de oferta do Produto (CONT-21) */
  avisoPreProdutoMostrado?: boolean;
  /** CHEF-18 / CHEF-19: estados de integração, revisão final e entrega */
  integracaoOk?: boolean;
  revisaoFinalOk?: boolean;
  entregueEm?: number;
  /** DESC-22: fila persistida de perguntas aguardando a pergunta aberta ser respondida */
  filaPerguntas?: FilaPerguntaItem[];
  /** CHEF-22: caminho absoluto quando o projeto foi aberto de uma pasta existente (nunca apagada ao excluir) */
  pastaExterna?: string;
  /** CHEF-22: false enquanto o usuário não confirmar confiança para rodar comandos/edições na pasta aberta */
  pastaConfiavel?: boolean;
  /** DESC-15: timestamp do último reconhecimento determinístico (F0) gravado */
  reconhecidoEm?: number;
  /** como o chat do projeto funciona: `conversa` = agente principal com especialistas (docs/PLANO-VERSAO-SIMPLES.md); ausente = bancadas */
  modo?: "bancadas" | "conversa";
  /** estado gravado: `draft` até a primeira atividade, depois `running` (o resto é derivado ao montar a visão) */
  status: ProjectStatus;
  summary: string;
  createdAt: number;
  updatedAt: number;
  archived: boolean;
  permissionMode: PermissionMode;
  /** decisões que não são de uma bancada (ex.: decisões de produto) */
  decisions: { q: string; a: string; at: number }[];
  /** aprovações de planos, fases e permissões (separadas de decisions, INC-36) */
  aprovacoes?: { q: string; a: string; kind: Ask["kind"]; bench?: string; at: number }[];
  /** caracteres lidos por read_file e devolvidos pelas outras ferramentas (estimativa de contexto) */
  filesChars: number;
  toolsChars: number;
  /** chefe do projeto: instruções do usuário somadas ao prompt padrão do chefe (src/projects/chefe.ts) */
  chefe?: { instrucoes?: string; conselho?: boolean };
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
  /** proposal = cartão Aprovar/Editar/Recusar; parada/conferencia/portao/verificacao = cartões pós-execução (CHEF-21) */
  kind: "menu" | "approval" | "permission" | "question" | "proposal" | "relay" | "phase" | "parada" | "conferencia" | "portao" | "verificacao" | "limite" | "plano" | "mcp" | "ultracode";
  bench?: string;
  /** a bancada está parada esperando esta resposta */
  pending?: boolean;
  /** id do pedido de permissão (kind permission) ou `<runId>|<stepId>` da aprovação */
  ref?: string;
  /** menu: texto enviado ao chat para cada opção */
  runs?: string[];
  /** relay (chat global): projeto e texto que vão para o chefe do projeto se o usuário confirmar */
  relay?: { projeto: string; texto: string };
  /** cartões do chat simples por nível (kind de mesmo nome) */
  limite?: CartaoConversa["limite"];
  plano?: CartaoConversa["plano"];
  mcp?: CartaoConversa["mcp"];
  ultracode?: CartaoConversa["ultracode"];
  explica?: CartaoConversa["explica"];
  prazoMin?: CartaoConversa["prazoMin"];
  /** quando `picked` foi gravado, em ms */
  respondidaEm?: number;
  /** question/phase (descoberta em fases, src/projects/fases.ts): aceita resposta livre (campo de texto) */
  livre?: boolean;
  /** question do chat simples: nome do especialista que pergunta (conversa direta); ausente = o chefe */
  quem?: string;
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
  /** parada/conferencia/portao: detalhes extras recolhidos no cartão (CHEF-21, INC-04, INC-21) */
  stopKind?: StopKind;
  custo?: string;
  comando?: string;
  detalhe?: string;
  arquivos?: string[];
  veredito?: "aprovado" | "corrigir" | "inconclusivo" | "fail";
  avisos?: string[];
  /** notas informativas (não são alerta): o que o Armes fez, por exemplo, ao abrir uma pasta */
  notas?: string[];
  /** DESC-03: campos novos do cartão de pergunta */
  muda?: string;
  porQueRecomendo?: string;
  tema?: string;
  tipoPergunta?: "escolha" | "intencao" | "conteudo";
  /** DESC-04: suposições visíveis destacadas no cartão */
  suposicoes?: { id: string; tema: string; texto: string; custoSeErrado?: string; mudaProduto?: boolean }[];
  totalSuposicoes?: number;
  /** EXEC-06: linha de evidência executável */
  evidencia?: string;
  /** CHEF-15a: cartão "o que mudou" do caminho direto */
  caminho?: "direto" | "curto" | "bancada" | "entrega" | "contrato";
  /** portao `contrato`: bancada que a resposta recomendada inicia */
  alvo?: string;
  mudou?: { resumo: string; arquivos: string[]; snapshotAntes?: string; snapshotDepois?: string };
  /** DESC-09: sha-256 do plano e artefatos da fase quando o cartão foi aberto */
  hashPlano?: string;
  /** DESC-06: até 7 critérios de aceite P0 em frases simples no cartão do produto/plano */
  aceitesP0?: string[];
  /** VERI-02: parecer estruturado anexado ao cartão */
  parecerEstruturado?: ParecerEstruturado;
  /** DESC-22: posição na fila de perguntas do projeto (ex.: 1 de 3) */
  filaPosicao?: { atual: number; total: number };
  /** CHEF-19: identifica o cartão único de entrega */
  entrega?: boolean;
  /** entrega: assinatura dos arquivos conferidos; se o projeto mudar, o cartão não vale mais */
  assinatura?: string;
}

export interface ProjectMessage {
  id: string;
  from: "me" | "ai";
  t: string;
  ts: number;
  /** bancada que falou (mensagens da execução de uma bancada) */
  bench?: string;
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
  /** diagrama apresentado nesta mensagem (o front mostra o cartão "Ver diagrama"); `diagrams` quando há mais de um */
  diagram?: DiagramRef;
  diagrams?: DiagramRef[];
  /** artefato HTML apresentado nesta mensagem (cartão "Ver artefato"; src/projects/artefatos.ts) */
  artefato?: { id: string; projectId: string; titulo: string; versao: number; benchId?: string; chars?: number };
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
  /** aprovações de fase e permissões da bancada (separadas de decisions, INC-36) */
  aprovacoes?: { q: string; a: string; kind: Ask["kind"]; at: number }[];
  files: string[];
  /** diagramas da bancada; os apresentados pela IA levam `ai`, `source` (chat ou id do agente) e `at` (src/projects/diagrams.ts) */
  diagrams: { id: string; title: string; kind: string; data?: unknown; ai?: boolean; source?: string; at?: number }[];
  pending?: { q: string; opts: string[]; kind: Ask["kind"]; ref?: string; work?: string };
  snapshots: { id: string; label: string; at: number }[];
  lastRun?: { id: string; status: string; reason?: string; stopKind?: StopKind; verificacao?: VerificacaoResultado; endedAt?: number };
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
  /** nível de verificação específico desta bancada (sobrescreve o do projeto, VERI-07a) */
  verificacao?: NivelVerificacao;
  /** motivo quando state === "nao_se_aplica" (DESC-16a) */
  motivoNaoSeAplica?: string;
  /** bancada marcada explicitamente pelo usuário na criação (não sai sozinha sem confirmação, DESC-16a) */
  escolhidaPeloUsuario?: boolean;
  /** último handoff validado gravado (CONT-04) */
  ultimoHandoffId?: string;
  /** linha de evidência executável da última execução (EXEC-06) */
  ultimaEvidencia?: string;
  /** bancada sem fases: snapshot de antes da entrega em aberto (base do diff dos portões); as em fases usam `fase.bases` */
  base?: string;
  /** CONT-06 / CHEF-09: bancada aguardando contrato produzido por outra bancada */
  esperandoContrato?: {
    contratoId: string;
    produtor: string;
    rotulo: string;
    /** alguém já pediu para começar: ela começa sozinha (com este pedido) assim que o contrato existir */
    iniciar?: boolean;
    pedido?: string;
  };
  /** CHEF-11: bancada aguardando sua vez na fila de escrita de código */
  naFila?: { motivo: string; aposBancada: string; pedido?: string };
  /** CHEF-15a: ajuste direto em andamento; no fim a bancada volta ao estado de `antes` e abre o cartão Manter/Desfazer */
  direto?: { pedido: string; snapshot?: string; antes: { state: BenchState; steps: { t: string; done: boolean }[]; files: string[]; fase?: EstadoFases } };
  /** CONT-06: ids de contratos cujo conteúdo mudou depois de consumidos por esta bancada */
  desatualizadaPor?: string[];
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
    // colunas aditivas em bancos antigos (já existente = erro ignorado)
    for (const col of [
      "chefe",
      "extras",
      "aprovacoes",
      "plataformas",
      "design_system_compartilhado",
      "verificacao",
      "comandos_aprovados_hash",
      "ciclo",
      "aviso_pre_produto",
      "integracao_ok",
      "revisao_final_ok",
      "entregue_em",
      "fila_perguntas",
      "pasta_externa",
      "pasta_confiavel",
      "reconhecido_em",
      "modo",
      "nivel",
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
   * Apaga o projeto e tudo o que é dele nestas tabelas (bancadas, mensagens, eventos, quadro), numa transação.
   * Usado por "Excluir projeto" (ProjectManager.excluir, que também apaga a pasta, os artefatos e as sessões) e pelo
   * importador opcional (`--force`). A pasta do projeto não é tocada aqui.
   */
  deleteProject(id: string) {
    this.db.exec("BEGIN");
    try {
      for (const t of ["project_benches", "project_messages", "project_events", "project_boards"]) this.db.prepare(`DELETE FROM ${t} WHERE project_id = ?`).run(id);
      for (const t of ["project_decisions", "project_handoffs", "artefatos_passagem", "project_observations"]) {
        try {
          this.db.prepare(`DELETE FROM ${t} WHERE project_id = ?`).run(id);
        } catch {
          /* tabela opcional ainda não criada */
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
        /* FTS5 opcional */
      }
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
        `INSERT INTO projects (id, slug, name, kind, status, summary, created_at, updated_at, archived, permission_mode, decisions, files_chars, tools_chars, plataformas, design_system_compartilhado, verificacao, comandos_aprovados_hash, ciclo, aviso_pre_produto, integracao_ok, revisao_final_ok, entregue_em, fila_perguntas, pasta_externa, pasta_confiavel, reconhecido_em, modo, nivel)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        p.id, p.slug, p.name, p.kind, p.status, p.summary, p.createdAt, p.updatedAt, p.archived ? 1 : 0, p.permissionMode,
        J(p.decisions), p.filesChars, p.toolsChars,
        p.plataformas ? J(p.plataformas) : null,
        p.designSystemCompartilhado !== undefined ? (p.designSystemCompartilhado ? "1" : "0") : null,
        p.verificacao ?? null,
        p.comandosAprovadosHash ?? null,
        p.ciclo ? J(p.ciclo) : null,
        p.avisoPreProdutoMostrado ? "1" : null,
        p.integracaoOk ? "1" : null,
        p.revisaoFinalOk ? "1" : null,
        p.entregueEm !== undefined ? String(p.entregueEm) : null,
        p.filaPerguntas?.length ? J(p.filaPerguntas) : null,
        p.pastaExterna ?? null,
        p.pastaConfiavel !== undefined ? (p.pastaConfiavel ? "1" : "0") : null,
        p.reconhecidoEm !== undefined ? String(p.reconhecidoEm) : null,
        p.modo ?? null,
        p.nivel ?? null,
      );
  }

  updateProject(p: ProjectRow) {
    this.db
      .prepare(
        `UPDATE projects SET name=?, kind=?, status=?, summary=?, updated_at=?, archived=?, permission_mode=?, decisions=?, files_chars=?, tools_chars=?, chefe=?, extras=?, aprovacoes=?, plataformas=?, design_system_compartilhado=?, verificacao=?, comandos_aprovados_hash=?, ciclo=?, aviso_pre_produto=?, integracao_ok=?, revisao_final_ok=?, entregue_em=?, fila_perguntas=?, pasta_externa=?, pasta_confiavel=?, reconhecido_em=?, modo=?, nivel=? WHERE id=?`,
      )
      .run(
        p.name, p.kind, p.status, p.summary, p.updatedAt, p.archived ? 1 : 0, p.permissionMode,
        J(p.decisions), p.filesChars, p.toolsChars,
        p.chefe ? J(p.chefe) : null, p.extras ? J(p.extras) : null,
        p.aprovacoes?.length ? J(p.aprovacoes) : null,
        p.plataformas ? J(p.plataformas) : null,
        p.designSystemCompartilhado !== undefined ? (p.designSystemCompartilhado ? "1" : "0") : null,
        p.verificacao ?? null,
        p.comandosAprovadosHash ?? null,
        p.ciclo ? J(p.ciclo) : null,
        p.avisoPreProdutoMostrado ? "1" : null,
        p.integracaoOk ? "1" : null,
        p.revisaoFinalOk ? "1" : null,
        p.entregueEm !== undefined ? String(p.entregueEm) : null,
        p.filaPerguntas?.length ? J(p.filaPerguntas) : null,
        p.pastaExterna ?? null,
        p.pastaConfiavel !== undefined ? (p.pastaConfiavel ? "1" : "0") : null,
        p.reconhecidoEm !== undefined ? String(p.reconhecidoEm) : null,
        p.modo ?? null,
        p.nivel ?? null,
        p.id,
      );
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
      ...(r.aprovacoes ? { aprovacoes: P(r.aprovacoes, []) } : {}),
      ...(r.plataformas ? { plataformas: P(r.plataformas, undefined) } : {}),
      ...(r.design_system_compartilhado != null ? { designSystemCompartilhado: r.design_system_compartilhado === "1" || r.design_system_compartilhado === 1 } : {}),
      ...(r.verificacao ? { verificacao: r.verificacao as NivelVerificacao } : {}),
      ...(r.comandos_aprovados_hash ? { comandosAprovadosHash: String(r.comandos_aprovados_hash) } : {}),
      ...(r.ciclo ? { ciclo: P(r.ciclo, undefined) } : {}),
      ...(r.aviso_pre_produto === "1" || r.aviso_pre_produto === 1 ? { avisoPreProdutoMostrado: true } : {}),
      ...(r.integracao_ok === "1" || r.integracao_ok === 1 ? { integracaoOk: true } : {}),
      ...(r.revisao_final_ok === "1" || r.revisao_final_ok === 1 ? { revisaoFinalOk: true } : {}),
      ...(r.entregue_em != null && r.entregue_em !== "" ? { entregueEm: Number(r.entregue_em) } : {}),
      ...(r.fila_perguntas ? { filaPerguntas: P(r.fila_perguntas, []) } : {}),
      ...(r.pasta_externa ? { pastaExterna: String(r.pasta_externa) } : {}),
      ...(r.pasta_confiavel != null ? { pastaConfiavel: r.pasta_confiavel === "1" || r.pasta_confiavel === 1 } : {}),
      ...(r.reconhecido_em != null && r.reconhecido_em !== "" ? { reconhecidoEm: Number(r.reconhecido_em) } : {}),
      ...(r.modo === "conversa" || r.modo === "bancadas" ? { modo: r.modo } : {}),
      ...((NIVEIS as readonly unknown[]).includes(r.nivel) ? { nivel: r.nivel as Nivel } : {}),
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
