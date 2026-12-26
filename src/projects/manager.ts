import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import type { AuditLog } from "../agent/permissions.js";
import type { Ajustes } from "../ajustes/index.js";
import { RegistroConversa } from "../conversa/registro.js";
import type { CapacidadesDesktop, Nivel, RepositorioTrabalhos } from "../conversa/tipos.js";
import { RepositorioSqlite } from "../conversa/trabalho.js";
import type { ContaDoMes, UsoDoMes } from "../core/conta-mes.js";
import { emDolares } from "../core/dinheiro.js";
import type { Llm } from "../core/llm.js";
import { PROJECT_SESSION_PREFIX, type Store } from "../core/store.js";
import { PERMISSION_MODES, type ArmesConfig, type PermissionMode } from "../core/types.js";
import { profilesOf } from "../providers/index.js";
import { relatorioCustos, resumoCustosParaChefe } from "../tecnicas/custos.js";
import type { Medicao } from "../tecnicas/metricas.js";
import { createSnapshot, diffSnapshot, restoreSnapshot, sameTree } from "../workbench/git-snapshot.js";
import {
  normalizarPlataformas,
  plataformasDoTipo,
  PLATAFORMAS_PROJETO,
  temDesignSystemCompartilhado,
  tipoPrimarioDasPlataformas,
  TIPOS_PROJETO,
  type PlataformaProjeto,
  type TipoProjeto,
} from "../workbench/plataformas.js";
import { garantirGitignoreExistente, inspecionarPastaExistente, validarDiretorioExistente } from "./abrir-pasta.js";
import { ferramentasDoArmes, GLOBAL_ID, GLOBAL_SESSION_ID, type CartaoProjeto, type PendenciaGlobal } from "./armes.js";
import { Artefatos, GLOBAL_ESCOPO } from "./artefatos.js";
import { estadoDoChat, MAX_INSTRUCOES, nomeDeQuemFala, nomeDoChefe, sortearCor, textoDoResumo, type ResumoEstado } from "./chefe.js";
import { ConversasDoProjeto, type BuscaDoChat, type EscolhasDaMensagem } from "./conversa-projeto.js";
import { IGNORE_DAS_PASTAS, IGNORE_DAS_SENHAS, listTree, ProjectFileError, readProjectFile, safeResolve } from "./files.js";
import { lerImagem, salvarReferencia } from "./imagens.js";
import { reconhecerRepositorio, renderizarReconhecimentoMarkdown } from "./reconhecimento.js";
import { ProjectStore, TIPOS_CONVERSA, TIPOS_DE_PERGUNTA, type Ask, type ProjectMessage, type ProjectRow, type ProjectStatus, type TipoConversa } from "./store.js";

/**
 * Camada de projetos (docs/API.md): projetos com pasta própria e o chat de cada um. O chat é a conversa com o CHEFE DO
 * PROJETO, que faz o trabalho e chama especialistas (src/conversa, ligada aqui por src/projects/conversa-projeto.ts). O
 * Armes, que fala nas conversas fora de projeto, consulta os chefes (src/projects/armes.ts).
 */

/** Erro com código HTTP e mensagem em português (sem caminhos da máquina). */
export class ProjectError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
    /** motivo que a tela trata de forma própria: `limite-mensal`, `sem-modelo`, `nivel-bloqueado` */
    readonly codigo?: string,
  ) {
    super(message);
    this.name = "ProjectError";
  }
}

/** janela de contexto usada para a porcentagem (200 mil tokens, ~4 caracteres por token) */
const CTX_TOKENS = 200_000;
const MAX_NAME = 80;
const MAX_SUMMARY = 2000;
export const MAX_MESSAGE = 20_000;
/** resposta escrita num cartão */
const LIMITE_TEXTO_LIVRE = 2000;
/** imagens coladas numa mensagem do chat (o chefe vê todas junto do texto) */
export const ANEXOS_POR_MENSAGEM = 6;

/** Dentro da pasta dos projetos: a pasta privada de cada chat sem projeto. */
const PASTA_DOS_CHATS = ".chats";

/** O caminho de verdade de uma pasta, para comparar (link resolvido; sem diferença de maiúscula onde o disco não faz). */
function pastaReal(d: string): string {
  let p = resolve(d);
  try {
    p = realpathSync.native(p);
  } catch {
    /* pasta ainda não existe: vale o caminho */
  }
  return process.platform === "win32" || process.platform === "darwin" ? p.toLowerCase() : p;
}

/** Mesmo slug do front (app-data.js). */
const slugify = (t: string) =>
  String(t)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
/** " Li o seu resumo: “…”." sem ponto dobrado quando o resumo já termina em pontuação. */
const citaResumo = (summary: string) => {
  const c = clip(summary.trim(), 160);
  return ` Li o seu resumo: “${c}”${/[.!?…]$/.test(c) ? "" : "."}`;
};
/** O que o chefe pode fazer em cada modo de permissão, em texto para pessoa (sem o nome interno do modo). */
const O_QUE_O_CHEFE_PODE: Record<PermissionMode, string> = {
  default: "O chefe pede a sua aprovação antes de editar arquivos nesta pasta.",
  acceptEdits: "O chefe já pode editar arquivos nesta pasta; comandos arriscados ainda pedem a sua aprovação.",
  plan: "O chefe só planeja: não edita arquivos nem roda comandos nesta pasta.",
  autonomous: "O chefe já pode editar arquivos e rodar comandos nesta pasta sem pedir aprovação.",
};

/** prefixo da pasta de um projeto excluído enquanto ela é apagada */
const EXCLUINDO = ".excluindo-";

/**
 * Apaga uma pasta inteira. Tira o "somente leitura" dos arquivos antes: o git grava os objetos dos snapshots
 * (.armes/snapshots.git) como somente leitura, e o rmSync do Node do Electron (24.22) falha com EPERM neles no Windows.
 * Devolve se a pasta saiu.
 */
export function apagarPasta(dir: string): boolean {
  const liberar = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory() && !e.isSymbolicLink()) liberar(p);
      else
        try {
          chmodSync(p, 0o666);
        } catch {
          /* segue: o rmSync diz se não deu */
        }
    }
  };
  try {
    liberar(dir);
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    /* fica para a próxima tentativa */
  }
  return !existsSync(dir);
}

export interface SnapshotOps {
  create: typeof createSnapshot;
  restore: typeof restoreSnapshot;
  sameTree: typeof sameTree;
  diff?: typeof diffSnapshot;
}

export interface ProjectManagerOptions {
  cfg: ArmesConfig;
  /** Store do núcleo, em bancos antigos: gasto do chat global e as sessões dos projetos */
  store: Store;
  projects: ProjectStore;
  /** um `Llm` por uso (no modo demo o provedor falso guarda uma resposta por vez); recebe a config efetiva */
  makeLlm: (cfg?: ArmesConfig) => Llm;
  /** pasta onde nascem as pastas dos projetos (`<dir>/<slug>`) */
  projectsDir: string;
  audit?: AuditLog;
  askTimeoutMs?: number;
  now?: () => number;
  /** modo de permissão de projetos novos (padrão: acceptEdits) */
  defaultPermissionMode?: PermissionMode;
  /** configurações do usuário (modelos, limites, skills e medições; src/ajustes). Ausente = padrão. */
  ajustes?: Ajustes;
  /** pasta dos artefatos do antigo chat global (`<dados>/artefatos-globais`); padrão: ao lado da pasta dos projetos */
  artefatosGlobaisDir?: string;
  /** operações de snapshot git (padrão: src/workbench/git-snapshot.ts; injetável nos testes) */
  snapshot?: SnapshotOps;
  /** especialistas (`agentes/` do Armes) e os do usuário (`<dados>/agentes`), docs/PLANO-VERSAO-SIMPLES.md */
  agentesDir?: string;
  userAgentesDir?: string;
  /** skills do ECC (`skills-ecc/` do Armes) */
  eccDir?: string;
  /** a conta do mês (a mesma que os `Llm` recebem); ausente = sem limite */
  mes?: ContaDoMes;
  /** captura e leitura de páginas pelo app de desktop; ausente = os agentes não têm tela */
  desktop?: CapacidadesDesktop;
  /** busca na web do chat: a chave atual, lida a cada uso; ausente = sem web_buscar */
  busca?: BuscaDoChat;
}

/** no máximo um evento `uso-mes` por segundo: um agente faz vários turnos nesse tempo */
const USO_MES_MS = 1000;

/** quanto o fechamento espera quem está trabalhando parar e salvar */
const PRAZO_AO_FECHAR_MS = 5000;

interface Live {
  lastStatus?: ProjectStatus;
  lastTotal?: number;
}

export type ProjectEvent = Record<string, unknown> & { type: string; seq?: number; project: string };

export class ProjectManager {
  private lives = new Map<string, Live>();
  private listeners = new Map<string, Set<(e: ProjectEvent) => void>>();
  private now: () => number;
  private makeLlm: (cfg?: ArmesConfig) => Llm;
  private snap: SnapshotOps;
  /** páginas HTML abertas como artefato (src/projects/artefatos.ts) */
  readonly artefatos: Artefatos;
  /** o chat de cada projeto (src/projects/conversa-projeto.ts) */
  private readonly conversas: ConversasDoProjeto;
  /** registro das delegações (árvore por mensagem) e histórico do agente principal */
  readonly registroConversa: RegistroConversa;
  /** trabalhos do chat simples, que sobrevivem ao fechamento do app */
  private readonly trabalhos: RepositorioTrabalhos;
  private pararDeOuvirOMes?: () => void;
  private usoMesEm = 0;
  private usoMesDepois?: NodeJS.Timeout;

  constructor(private o: ProjectManagerOptions) {
    this.now = o.now ?? Date.now;
    this.registroConversa = new RegistroConversa(o.projects.conexao);
    this.trabalhos = new RepositorioSqlite(o.projects.conexao, () => this.now());
    this.makeLlm = o.makeLlm;
    this.snap = o.snapshot ?? { create: createSnapshot, restore: restoreSnapshot, sameTree };
    this.conversas = new ConversasDoProjeto({
      cfg: o.cfg,
      projects: o.projects,
      registro: this.registroConversa,
      trabalhos: this.trabalhos,
      ...(o.mes ? { mes: o.mes } : {}),
      ...(o.desktop ? { desktop: o.desktop } : {}),
      ...(o.busca ? { busca: o.busca } : {}),
      snapshot: this.snap,
      ...(o.eccDir ? { eccDir: o.eccDir } : {}),
      ...(o.ajustes ? { ajustes: o.ajustes } : {}),
      ...(o.audit ? { audit: o.audit } : {}),
      ...(o.askTimeoutMs !== undefined ? { askTimeoutMs: o.askTimeoutMs } : {}),
      ...(o.agentesDir ? { agentesDir: o.agentesDir } : {}),
      ...(o.userAgentesDir ? { userAgentesDir: o.userAgentesDir } : {}),
      makeLlm: (c) => this.makeLlm(c),
      now: () => this.now(),
      erro: (m, st, codigo) => new ProjectError(m, st, codigo),
      projeto: (pid) => this.row(pid),
      pasta: (r) => this.dirOf(r),
      garantirGitignore: (dir) => ensureGitignore(dir),
      salvarMensagem: (pid, m) => this.saveMessage(pid, m),
      fecharPergunta: (pid, mid, escolha, nota, texto) => this.closeAsk(pid, mid, escolha, nota, texto),
      emitir: (pid, payload, persistir) => this.emit(pid, payload, persistir),
      atualizar: (pid, forcar) => this.touch(pid, forcar),
      ativar: (r) => this.activate(r),
      checarTeto: (r) => this.checarTetoDoProjeto(r),
      checarGasto: (r) => this.checkCap(r),
      origemDoCusto: (total, provedor, fonte) => this.origemDoCusto(total, provedor, fonte),
      responderConfianca: (pid, resposta) => this.responderConfiancaPasta(pid, resposta),
      doArmes: () => this.doArmes,
    });
    mkdirSync(o.projectsDir, { recursive: true });
    this.artefatos = new Artefatos({
      db: o.projects.conexao,
      now: () => this.now(),
      pastaDoProjeto: (pid, ativo) => this.dirOf(ativo ? this.active(pid) : this.row(pid)),
      pastaGlobal: resolve(o.artefatosGlobaisDir ?? join(o.projectsDir, "..", "artefatos-globais")),
      emitir: (escopo, payload) => {
        if (escopo !== GLOBAL_ESCOPO) this.emit(escopo, payload);
      },
    });
    this.pararDeOuvirOMes = o.mes?.onMudanca((u, m) => this.mudouOMes(u, m));
    this.trazerChatGlobal();
    this.darCorAosChefes();
    this.fecharCartoesSemDono();
    this.limparExcluidos();
  }

  /** Nova fábrica de `Llm` (ex.: a chave chegou): vale a partir da próxima chamada. */
  setLlmFactory(make: (cfg?: ArmesConfig) => Llm) {
    this.makeLlm = make;
  }

  /** O antigo chat global vira uma conversa como as outras, com tudo o que foi dito nele. */
  private trazerChatGlobal() {
    const antigas = this.o.projects.messages(GLOBAL_ID);
    if (!antigas.some((m) => m.from === "me")) return;
    const id = this.novaConversa({ tipo: "chat", name: "Conversa com o Armes" }, antigas[antigas.length - 1].ts).id;
    this.o.projects.moverConversa(GLOBAL_ID, id);
  }

  /** Projeto de antes das cores ganha a dele. */
  private darCorAosChefes() {
    for (const r of this.o.projects.listProjects()) if (!r.tipo && !r.chefe?.cor) this.o.projects.updateProject({ ...r, chefe: { ...r.chefe, cor: this.corNova() } });
  }

  private corNova() {
    return sortearCor(this.o.projects.listProjects().filter((r) => !r.tipo).map((r) => r.chefe?.cor));
  }

  /** O que o Armes faz a mais nas conversas fora de projeto: ver os projetos e falar com os chefes. */
  private readonly doArmes = ferramentasDoArmes({
    projetos: () => this.o.projects.listProjects().filter((r) => !r.tipo),
    cartao: () => this.cartao(),
    pendencias: () => this.pendenciasGlobais(),
    especialistas: () => this.conversas.especialistas(),
    estadoDoChefe: (pid) => this.estadoDoChefe(pid),
    usage: () => this.usage(),
    repassar: (pid, texto) => this.send(pid, texto),
  });

  private estadoDoChefe(pid: string) {
    const r = this.row(pid);
    const recentes = this.o.projects
      .messages(pid, 40)
      .filter((m) => !m.system)
      .slice(-10)
      .map((m) => `${m.from === "me" ? "Usuário" : (m.quem?.nome ?? "Chefe")}: ${clip(m.t, 600)}`);
    return { nome: nomeDoChefe(r.name), texto: [this.resumo(pid).texto, ...(recentes.length ? [`Conversa recente com o chefe:\n${recentes.join("\n")}`] : [])].join("\n\n") };
  }

  /** Permissão que esperava resposta quando o app fechou, e cartões de versões antigas, que ninguém mais responde. */
  private fecharCartoesSemDono() {
    const vivos: readonly string[] = TIPOS_DE_PERGUNTA;
    for (const r of this.o.projects.listProjects())
      for (const m of this.o.projects.messages(r.id)) {
        if (!m.ask || m.ask.picked) continue;
        const velho = !vivos.includes(m.ask.kind);
        if (!velho && m.ask.kind !== "permission") continue;
        this.saveMessage(r.id, { ...m, ask: { ...m.ask, picked: "—", pending: false }, t: `${m.t}\n\n_(${velho ? "pergunta de uma versão antiga do Armes: não vale mais" : "pergunta encerrada: o app foi fechado"})_` });
      }
  }

  // ---------------------------------------------------------------- eventos

  subscribe(pid: string, fn: (e: ProjectEvent) => void) {
    let set = this.listeners.get(pid);
    if (!set) this.listeners.set(pid, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }

  history(pid: string, after = 0): ProjectEvent[] {
    return this.o.projects.events(pid, after) as ProjectEvent[];
  }

  private emit(pid: string, payload: Record<string, unknown> & { type: string }, persist = true) {
    const out: ProjectEvent = persist ? { ...payload, ...this.o.projects.appendEvent(pid, payload), project: pid } : { ...payload, project: pid };
    for (const l of this.listeners.get(pid) ?? []) l(out);
  }

  // ---------------------------------------------------------------- projetos

  private row(id: string): ProjectRow {
    const r = typeof id === "string" ? this.o.projects.getProject(id) : undefined;
    if (!r) throw new ProjectError("projeto não encontrado", 404);
    return r;
  }

  private active(id: string): ProjectRow {
    const r = this.row(id);
    if (r.archived) throw new ProjectError("Este projeto está arquivado. Restaure para continuar.", 409);
    return r;
  }

  dirOf(r: ProjectRow) {
    if (r.pastaExterna) return resolve(r.pastaExterna);
    return r.tipo === "chat" ? join(this.o.projectsDir, PASTA_DOS_CHATS, r.slug) : join(this.o.projectsDir, r.projeto?.slug ?? r.slug);
  }

  /** O projeto de uma conversa, ou a própria linha quando ela não é de nenhum. */
  private dono(r: ProjectRow): ProjectRow {
    return r.pai ? this.row(r.pai) : r;
  }

  /** Pasta do projeto a partir do id (para rotas de leitura ou escrita explícita como Git). */
  dirOfId(id: string, exigirAtivo = false): string {
    const r = exigirAtivo ? this.active(id) : this.row(id);
    return this.dirOf(r);
  }

  /** Motivo para não rodar nada na pasta ainda (pasta aberta pelo usuário e sem confirmação), ou `undefined`. */
  faltaConfiar(id: string): string | undefined {
    return this.row(id).pastaConfiavel === false ? "Confirme primeiro que você confia nesta pasta: o Git dela pode rodar programas configurados por quem a criou." : undefined;
  }

  /** Recusa uma ação que muda a pasta inteira enquanto alguém trabalha nela, em qualquer conversa que use a mesma pasta. */
  exigirParado(id: string, acao: string) {
    const dir = pastaReal(this.dirOf(this.row(id)));
    if (this.o.projects.listProjects().some((p) => this.conversas.ocupada(p.id) && pastaReal(this.dirOf(p)) === dir)) throw new ProjectError(`há trabalho rodando nesta pasta: pare antes de ${acao}, porque isso muda os arquivos da pasta inteira`, 409);
  }

  /** Projeto que já usa esta pasta, ou a pasta de um projeto criado pelo Armes que a contém (apagar um levaria o outro). */
  private donoDaPasta(dir: string): ProjectRow | undefined {
    const alvo = pastaReal(dir);
    return this.o.projects.listProjects().find((p) => {
      // conversa solta não é dona da pasta em que trabalha
      if (p.tipo) return false;
      const d = pastaReal(this.dirOf(p));
      return alvo === d || (!p.pastaExterna && alvo.startsWith(d + sep));
    });
  }

  create(input: {
    name?: unknown;
    kind?: unknown;
    plataformas?: unknown;
    designSystemCompartilhado?: unknown;
    summary?: unknown;
    permissionMode?: unknown;
    nivel?: unknown;
  }) {
    const name = typeof input.name === "string" ? input.name.replace(/\s+/g, " ").trim() : "";
    if (!name) throw new ProjectError("informe o nome do projeto (name)");
    if (name.length > MAX_NAME) throw new ProjectError(`nome longo demais (máximo ${MAX_NAME} caracteres)`);
    // o Médio é o que valeria sem o campo: pedi-lo por extenso nunca é recusado
    const nivel: Nivel | undefined = input.nivel === undefined || input.nivel === null ? undefined : this.conversas.nivelPedido(input.nivel, "medio");
    const temPlataformas = input.plataformas !== undefined;
    let kind: TipoProjeto;
    let plataformas: PlataformaProjeto[];
    if (temPlataformas) {
      if (!Array.isArray(input.plataformas)) throw new ProjectError(`plataformas precisa ser uma lista (${PLATAFORMAS_PROJETO.join(", ")})`);
      const fallbackKind = TIPOS_PROJETO.includes(input.kind as TipoProjeto) ? (input.kind as TipoProjeto) : undefined;
      try {
        plataformas = normalizarPlataformas(input.plataformas, fallbackKind);
      } catch (e) {
        throw new ProjectError(e instanceof Error ? e.message : "plataformas inválidas");
      }
      kind = fallbackKind ?? tipoPrimarioDasPlataformas(plataformas);
    } else {
      if (!TIPOS_PROJETO.includes(input.kind as TipoProjeto)) throw new ProjectError(`tipo inválido (kind): use ${TIPOS_PROJETO.join(", ")}`);
      kind = input.kind as TipoProjeto;
      plataformas = plataformasDoTipo(kind);
    }
    const designSystemCompartilhado =
      typeof input.designSystemCompartilhado === "boolean"
        ? input.designSystemCompartilhado
        : temDesignSystemCompartilhado(plataformas);
    if (input.summary !== undefined && typeof input.summary !== "string") throw new ProjectError("summary precisa ser texto");
    const summary = ((input.summary as string | undefined) ?? "").trim();
    if (summary.length > MAX_SUMMARY) throw new ProjectError(`resumo longo demais (máximo ${MAX_SUMMARY} caracteres)`);
    const permissionMode = this.checkMode(input.permissionMode) ?? this.o.defaultPermissionMode ?? "acceptEdits";
    const base = slugify(name).slice(0, 48).replace(/-+$/, "") || "projeto";
    let slug = base;
    for (let i = 2; this.o.projects.slugTaken(slug) || this.dirBusy(join(this.o.projectsDir, slug)); i++) slug = `${base}-${i}`;
    const t = this.now();
    const row: ProjectRow = {
      id: `p-${randomUUID().slice(0, 8)}`,
      slug,
      name,
      kind,
      plataformas,
      designSystemCompartilhado,
      status: "draft",
      summary,
      createdAt: t,
      updatedAt: t,
      archived: false,
      permissionMode,
      chefe: { cor: this.corNova() },
      ...(nivel ? { nivel } : {}),
    };
    const dir = this.dirOf(row);
    mkdirSync(dir, { recursive: true });
    if (!existsSync(join(dir, "README.md"))) writeFileSync(join(dir, "README.md"), `# ${name}\n\n${summary || "Projeto criado no Armes."}\n`);
    // CONT-01: ponteiro curto AGENTS.md criado pelo código, sem tocar um que já exista
    if (!existsSync(join(dir, "AGENTS.md")) && !existsSync(join(dir, "CLAUDE.md"))) {
      writeFileSync(
        join(dir, "AGENTS.md"),
        `# ${name}\n\n- Planos e especificações, quando existem, ficam em \`plano/\`.\n${designSystemCompartilhado ? "- Este projeto é multiplataforma e compartilha um único Design System.\n" : ""}`,
        "utf8",
      );
    }
    this.o.projects.insertProject(row);
    this.saveMessage(row.id, {
      id: randomUUID(),
      from: "ai",
      t: `Oi! Eu sou o chefe do projeto ${name} e, a partir de agora, sou o responsável por ele.${summary ? citaResumo(summary) : ""} Me diga o que fazer. Eu faço o trabalho e, quando a tarefa for grande, chamo especialistas e mostro cada um aqui.`,
      ts: t,
    });
    this.touch(row.id);
    return this.view(row.id);
  }

  /**
   * Cria uma conversa que não é um projeto (ver `TipoConversa`): outra conversa de um projeto (`pai`), uma conversa solta numa
   * pasta do computador (`dir`) ou um chat sem pasta. A pasta nova só libera edição e comando com `confiar: true`; uma que já
   * é de confiança em outro lugar do app continua sendo.
   */
  criarConversa(input: { tipo?: unknown; pai?: unknown; dir?: unknown; confiar?: unknown; name?: unknown; nivel?: unknown }) {
    if (!(TIPOS_CONVERSA as readonly unknown[]).includes(input.tipo)) throw new ProjectError(`tipo inválido: use ${TIPOS_CONVERSA.join(", ")}`);
    const tipo = input.tipo as TipoConversa;
    if (input.confiar !== undefined && typeof input.confiar !== "boolean") throw new ProjectError("confiar precisa ser true ou false");
    if (input.name !== undefined && typeof input.name !== "string") throw new ProjectError("o nome precisa ser texto");
    const name = ((input.name as string | undefined) ?? "").replace(/\s+/g, " ").trim() || "Conversa nova";
    if (name.length > MAX_NAME) throw new ProjectError(`nome longo demais (máximo ${MAX_NAME} caracteres)`);
    let pai: ProjectRow | undefined;
    if (tipo === "conversa") {
      if (typeof input.pai !== "string" || !input.pai) throw new ProjectError("informe o projeto da conversa (pai)");
      // pedida a partir de outra conversa do mesmo projeto, vale o projeto
      pai = this.active(this.dono(this.active(input.pai)).id);
      if (pai.tipo) throw new ProjectError("só um projeto pode ter várias conversas");
    }
    const nivel: Nivel | undefined = input.nivel === undefined || input.nivel === null ? pai?.nivel : this.conversas.nivelPedido(input.nivel, "medio");
    let pasta: Pick<ProjectRow, "pastaExterna" | "pastaConfiavel"> = {};
    if (tipo === "pasta") {
      const dir = typeof input.dir === "string" ? input.dir.trim().replace(/^"(.*)"$/, "$1") : "";
      if (!dir) throw new ProjectError("informe o caminho da pasta (dir)");
      let abs: string;
      try {
        abs = validarDiretorioExistente(dir).abs;
      } catch (e) {
        throw new ProjectError(e instanceof Error ? e.message : "não foi possível abrir a pasta");
      }
      if (dirname(abs) === abs) throw new ProjectError("escolha uma pasta dentro do disco, não o disco inteiro");
      const alvo = pastaReal(abs);
      const confia = input.confiar === true || this.o.projects.listProjects().some((p) => pastaReal(this.dirOf(p)) === alvo && p.pastaConfiavel !== false);
      pasta = { pastaExterna: abs, pastaConfiavel: confia };
    }
    const { id } = this.novaConversa({ name, tipo, ...pasta, ...(nivel ? { nivel } : {}) }, this.now(), pai);
    this.touch(id);
    return this.view(id);
  }

  private novaConversa(o: { name: string; tipo: TipoConversa } & Partial<ProjectRow>, t: number, pai?: ProjectRow): ProjectRow {
    const id = `c-${randomUUID().slice(0, 8)}`;
    const row: ProjectRow = {
      id,
      slug: id,
      ...(pai ? { pai: pai.id } : {}),
      kind: pai?.kind ?? "web",
      ...(pai ? {} : { plataformas: [] }),
      status: "draft",
      summary: "",
      createdAt: t,
      updatedAt: t,
      archived: false,
      permissionMode: pai?.permissionMode ?? this.o.defaultPermissionMode ?? "acceptEdits",
      ...o,
    };
    if (o.tipo === "chat") mkdirSync(this.dirOf(row), { recursive: true });
    this.o.projects.insertProject(row);
    return row;
  }

  /** Atualiza plataformas do projeto ao vivo (multiplataforma evolutivo), com o tipo e o Design System juntos. */
  atualizarPlataformas(pid: string, input: { plataformas?: unknown; designSystemCompartilhado?: unknown }) {
    const r = this.active(pid);
    if (r.pai) {
      this.atualizarPlataformas(r.pai, input);
      return this.view(pid);
    }
    if (!Array.isArray(input.plataformas)) throw new ProjectError(`plataformas precisa ser uma lista (${PLATAFORMAS_PROJETO.join(", ")})`);
    let plataformas: PlataformaProjeto[];
    try {
      plataformas = normalizarPlataformas(input.plataformas);
    } catch (e) {
      throw new ProjectError(e instanceof Error ? e.message : "plataformas inválidas");
    }
    const ds = typeof input.designSystemCompartilhado === "boolean" ? input.designSystemCompartilhado : temDesignSystemCompartilhado(plataformas);
    const kind = plataformas.length ? tipoPrimarioDasPlataformas(plataformas) : r.kind;
    r.plataformas = plataformas;
    r.kind = kind;
    r.designSystemCompartilhado = ds;
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);

    this.touch(pid, true);
    return this.view(pid);
  }

  /** Nível do chat simples; vale da próxima mensagem. */
  setNivel(pid: string, nivel: unknown) {
    const r = this.active(pid);
    r.nivel = this.conversas.nivelPedido(nivel, r.nivel ?? "medio");
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    this.touch(pid, true);
    return this.view(pid);
  }

  /** Um trabalho do chat simples, como ficou salvo. */
  trabalho(pid: string, tid: string) {
    return this.conversas.trabalho(pid, tid);
  }

  /** Botão de um trabalho do chat simples (recibo, cartão de limite, trabalho parado). */
  acaoTrabalho(pid: string, tid: string, body: { acao?: unknown; texto?: unknown }) {
    this.active(pid);
    return this.conversas.acaoTrabalho(pid, tid, body);
  }

  /** Servidores MCP do chat simples e a situação de cada um. */
  servidoresMcp(pid: string) {
    return this.conversas.servidoresMcp(pid);
  }

  /** `pedir` abre o cartão de aprovação no chat; `desligar` encerra o programa e esquece a aprovação. */
  acaoMcp(pid: string, servidor: string, acao: unknown) {
    this.active(pid);
    return this.conversas.acaoMcp(pid, servidor, acao);
  }

  /** Relatório de custos por componente do projeto (ECON-02). */
  custos(pid: string) {
    this.row(pid);
    if (!this.o.ajustes) {
      return {
        relatorio: null,
        resumo: "Métricas detalhadas indisponíveis neste núcleo.",
      };
    }
    const rel = relatorioCustos(this.o.ajustes.metricas, { projeto: pid });
    return { relatorio: rel, resumo: resumoCustosParaChefe(rel) };
  }

  private dirBusy(dir: string) {
    try {
      return existsSync(dir) && readdirSync(dir).length > 0;
    } catch {
      return true;
    }
  }

  private checkMode(m: unknown): PermissionMode | undefined {
    if (m === undefined) return undefined;
    if (!PERMISSION_MODES.includes(m as PermissionMode)) throw new ProjectError(`modo de permissão inválido: use ${PERMISSION_MODES.join(", ")}`);
    return m as PermissionMode;
  }

  list(includeArchived = false) {
    return this.o.projects
      .listProjects()
      .filter((r) => includeArchived || !r.archived)
      .map((r) => this.summary(r));
  }

  private plataformas(r: ProjectRow) {
    const plataformas = r.plataformas ?? plataformasDoTipo(r.kind);
    return { plataformas, designSystemCompartilhado: r.designSystemCompartilhado ?? temDesignSystemCompartilhado(plataformas) };
  }

  /** `tipo`, projeto e pasta de uma conversa, para a tela saber onde ela aparece. Num projeto só diz o tipo. */
  private deOnde(r: ProjectRow) {
    return {
      tipo: r.tipo ?? "projeto",
      ...(r.pai ? { pai: r.pai, projetoNome: r.projeto?.nome ?? "" } : {}),
      ...(r.tipo === "pasta" && r.pastaExterna ? { pasta: r.pastaExterna, pastaNome: basename(r.pastaExterna) } : {}),
    };
  }

  /** nome e cor de quem fala: o Armes, fora de projeto, não tem cor */
  private quemFala(r: ProjectRow) {
    const cor = r.tipo && !r.pai ? undefined : r.chefe?.cor;
    return { nome: nomeDeQuemFala(r), ...(cor ? { cor } : {}) };
  }

  private summary(r: ProjectRow) {
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      ...this.deOnde(r),
      kind: r.kind,
      ...this.plataformas(r),
      ...(r.pastaExterna ? { pastaExterna: true, pastaConfiavel: r.pastaConfiavel !== false } : {}),
      status: this.status(r),
      summary: r.summary,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      archived: r.archived,
      ctx: this.ctx(r).ctx,
      cost: { total: this.cost(r).total },
      chefe: this.quemFala(r),
      agentsWorking: this.conversas.resumoDaConversa(r.id).especialistas,
      // trabalhando agora: o ponto da barra lateral lê daqui sem abrir o projeto
      ocupado: this.conversas.ocupada(r.id),
    };
  }

  /** Projeto inteiro no formato do front (CONTRATO.md / app-data.js), com a árvore da pasta. */
  view(id: string) {
    const r = this.row(id);
    // antes de ler as mensagens: os cartões dos trabalhos que esperam resposta voltam aqui
    if (!r.archived) this.conversas.abrir(r.id);
    const { tree, truncated } = listTree(this.dirOf(r));
    const ctx = this.ctx(r);
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      ...this.deOnde(r),
      kind: r.kind,
      ...this.plataformas(r),
      ...(r.pastaExterna ? { pastaExterna: r.pastaExterna, pastaConfiavel: r.pastaConfiavel !== false } : {}),
      ...(r.reconhecidoEm ? { reconhecidoEm: r.reconhecidoEm } : {}),
      // a pasta de um chat é interna do app: a tela não a mostra
      ...(r.tipo === "chat" ? {} : { caminho: this.dirOf(r) }),
      status: this.status(r),
      summary: r.summary,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      archived: r.archived,
      permissionMode: r.permissionMode,
      conversa: this.conversas.estado(r.id) ?? { ocupada: false, tarefas: [], agentes: [], desligados: [], processos: [] },
      ...this.conversas.paraTela(r),
      ...(this.o.mes ? { usoMes: this.o.mes.uso() } : {}),
      chefe: { ...this.quemFala(r), ...(r.chefe?.instrucoes ? { instrucoes: r.chefe.instrucoes } : {}), ...(r.chefe?.conselho ? { conselho: true } : {}) },
      ctx: ctx.ctx,
      ctxParts: ctx.parts,
      cost: this.cost(r),
      // o modelo de cada nível (a caixa de texto do chat mostra o do nível escolhido)
      modelos: this.modelosDoChat(),
      tree,
      ...(truncated ? { treeTruncated: true } : {}),
      messages: this.o.projects.messages(r.id),
      artefatos: this.artefatos.lista(r.id),
    };
  }

  update(id: string, patch: { name?: unknown; summary?: unknown; permissionMode?: unknown; archived?: unknown; chefe?: unknown }): ReturnType<ProjectManager["view"]> {
    const r = this.row(id);
    const known = ["name", "summary", "permissionMode", "archived", "chefe"];
    const extra = Object.keys(patch).filter((k) => !known.includes(k));
    if (extra.length) throw new ProjectError(`campos não aceitos: ${extra.join(", ")} (use ${known.join(", ")})`);
    if (r.pai && (patch.permissionMode !== undefined || patch.chefe !== undefined)) {
      // permissões e instruções são do projeto: mudam para todas as conversas dele
      this.active(id);
      const { permissionMode, chefe, ...proprio } = patch;
      this.update(r.pai, { ...(permissionMode !== undefined ? { permissionMode } : {}), ...(chefe !== undefined ? { chefe } : {}) });
      return this.update(id, proprio);
    }
    if (patch.archived !== undefined) {
      if (typeof patch.archived !== "boolean") throw new ProjectError("archived precisa ser true ou false");
      if (patch.archived) return this.archive(id);
      if (r.pai && this.row(r.pai).archived) throw new ProjectError("O projeto desta conversa está arquivado: restaure o projeto.", 409);
      r.archived = false;
    } else if (r.archived) throw new ProjectError("Este projeto está arquivado. Restaure para continuar.", 409);
    if (patch.name !== undefined) {
      const name = typeof patch.name === "string" ? patch.name.replace(/\s+/g, " ").trim() : "";
      if (!name) throw new ProjectError("o nome não pode ficar vazio");
      if (name.length > MAX_NAME) throw new ProjectError(`nome longo demais (máximo ${MAX_NAME} caracteres)`);
      r.name = name; // a pasta (slug) não muda: os caminhos dos arquivos continuam valendo
    }
    if (patch.chefe !== undefined) {
      const c = patch.chefe as { instrucoes?: unknown } | null;
      const cc = c as { instrucoes?: unknown; conselho?: unknown } | null;
      if (!cc || typeof cc !== "object" || Array.isArray(cc) || Object.keys(cc).some((k) => k !== "instrucoes" && k !== "conselho")) throw new ProjectError("chefe aceita só { instrucoes: texto, conselho: true/false }");
      if (cc.instrucoes !== undefined && typeof cc.instrucoes !== "string") throw new ProjectError("chefe.instrucoes precisa ser texto");
      if (cc.conselho !== undefined && typeof cc.conselho !== "boolean") throw new ProjectError("chefe.conselho precisa ser true ou false");
      // `{ conselho }` sozinho mantém as instruções; `{}` ou `{ instrucoes: "" }` apaga, como antes
      const ins = (cc.instrucoes !== undefined ? (cc.instrucoes as string) : cc.conselho !== undefined ? (r.chefe?.instrucoes ?? "") : "").trim();
      if (ins.length > MAX_INSTRUCOES) throw new ProjectError(`instruções do chefe longas demais (máximo ${MAX_INSTRUCOES} caracteres)`);
      const conselho = cc.conselho !== undefined ? cc.conselho === true : r.chefe?.conselho === true;
      r.chefe = { ...(r.chefe?.cor ? { cor: r.chefe.cor } : {}), ...(ins ? { instrucoes: ins } : {}), ...(conselho ? { conselho: true } : {}) };
    }
    if (patch.summary !== undefined) {
      if (typeof patch.summary !== "string") throw new ProjectError("summary precisa ser texto");
      if (patch.summary.length > MAX_SUMMARY) throw new ProjectError(`resumo longo demais (máximo ${MAX_SUMMARY} caracteres)`);
      r.summary = patch.summary.trim();
    }
    const mode = this.checkMode(patch.permissionMode);
    if (mode) r.permissionMode = mode;
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    this.touch(id, true);
    return this.view(id);
  }

  /** Arquivar: para o que estiver rodando e tira o projeto da lista. Nada é apagado (nem a pasta). */
  archive(id: string) {
    const r = this.row(id);
    // as outras conversas do projeto param junto e saem da lista com ele (a linha delas não muda: voltam na restauração)
    const filhas = r.tipo ? [] : this.o.projects.conversasDe(id);
    for (const c of [r, ...filhas]) {
      this.stop(c.id);
      // sem esperar: a pasta não muda de lugar
      void this.conversas.fechar(c.id);
    }
    r.archived = true;
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    this.touch(id, true);
    for (const c of filhas) this.touch(c.id, true);
    return this.view(id);
  }

  /**
   * Excluir de vez: para o que estiver rodando, apaga a pasta do projeto (com os snapshots em .armes/) e tudo o que é
   * dele no banco (mensagens, eventos, quadro, artefatos, delegações e trabalhos), com as outras conversas dele. Excluir uma
   * conversa apaga só o histórico dela: a pasta é do projeto, ou da pessoa. Não tem volta, então exige
   * `confirmar` = o nome exato do projeto. A pasta só é apagada se estiver dentro da pasta dos projetos; se não der para
   * apagá-la (arquivo aberto em outro programa), nada sai do banco e o erro diz o motivo.
   */
  async excluir(id: string, confirmar: unknown) {
    const r = this.row(id);
    if (typeof confirmar !== "string" || confirmar.trim() !== r.name) throw new ProjectError(`para excluir, confirme com o nome exato ${r.tipo ? "da conversa" : "do projeto"} (“${r.name}”)`);
    // a pasta que não sai do lugar: a que a pessoa abriu, e a do projeto quando só uma conversa dele é excluída
    const ehPastaExterna = !!r.pastaExterna || !!r.pai;
    const ids = [id, ...(r.tipo ? [] : this.o.projects.conversasDe(id).map((c) => c.id))];
    const base = resolve(this.o.projectsDir);
    const dir = resolve(this.dirOf(r));
    if (!ehPastaExterna && (!dir.startsWith(base + sep) || dir === base)) {
      throw new ProjectError("a pasta do projeto está fora da pasta dos projetos: não apago", 409);
    }
    // dados de antes desta trava: outro projeto aberto na mesma pasta perderia os arquivos
    const outro = ehPastaExterna ? undefined : this.o.projects.listProjects().find((p) => !ids.includes(p.id) && p.pastaExterna && (resolve(p.pastaExterna) === dir || resolve(p.pastaExterna).startsWith(dir + sep)));
    if (outro) throw new ProjectError(`${outro.tipo ? "a conversa" : "o projeto"} “${outro.name}” usa esta mesma pasta: exclua primeiro (a pasta fica)`, 409);
    for (const i of ids) {
      this.stop(i);
      this.lives.delete(i);
    }
    for (let i = 0; i < 100 && ids.some((x) => this.conversas.ocupada(x)); i++) await new Promise((ok) => setTimeout(ok, 50));
    for (const i of ids) {
      // no Windows, processo com a pasta aberta impede a troca de nome
      await this.conversas.fechar(i);
      this.conversas.esquecer(i);
    }
    // CHEF-22: pasta externa aberta pelo usuário NUNCA é renomeada nem apagada ao excluir o projeto do Armes
    let lixo: string | undefined;
    if (!ehPastaExterna && existsSync(dir)) {
      lixo = join(base, `${EXCLUINDO}${r.slug}-${Date.now().toString(36)}`);
      try {
        renameSync(dir, lixo);
      } catch (e) {
        const ocupado = e && typeof e === "object" && "code" in e && ["EPERM", "EBUSY", "EACCES"].includes(String((e as { code: unknown }).code));
        throw new ProjectError(`não consegui apagar a pasta do projeto${ocupado ? ": ela está aberta em outro programa (Explorer, editor, terminal ou um servidor que o projeto subiu)" : ` (${e instanceof Error ? e.message : String(e)})`}. Feche o que estiver usando a pasta e tente de novo; nada foi apagado.`, 409);
      }
    }
    try {
      // o projeto por último: uma falha no meio deixa ele na lista, e dá para excluir de novo
      for (const i of [...ids].reverse()) {
        this.artefatos.removerProjeto(i);
        this.registroConversa.removerProjeto(i);
        this.trabalhos.removerProjeto(i);
        // sessões do fluxo de bancadas, só em bancos antigos
        this.o.store.apagarSessoes(`${PROJECT_SESSION_PREFIX}${i}:`);
        this.o.projects.deleteProject(i);
      }
    } catch (e) {
      // o banco recusou: a pasta volta para o lugar e o projeto continua como estava
      if (lixo)
        try {
          renameSync(lixo, dir);
        } catch {
          /* fica em .excluindo-*: a próxima abertura apaga */
        }
      throw e;
    }
    for (const i of ids) this.emit(i, { type: "deleted", projectId: i }, false);
    if (r.pai) this.touch(r.pai);
    // a pasta renomeada sai agora; se não sair, a próxima abertura do app tenta de novo (limparExcluidos)
    if (lixo) apagarPasta(lixo);
    return { ok: true, excluido: id, nome: r.name, ...(ehPastaExterna ? { pastaPreservada: true } : {}) };
  }

  /** Pastas de projetos excluídos que não saíram na hora (`.excluindo-*` na pasta dos projetos): tenta de novo. */
  private limparExcluidos() {
    try {
      for (const e of readdirSync(this.o.projectsDir, { withFileTypes: true })) if (e.isDirectory() && e.name.startsWith(EXCLUINDO)) apagarPasta(join(this.o.projectsDir, e.name));
    } catch {
      /* pasta dos projetos ainda não existe */
    }
  }

  tree(id: string) {
    const r = this.row(id);
    return listTree(this.dirOf(r));
  }

  file(id: string, path: unknown) {
    const r = this.row(id);
    return readProjectFile(this.dirOf(r), typeof path === "string" ? path : "");
  }

  // ---------------------------------------------------------------- quadro (whiteboard)

  /** Quadro do projeto: `{ board: null }` enquanto ninguém gravou (o front começa vazio). Arquivado também lê. */
  board(id: string): { board: unknown; updatedAt: number | null; rev: number } {
    const r = this.dono(this.row(id));
    const b = this.o.projects.getBoard(r.id);
    return b ? { board: b.board, updatedAt: b.updatedAt, rev: b.rev } : { board: null, updatedAt: null, rev: 0 };
  }

  /**
   * Grava o quadro inteiro (o JSON que o BoardApp serializa). Confere só a forma de cima (v 1, listas, vista) e o
   * tamanho; o conteúdo dos itens é do front. `board: null` apaga. Projeto arquivado recusa (409).
   */
  saveBoard(id: string, body: { board?: unknown }) {
    const r = this.dono(this.active(id));
    if (!body || !("board" in body)) throw new ProjectError("envie { board: {...} } (ou board: null para limpar)");
    if (body.board === null) {
      this.o.projects.deleteBoard(r.id);
      return { ok: true, board: null, updatedAt: null, rev: 0 };
    }
    const why = boardShapeError(body.board);
    if (why) throw new ProjectError(`quadro inválido: ${why}`);
    const json = JSON.stringify(body.board);
    if (json.length > BOARD_MAX_CHARS) throw new ProjectError(`quadro grande demais (máximo ${Math.round(BOARD_MAX_CHARS / 1024 / 1024)} MB)`, 413);
    const saved = this.o.projects.saveBoard(r.id, json, this.now());
    return { ok: true, ...saved };
  }

  /**
   * Imagem da pasta do projeto (para o quadro mostrar referências gravadas no disco, como as do importador do Armes).
   * Só extensões de imagem rasterizada (SVG fica de fora: pode carregar script), mesmo `safeResolve` da leitura de arquivos.
   */
  asset(id: string, path: unknown): { abs: string; mime: string; size: number } {
    const r = this.row(id);
    const rel = typeof path === "string" ? path : "";
    const ext = (rel.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
    const mime = ASSET_MIME[ext];
    if (!mime) throw new ProjectFileError("só imagens (png, jpg, gif, webp, avif, bmp) são servidas por esta rota", 415);
    const { abs } = safeResolve(this.dirOf(r), rel);
    const st = statSync(abs);
    if (!st.isFile()) throw new ProjectFileError("não é um arquivo comum", 403);
    if (st.size > ASSET_MAX_BYTES) throw new ProjectFileError("imagem grande demais (máximo 20 MB)", 413);
    return { abs, mime, size: st.size };
  }

  // ---------------------------------------------------------------- estado derivado

  private status(r: ProjectRow): ProjectStatus {
    return r.archived ? "archived" : r.status === "draft" ? "draft" : "running";
  }

  /** Custo real (o chefe e os especialistas). O de um projeto soma as conversas dele; o de uma conversa é só o dela. */
  cost(r: ProjectRow) {
    const seu = r6(this.registroConversa.custoTotal(r.id));
    const filhas = r.tipo ? [] : this.o.projects.conversasDe(r.id);
    if (!filhas.length) return { total: seu, parts: [["Chat", seu]] as [string, number][] };
    const outras = r6(filhas.reduce((s, c) => s + this.registroConversa.custoTotal(c.id), 0));
    return { total: r6(seu + outras), parts: [["Conversa principal", seu], ["Outras conversas", outras]] as [string, number][] };
  }

  /** Contexto (0-100) estimado por caracteres (~4 por token, janela de 200 mil): instruções do chefe e conversa recente. */
  private ctx(r: ProjectRow) {
    const pct = (chars: number) => Math.round((chars / 4 / CTX_TOKENS) * 1000) / 10;
    const sistema = pct(1200 + (r.chefe?.instrucoes?.length ?? 0));
    const recentes = this.o.projects.messages(r.id, 40);
    const conversa = Math.min(100 - sistema, pct(recentes.reduce((s, m) => s + m.t.length, 0)));
    return { ctx: Math.round((sistema + conversa) * 10) / 10, parts: { sistema, conversa, arquivos: 0, ferramentas: 0 } };
  }

  /** Recalcula o estado do projeto e avisa (evento `project`) se mudou; `usage` se o custo mudou. */
  private touch(pid: string, force = false) {
    const r = this.o.projects.getProject(pid);
    if (!r) return;
    let live = this.lives.get(pid);
    if (!live) this.lives.set(pid, (live = {}));
    const s = this.summary(r);
    if (force || s.status !== live.lastStatus) {
      live.lastStatus = s.status;
      this.emit(pid, { type: "project", info: s });
    }
    const cost = this.cost(r);
    if (cost.total !== live.lastTotal) {
      live.lastTotal = cost.total;
      const ctx = this.ctx(r);
      this.emit(pid, { type: "usage", cost, ctx: ctx.ctx, ctxParts: ctx.parts });
      // o custo do projeto inclui o desta conversa
      if (r.pai) this.touch(r.pai);
    }
  }

  /** Primeira atividade: o projeto sai do rascunho. */
  private activate(r: ProjectRow) {
    if (r.status !== "draft") return;
    r.status = "running";
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
  }

  private saveMessage(pid: string, m: ProjectMessage) {
    this.o.projects.saveMessage(pid, m);
    this.emit(pid, { type: "message", message: m });
  }

  private modelosDoChat(): Record<"light" | "medium" | "heavy", string> {
    const cfg = this.o.ajustes?.cfgPara(this.o.cfg) ?? this.o.cfg;
    return { light: cfg.tiers.light.model, medium: cfg.tiers.medium.model, heavy: cfg.tiers.heavy.model };
  }

  /** Árvore das delegações do chat simples (src/projects/conversa-projeto.ts). */
  delegacoes(pid: string, limite?: unknown) {
    return this.conversas.delegacoes(pid, limite);
  }

  /** Medição de um especialista sozinho (bench/conversa). */
  medirEspecialista(pid: string, pedido: Record<string, unknown>) {
    return this.conversas.medirEspecialista(pid, pedido);
  }

  /** Para um especialista do chat simples (o principal e os outros seguem). */
  pararAgente(pid: string, id: unknown) {
    return this.conversas.pararAgente(pid, id);
  }

  /** De onde saiu o custo: o que o provedor cobrou não é estimativa de tabela, e o demo não é nenhum dos dois. */
  private origemDoCusto(total: number, provedor: number, fonte?: string): Partial<Pick<Medicao, "custoProvedor" | "custoTabela" | "fonteCusto">> {
    // só o modelo de demonstração não diz de onde tirou o preço
    if (!fonte && !provedor) return { custoTabela: total, fonteCusto: "demo" };
    const tabela = r6(Math.max(0, total - provedor));
    return {
      ...(provedor > 0 ? { custoProvedor: r6(provedor) } : {}),
      ...(tabela > 0 || !provedor ? { custoTabela: tabela } : {}),
      fonteCusto: provedor > tabela ? "provider" : fonte === "catalog" ? "catalog" : "table",
    };
  }

  /** Teto de gasto do projeto (Configurações): nada novo começa depois de atingido. */
  private checkCap(r: ProjectRow) {
    this.checarTetoDoProjeto(r);
    this.checarMes();
  }

  /** Limite do mês (Configurações): vale para tudo que chama um modelo, dentro e fora dos projetos. */
  private checarMes() {
    const motivo = this.o.mes?.motivoParaNaoComecar();
    if (motivo) throw new ProjectError(motivo, 409, "limite-mensal");
  }

  /** Gasto, limite e o que resta do mês (GET /api/usage/mes). */
  usoDoMes(): UsoDoMes {
    if (!this.o.mes) throw new ProjectError("este núcleo não tem limite mensal", 404);
    return this.o.mes.uso();
  }

  /** Alguém gastou ou o limite mudou. Devolve `true` se o aviso de 80% ficou escrito em algum chat. */
  private mudouOMes(u: UsoDoMes, o: { cruzou80: boolean; projeto?: string }): boolean {
    this.emitirUsoDoMes();
    return o.cruzou80 && this.avisar80(u, o.projeto);
  }

  /** Para quem está com o app aberto. O último valor sempre chega: o que passa do ritmo sai no fim do segundo. */
  private emitirUsoDoMes() {
    if (this.usoMesDepois) return;
    const falta = this.usoMesEm + USO_MES_MS - Date.now();
    if (falta > 0) {
      this.usoMesDepois = setTimeout(() => {
        this.usoMesDepois = undefined;
        this.emitirUsoDoMes();
      }, falta);
      this.usoMesDepois.unref();
      return;
    }
    this.usoMesEm = Date.now();
    const e = { type: "uso-mes", ts: this.usoMesEm, ...this.usoDoMes() };
    for (const pid of this.ouvidos()) this.emit(pid, e, false);
  }

  /** projetos com alguém ouvindo agora */
  private ouvidos(): string[] {
    return [...this.listeners].filter(([, s]) => s.size > 0).map(([pid]) => pid);
  }

  private avisar80(u: UsoDoMes, projeto?: string): boolean {
    const simulado = u.simulado ? " (gasto simulado do modo demonstração)" : "";
    const valores = `${emDolares(u.gastoUsd)} de ${emDolares(u.limiteUsd)}${simulado}`;
    const t = u.atingido
      ? `O limite do mês acabou: ${valores}. Nada novo começa até o mês virar ou você aumentar o limite em Configurações > Modelos.`
      : `Você já usou ${Math.floor((u.gastoUsd / u.limiteUsd) * 100 + 1e-6)}% do limite do mês: ${valores}. Quando ele acabar, nada novo começa até o mês virar ou você aumentar o limite em Configurações > Modelos.`;
    const aviso = (): ProjectMessage => ({ id: randomUUID(), from: "ai", system: true, t, ts: this.now() });
    if (projeto && this.o.projects.getProject(projeto)) {
      this.saveMessage(projeto, aviso());
      return true;
    }
    // sem dono, vai para o que está aberto na tela; com nada aberto, para a conversa mais recente
    const vivos = this.o.projects.listProjects().filter((r) => !r.archived).sort((a, b) => b.updatedAt - a.updatedAt).map((r) => r.id);
    const abertos = this.ouvidos().filter((pid) => vivos.includes(pid));
    const destinos = abertos.length ? abertos : vivos.slice(0, 1);
    for (const pid of destinos) this.saveMessage(pid, aviso());
    return destinos.length > 0;
  }

  private checarTetoDoProjeto(r: ProjectRow) {
    const cap = this.o.ajustes?.limites().projetoUsd;
    if (cap !== undefined && this.cost(this.dono(r)).total >= cap)
      throw new ProjectError(`o projeto chegou ao teto de gasto (${emDolares(cap)}): aumente ou tire o teto em Configurações > Modelos`, 409);
  }

  /** Fecha um cartão. `texto` é a resposta escrita pelo usuário: fica em ask.texto (a tela mostra entre aspas). */
  private closeAsk(pid: string, mid: string, picked: string, note?: string, texto?: string) {
    const m = this.o.projects.getMessage(pid, mid);
    if (!m?.ask || m.ask.picked) return;
    m.ask.picked = picked;
    m.ask.pending = false;
    m.ask.respondidaEm = Date.now();
    if (texto) m.ask.texto = texto;
    this.saveMessage(pid, note ? { ...m, t: `${m.t}\n\n_(${note})_` } : m);
  }

  /** POST /api/projects/:id/asset: imagem colada no chat, gravada em referencias/ */
  salvarReferencia(id: string, body: Record<string, unknown>) {
    const r = this.row(id);
    const out = salvarReferencia(this.dirOf(r), body.nome, body.dados);
    this.touch(id);
    return { ok: true, ...out };
  }

  // ---------------------------------------------------------------- ações

  /** Mensagem no chat do projeto. `modelo` e `esforco` trocam o do chefe só nesta. */
  send(pid: string, text: unknown, o: EscolhasDaMensagem & { anexos?: unknown } = {}) {
    this.checkCap(this.active(pid));
    const { anexos, ...escolhas } = o;
    const ax = this.anexosDaMensagem(pid, anexos);
    if (typeof text !== "string" || !text.trim()) throw new ProjectError("informe o texto da mensagem (text)");
    if (text.length > MAX_MESSAGE) throw new ProjectError(`mensagem longa demais (máximo ${MAX_MESSAGE} caracteres)`, 413);
    const enviada = this.conversas.enviar(pid, text, escolhas, ax);
    // as conversas aparecem da mais recente para a mais antiga; os projetos ficam onde estão
    const r = this.row(pid);
    if (r.tipo) {
      r.updatedAt = this.now();
      this.o.projects.updateProject(r);
    }
    return enviada;
  }

  /** Imagens coladas na mensagem: caminhos em referencias/ (enviados antes por /asset), lidos para o chefe ver. */
  private anexosDaMensagem(pid: string, anexos: unknown) {
    if (anexos === undefined || anexos === null) return undefined;
    if (!Array.isArray(anexos) || anexos.some((x) => typeof x !== "string")) throw new ProjectError("anexos precisa ser uma lista de caminhos");
    const caminhos = [...new Set((anexos as string[]).map((x) => x.replace(/\\/g, "/").trim()).filter(Boolean))];
    if (!caminhos.length) return undefined;
    if (caminhos.length > ANEXOS_POR_MENSAGEM) throw new ProjectError(`no máximo ${ANEXOS_POR_MENSAGEM} imagens por mensagem`);
    if (caminhos.some((x) => !/^referencias\/[^/]+$/.test(x) || x.includes(".."))) throw new ProjectError("anexos precisam estar em referencias/ (envie as imagens antes)");
    const dir = this.dirOf(this.row(pid));
    const images: { data: string; mimeType: string }[] = [];
    for (const c of caminhos) {
      try {
        const i = lerImagem(dir, c);
        images.push({ data: i.data, mimeType: i.mime });
      } catch (err) {
        // grande demais para o modelo: o caminho segue no texto e o chefe ainda pode abrir
        if (!(err instanceof ProjectFileError) || (err as ProjectFileError).status !== 413) throw new ProjectError(`não consegui ler ${c}: ${(err as Error).message}`);
      }
    }
    return { caminhos, images };
  }

  /** Resposta a um cartão: opções escolhidas, texto escrito, ou os dois. Sem `messageId`, vale o último aberto. */
  decide(pid: string, body: { messageId?: unknown; answer?: unknown; texto?: unknown; marcados?: unknown }, exigeModelo?: () => void) {
    this.active(pid);
    const escolhas = (Array.isArray(body.answer) ? body.answer : [body.answer]).filter((x) => typeof x === "string" && x.trim()).map((x) => (x as string).trim());
    const texto = typeof body.texto === "string" ? body.texto.trim() : "";
    if (body.texto !== undefined && typeof body.texto !== "string") throw new ProjectError("texto precisa ser texto");
    if (texto.length > LIMITE_TEXTO_LIVRE) throw new ProjectError(`resposta longa demais (máximo ${LIMITE_TEXTO_LIVRE} caracteres)`);
    return this.conversas.decidirConversa(pid, body.messageId, escolhas, texto, body.marcados, exigeModelo);
  }

  /** Parar tudo do projeto. Os cartões de quem estava rodando fecham; o de confiar na pasta não é de ninguém e fica. */
  stop(pid: string) {
    this.row(pid);
    const discarded = this.conversas.parar(pid);
    let mudou = false;
    for (const m of this.cartoesAbertos(pid)) {
      if (!m.ask.pending || m.ask.kind === "portao") continue;
      this.saveMessage(pid, { ...m, ask: { ...m.ask, picked: "—", pending: false } });
      mudou = true;
    }
    if (mudou) this.touch(pid);
    return { ok: true, discarded };
  }

  /** Custo total, por projeto e, em bancos antigos, o do chat global de antes (`global`). */
  usage() {
    // as outras conversas de um projeto já estão na soma dele
    const projects = this.o.projects.listProjects().filter((r) => !r.pai).map((r) => ({ id: r.id, name: r.name, tipo: r.tipo ?? "projeto", archived: r.archived, ...this.cost(r) }));
    const g = this.o.store.getSession(GLOBAL_SESSION_ID);
    const global = r6(g?.chatUsd ?? 0);
    return { total: r6(projects.reduce((s, p) => s + p.total, 0) + global), global, projects };
  }

  // ---------------------------------------------------------------- resumo de estado e o que o Armes vê dos projetos

  private cartoesAbertos(pid: string) {
    return this.o.projects.messages(pid, 300).filter((m): m is ProjectMessage & { ask: Ask } => !!m.ask && !m.ask.picked);
  }

  /** Resumo de estado do projeto, sem modelo: é o que o Armes consulta (GET /api/projects/:id/resumo). */
  resumo(pid: string): ResumoEstado {
    const r = this.row(pid);
    const c = this.conversas.resumoDaConversa(pid);
    const base: Omit<ResumoEstado, "texto"> = {
      projeto: { id: r.id, nome: r.name, tipo: r.kind, plataformas: this.plataformas(r).plataformas, status: this.status(r), arquivado: r.archived, resumo: r.summary },
      chefe: { ...this.quemFala(r), ...(r.chefe?.instrucoes ? { instrucoes: r.chefe.instrucoes } : {}) },
      tarefas: { total: c.tarefas, feitas: c.feitas },
      especialistas: c.especialistas,
      pendencias: this.cartoesAbertos(pid).map(({ ask }) => ({ q: ask.q, opts: ask.opts, tipo: ask.kind })),
      custo: this.cost(r),
      ocupado: c.ocupada,
      atualizadoEm: this.now(),
    };
    return { ...base, texto: textoDoResumo(base) };
  }

  /** Cartões abertos em todos os projetos ativos, do mais novo para o mais antigo. */
  pendenciasGlobais(): PendenciaGlobal[] {
    return this.o.projects
      .listProjects()
      .filter((r) => !r.archived)
      .flatMap((r) => this.cartoesAbertos(r.id).map((m) => ({ projetoId: r.id, projetoNome: r.projeto ? `${r.projeto.nome} · ${r.name}` : r.name, titulo: m.ask.q, detalhe: m.ask.opts.length ? `Opções: ${m.ask.opts.join(" / ")}` : "", ref: m.id, ts: m.ts })))
      .sort((a, b) => b.ts - a.ts);
  }

  /** Cartão curto de cada projeto para o Armes. As conversas fora de projeto não entram. */
  cartao(): CartaoProjeto[] {
    return this.o.projects.listProjects().filter((r) => !r.tipo).map((r) => {
      const c = this.conversas.resumoDaConversa(r.id);
      const e = { ocupado: c.ocupada, tarefas: { total: c.tarefas, feitas: c.feitas }, especialistas: c.especialistas, pendencias: this.cartoesAbertos(r.id).length };
      return { id: r.id, nome: r.name, status: this.status(r), arquivado: r.archived, chefe: nomeDoChefe(r.name), custo: this.cost(r).total, ...e, estado: r.archived ? "arquivado" : estadoDoChat(e) };
    });
  }

  // ---------------------------------------------------------------- abrir uma pasta que já existe

  /**
   * Abre uma pasta existente com código sem criar README.md nem tocar em `.git`.
   * Nasce em modo somente leitura (`pastaConfiavel: false`) com cartão de confirmação de confiança.
   */
  async openFolder(input: { dir?: unknown; name?: unknown; permissionMode?: unknown }) {
    const rawDir = typeof input.dir === "string" ? input.dir.trim() : "";
    if (!rawDir) throw new ProjectError("informe o caminho da pasta existente (dir)");
    let inspecao: ReturnType<typeof inspecionarPastaExistente>;
    try {
      inspecao = inspecionarPastaExistente(rawDir);
    } catch (e) {
      throw new ProjectError(e instanceof Error ? e.message : "não foi possível inspecionar a pasta", 400);
    }

    const dono = this.donoDaPasta(inspecao.dir);
    if (dono) throw new ProjectError(`esta pasta já é do projeto “${dono.name}”${dono.archived ? ", que está arquivado" : ""}: abra por ele`, 409);

    const nameRaw = typeof input.name === "string" ? input.name.replace(/\s+/g, " ").trim() : inspecao.nome;
    const name = (nameRaw || inspecao.nome || "Projeto").slice(0, MAX_NAME);
    const kind = inspecao.kind;
    const plataformas = inspecao.plataformas;
    const designSystemCompartilhado = temDesignSystemCompartilhado(plataformas);
    const permissionMode = this.checkMode(input.permissionMode) ?? this.o.defaultPermissionMode ?? "acceptEdits";
    // só em pasta com Git: adiciona .armes/ e .scratch/ que faltam no .gitignore, sem criar README.md nem mexer em .git
    const tinhaGitignore = existsSync(join(inspecao.dir, ".gitignore"));
    const tinhaArmes = existsSync(join(inspecao.dir, ".armes"));
    const gi = inspecao.temGit ? garantirGitignoreExistente(inspecao.dir) : { alterado: false, adicionadas: [] };
    // parte determinística do reconhecimento F0 (0 LLM, somente leitura)
    const rec = reconhecerRepositorio(inspecao.dir);

    const base = slugify(name).slice(0, 48).replace(/-+$/, "") || "projeto";
    let slug = base;
    for (let i = 2; this.o.projects.slugTaken(slug); i++) slug = `${base}-${i}`;
    const t = this.now();
    const resumoAuto = rec.temManifesto
      ? `Pasta existente (${rec.linguagens.slice(0, 3).map((l) => l.nome).join(", ") || "código"}; manifestos: ${rec.manifestos.join(", ")}).`
      : `Pasta existente (${rec.linguagens.slice(0, 3).map((l) => l.nome).join(", ") || "sem manifesto"}).`;

    const row: ProjectRow = {
      id: `p-${randomUUID().slice(0, 8)}`,
      slug,
      name,
      kind,
      plataformas,
      designSystemCompartilhado,
      pastaExterna: inspecao.dir,
      pastaConfiavel: false,
      reconhecidoEm: t,
      status: "draft",
      summary: resumoAuto,
      createdAt: t,
      updatedAt: t,
      archived: false,
      permissionMode,
      chefe: { cor: this.corNova() },
    };
    this.o.projects.insertProject(row);

    // Snapshot inicial no repositório sombra (nunca toca .git do usuário; pula se grande demais)
    let snapshotInicial: string | undefined;
    if (!inspecao.grandeDemaisParaSnapshot) {
      try {
        const snap = await this.snap.create(inspecao.dir, "inicial: pasta existente aberta");
        if (snap.ok) snapshotInicial = snap.id;
      } catch {
        /* best-effort */
      }
    }

    // o aviso "Faltam linhas no .gitignore" da inspeção foi calculado antes de garantirGitignoreExistente: já não vale
    const avisos: string[] = inspecao.avisos.filter((a) => !(gi.alterado && /^Faltam linhas no \.gitignore/.test(a)));
    // um aviso só, com o que o Armes gravou de fato na pasta antes da confiança
    const linhas = gi.adicionadas.join(" e ");
    const criouArmes = !tinhaArmes && existsSync(join(inspecao.dir, ".armes"));
    const copia = "a pasta .armes/, com uma cópia de segurança inicial dos arquivos";
    const gravado = gi.alterado
      ? tinhaGitignore
        ? `Acrescentei ${linhas} ao seu .gitignore${criouArmes ? ` e criei ${copia}` : ""}.`
        : `Criei um .gitignore (com ${linhas})${criouArmes ? ` e ${copia}` : ""}.`
      : criouArmes
        ? `Criei ${copia}.`
        : "";
    // o que o Armes gravou é informação, não alerta: vai em "notas" (a tela mostra sem o triângulo laranja)
    const notas: string[] = [];
    if (gravado) notas.push(inspecao.temGit ? `${gravado} As pastas internas do Armes ficam fora do seu Git.` : gravado);
    if (inspecao.temGit) notas.push("Seu repositório Git (commits, branch e índice) não foi alterado.");

    const resumoRec = renderizarReconhecimentoMarkdown(rec, name);
    const midTrust = `confiar-${randomUUID()}`;
    const askTrust: Ask = {
      q: "Confiar nesta pasta para editar arquivos e rodar comandos?",
      opts: ["Confiar nesta pasta", "Manter só leitura"],
      picked: null,
      kind: "portao",
      ref: "confiar-pasta",
      pending: true,
      recomendada: "Confiar nesta pasta",
      resumo: `Pasta aberta em modo somente leitura (\`${inspecao.dir}\`). Nenhum comando da pasta roda antes da sua confirmação.\n\n${clip(resumoRec, 1200)}`,
      ...(avisos.length ? { avisos } : {}),
      ...(notas.length ? { notas } : {}),
    };
    this.saveMessage(row.id, {
      id: midTrust,
      from: "ai",
      ts: t,
      t: `Oi! Eu sou o chefe do projeto **${name}** e, a partir de agora, sou o responsável por ele. Abri a pasta em modo somente leitura: revise o reconhecimento inicial e confirme se confia nesta pasta antes de liberar edições ou comandos.`,
      ask: askTrust,
    });

    return {
      ok: true,
      project: this.view(row.id),
      inspecao,
      reconhecimento: rec,
      gitignore: gi,
      ...(snapshotInicial ? { snapshotInicial } : {}),
    };
  }

  /** resposta ao cartão de confiança da pasta aberta. */
  private responderConfiancaPasta(pid: string, answer: string) {
    if (answer === "Confiar nesta pasta") {
      this.confiarPasta(pid);
      return;
    }
    this.saveMessage(pid, {
      id: randomUUID(),
      from: "ai",
      system: true,
      ts: this.now(),
      t: "Pasta mantida em modo somente leitura. Nenhum arquivo será alterado nem comando executado até você confirmar confiança.",
    });
  }

  /** confirma confiança na pasta externa, libera o permissionMode real e grava plano/projeto.md se ausente. */
  confiarPasta(pid: string): { ok: boolean; pastaConfiavel: boolean; planoCriado: boolean; project: ReturnType<ProjectManager["view"]> } {
    const r = this.active(pid);
    if (r.pai) return { ...this.confiarPasta(r.pai), project: this.view(pid) };
    const dir = this.dirOf(r);
    r.pastaConfiavel = true;
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);

    // Fecha cartão de confiança aberto, se existir
    for (const m of this.o.projects.messages(pid, 200)) {
      if (m.ask && !m.ask.picked && m.ask.ref === "confiar-pasta") {
        m.ask = { ...m.ask, picked: "Confiar nesta pasta", pending: false };
        this.saveMessage(pid, m);
      }
    }

    // grava plano/projeto.md determinístico (< 100 linhas) se ainda não existe
    let planoCriado = false;
    try {
      const planoProj = join(dir, "plano", "projeto.md");
      // conversa solta não deixa arquivo de projeto na pasta da pessoa
      if (!r.tipo && !existsSync(planoProj)) {
        const rec = reconhecerRepositorio(dir);
        mkdirSync(join(dir, "plano"), { recursive: true });
        writeFileSync(planoProj, renderizarReconhecimentoMarkdown(rec, r.name), "utf8");
        planoCriado = true;
      }
    } catch {
      /* best-effort */
    }

    this.saveMessage(pid, {
      id: randomUUID(),
      from: "ai",
      system: true,
      ts: this.now(),
      t: `Confiança confirmada. ${O_QUE_O_CHEFE_PODE[r.permissionMode] ?? ""}${planoCriado ? " Gravei um resumo inicial em plano/projeto.md." : ""}`.replace(/\s+$/, ""),
    });
    this.touch(pid, true);
    return { ok: true, pastaConfiavel: true, planoCriado, project: this.view(pid) };
  }

  /** Reconhecimento da pasta do projeto, sem modelo. */
  reconhecimento(pid: string) {
    const r = this.row(pid);
    const rec = reconhecerRepositorio(this.dirOf(r));
    return { ok: true, reconhecimento: rec, markdown: renderizarReconhecimentoMarkdown(rec, r.name) };
  }

  /** Para tudo (ao fechar o servidor). Em seguida quem chama fecha os bancos: ninguém pode gravar depois disto. */
  async close(): Promise<void> {
    this.lives.clear();
    this.listeners.clear();
    this.pararDeOuvirOMes?.();
    clearTimeout(this.usoMesDepois);
    const conversas = this.o.projects.listProjects().filter((p) => this.conversas.ocupada(p.id)).map((p) => this.conversas.conversa(p.id));
    await Promise.allSettled(conversas.map((c) => c.suspender(PRAZO_AO_FECHAR_MS)));
    await this.conversas.fechar();
  }
}

// ---------------------------------------------------------------- auxiliares

/** Teto do quadro gravado (o corpo do PUT tem o mesmo limite). */
export const BOARD_MAX_CHARS = 5 * 1024 * 1024;
const ASSET_MAX_BYTES = 20 * 1024 * 1024;
const ASSET_MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp" };

/** Forma de cima do quadro do BoardApp (`{ v: 1, n, pan, z, items, folders, objs }`). Devolve o motivo ou null. */
export function boardShapeError(b: unknown): string | null {
  const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!obj(b)) return "precisa ser um objeto";
  if (b.v !== 1) return "versão desconhecida (v precisa ser 1)";
  if (!obj(b.n)) return "falta n (contadores)";
  if (!obj(b.pan) || !num(b.pan.x) || !num(b.pan.y)) return "pan precisa ter x e y numéricos";
  if (!num(b.z) || (b.z as number) <= 0) return "z precisa ser um número positivo";
  for (const k of ["items", "folders", "objs"] as const) if (!Array.isArray(b[k])) return `${k} precisa ser uma lista`;
  const okItem = (q: unknown) => obj(q) && typeof q.id === "string" && typeof q.kind === "string" && obj(q.spec) && num(q.x) && num(q.y);
  if (!(b.items as unknown[]).every(okItem)) return "item sem id, kind, spec, x ou y";
  if (!(b.folders as unknown[]).every((f) => obj(f) && typeof f.id === "string" && Array.isArray(f.items) && f.items.every(okItem))) return "pasta sem id ou com itens inválidos";
  if (!(b.objs as unknown[]).every(obj)) return "traço inválido";
  return null;
}

export function ensureGitignore(dir: string) {
  const f = join(dir, ".gitignore");
  let cur = "";
  try {
    cur = readFileSync(f, "utf8");
  } catch {
    /* não existe */
  }
  const linhas = cur.split(/\r?\n/).map((l) => l.trim());
  const faltam: string[] = [];
  if (!linhas.some((l) => /^\/?\.armes\/?$/.test(l))) faltam.push(IGNORE_DAS_PASTAS[0]);
  if (!linhas.some((l) => /^\/?\.scratch\/?$/.test(l))) faltam.push(IGNORE_DAS_PASTAS[1]);
  // a senha do projeto não vai para o repositório; o modelo sem senha vai. Quem já escreveu uma regra para o .env fica com a dela
  if (!linhas.some((l) => /^!?(\/|\*\*\/)?(\*?\.env|\*\.env)\b/.test(l))) faltam.push(...IGNORE_DAS_SENHAS);
  if (!faltam.length) return;
  writeFileSync(f, `${cur}${cur && !cur.endsWith("\n") ? "\n" : ""}${faltam.join("\n")}\n`);
}
