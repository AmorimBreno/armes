import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { AUTONOMOUS_POLICY, type AuditLog } from "../agent/permissions.js";
import { MAX_BASH_TIMEOUT_MS, Workspace } from "../agent/tools.js";
import type { Ajustes } from "../ajustes/index.js";
import { limitesDaBancada, limitesDoChat } from "../core/config.js";
import { emDolares } from "../core/dinheiro.js";
import { normalizeGraph } from "../core/graph/normalize.js";
import type { ContaDoMes, UsoDoMes } from "../core/conta-mes.js";
import type { Llm } from "../core/llm.js";
import { RESUME_STEP, Session, type SessionOptions } from "../core/session.js";
import { toolsOf } from "../core/tool-events.js";
import { PROJECT_SESSION_PREFIX, type Store } from "../core/store.js";
import { STATUS_CONVERSA, type GatilhoExecucao, type Medicao } from "../tecnicas/metricas.js";
import {
  FINAL_RUN,
  PERMISSION_MODES,
  type AgentInfo,
  type ArmesConfig,
  type PermissionMode,
  type RunInfo,
  type ToolName,
  type Usage,
  type WorkflowDef,
} from "../core/types.js";
import { loadBancadas, promptDoAgente, TIPOS_PROJETO, type AgenteDef, type BancadaDef, type BancadaIssue, type FaseDef, type PromptOpts, type TipoProjeto } from "../workbench/bancada.js";
import { createSnapshot, diffSnapshot, restoreSnapshot, sameTree } from "../workbench/git-snapshot.js";
import { carregarBiblioteca } from "../workbench/biblioteca.js";
import { loadProjectContext } from "../workbench/project-context.js";
import {
  bancadasParaPlataformas,
  normalizarPlataformas,
  plataformasDoTipo,
  PLATAFORMAS_PROJETO,
  temDesignSystemCompartilhado,
  tipoPrimarioDasPlataformas,
  type PlataformaProjeto,
} from "../workbench/plataformas.js";
import { classificarComando, passouVerificacao } from "../core/loop/comando.js";
import { parseDiffUnificado, verificarArquivosForaDoEscopo } from "../core/loop/escopo.js";
import { lintMigracoesDiff } from "../core/loop/migracao-sql.js";
import { verificarPrimeiroMovimento } from "../core/loop/primeiro-movimento.js";
import { tocouSeguranca } from "../core/loop/seguranca.js";
import { verificarIntegridadeDiff } from "../core/loop/integridade.js";
import { verificadorSlop } from "../core/loop/slop.js";
import { analisarTextoAgente, analisarTextoNoDiff } from "../core/loop/texto.js";
import type { Verifier } from "../core/loop/verifier.js";
import { relatorioCustos, resumoCustosParaChefe } from "../tecnicas/custos.js";
import { LicoesStore, normalizarChaveSinal, type DecisaoLicao, type SinalLicao, type StatusLicao } from "../tecnicas/licoes.js";
import { calcularRetrabalho } from "../tecnicas/retrabalho.js";
import { gerarStocktakeTecnicas, metricasStocktakeDeStore } from "../tecnicas/stocktake.js";
import { criarMapaCodigo } from "../mapa/index.js";
import { ferramentaMapa, resumoMapaProjeto } from "../mapa/ferramenta.js";
import { verificarMapaNoDiff } from "../mapa/verificacoes.js";
import { garantirGitignoreExistente, inspecionarPastaExistente } from "./abrir-pasta.js";
import { lerAceites, lerPlanoSeguro, resumoAceitesP0ParaCartao, validarGateFase } from "./aceite.js";
import { ConfigBancadas, testeSessionId, type AjusteBancada } from "./bancada-config.js";
import { avaliarCiclo, proximasProntas, ROTULO_CICLO } from "./ciclo.js";
import { podeRecomecarNaFronteira } from "./contexto-fronteira.js";
import { ContratosStore, extrairZonaExclusao, sha256Texto, verificarContratosCruzados, verificarZonaExclusao } from "./contratos.js";
import { ferramentaMemoria, ObservacoesStore, type ListarObservacoesOptions } from "./observacoes.js";
import { reconhecerRepositorio, renderizarReconhecimentoMarkdown, respostaEstaNoManifesto } from "./reconhecimento.js";
import { DIAGRAM_HELP, DIAGRAM_LIMITS, extractDiagrams, visibleWhileStreaming, type DiagramInput, type StoredDiagram } from "./diagrams.js";
import { ARTEFATO_HELP_BLOCO, ARTEFATO_HELP_FERRAMENTA, Artefatos, GLOBAL_ESCOPO, semArtefatoAoVivo } from "./artefatos.js";
import { htmlDemoGlobal, pedeArtefato } from "./artefatos-demo.js";
import {
  assinaturaDaArvore,
  avaliarGateEntrega,
  conferirComandos,
  executarIntegracao,
  executarRevisaoFinal,
  montarCartaoEntrega,
  OPC_GERAR_VERSAO,
  OPC_MANTER_COMO_ESTA,
  OPC_PUBLICAR,
  OPC_RESOLVER_ENTREGA,
  type ExecutorProjeto,
} from "./entrega.js";
import {
  ehCartaoPosExecucao,
  montarCartaoConferencia,
  montarCartaoContrato,
  montarCartaoDireto,
  montarCartaoParada,
  montarCartaoPortao,
  OPC_ACEITAR_ASSIM,
  OPC_APROVAR_PLANO,
  OPC_CONTINUAR,
  OPC_DESFAZER,
  OPC_MANTER,
  OPC_PARAR_AQUI,
  OPC_ENCERRAR,
  OPC_PEDIR_AJUSTE_PLANO,
  OPC_PEDIR_CORRECAO,
  OPC_RESOLVER_BANCADA,
  OPC_RETOMAR,
  OPC_SEGUIR_ASSIM,
  podeRetomarAutomaticamente,
  validarCartao,
} from "./cartoes.js";
import { DecisoesStore, sincronizarSecoesNoPlano } from "./decisoes.js";
import { montarEstadoProjeto } from "./estado-projeto.js";
import { LivroEvidencias } from "./evidencias.js";
import {
  decidirFase,
  depoisDoPasso,
  estadoDaTarefa,
  estadoInicial,
  fabricanteDe,
  faseDe,
  ferramentaListarDuvidas,
  ferramentasDaFase,
  lerParecer,
  LIMITES_PERGUNTA,
  MAX_RETOMADAS,
  aceitarPasso,
  limparBases,
  OPC_AJUSTE,
  OPC_APROVAR,
  OPC_PULAR,
  proximaFase,
  opcoesDoCartao,
  passoInicial,
  passosDaBancada,
  pedidoDoPasso,
  planoDe,
  resumoDasTarefas,
  verificadorDe,
  temFases,
  TURNOS_AUTOR,
  TURNOS_VERIFICADOR,
  type ConcluirFaseArgs,
  type ConcluirTarefaArgs,
  type DepoisDoPasso,
  type DuvidaConstrutor,
  type EstadoFases,
  type InfraestruturaArgs,
  type Passo,
  type PerguntaArgs,
  type PlataformasArgs,
  type SuposicaoArgs,
  type TarefaFase,
  type VereditoParecer,
} from "./fases.js";
import { listTree, ProjectFileError, readProjectFile, safeResolve } from "./files.js";
import { avaliarPortaoEncadeamento, HandoffStore, renderizarHandoffMarkdown, validarHandoff, type HandoffRegistro } from "./handoff.js";
import { capturaDoAmbiente, ferramentaCapturarTela, ferramentaVerImagem, lerImagem, salvarReferencia } from "./imagens.js";
import { fonteLegada, migrarDecisoesLegadas, migrarEstadoFasesLegado, migrarPlanoLegado, MENSAGEM_PRE_PRODUTO, precisaAvisoPreProduto } from "./migracoes.js";
import { AVISO_DO_ARMES, avisoDeFim, BANCADA_HELP, extrairBancadas, MAX_AVISOS_SEGUIDOS, semBancadaAoVivo, type PedidoDeBancada } from "./orquestracao.js";
import { pacoteDeRevisao, verificarRotasFrontApi } from "./pacote-revisao.js";
import { ferramentaRelatarParecer, ferramentaResponderParecer, formatarParecerEstruturado } from "./parecer.js";
import { MAX_INSTRUCOES, nomeDoChefe, rotuloEstadoBancada, systemDoChefe, textoDoResumo, type ResumoEstado } from "./chefe.js";
import { GLOBAL_ID, GLOBAL_SESSION_ID, GlobalChat, type CartaoProjeto, type PendenciaGlobal } from "./global.js";
import { ProjectStore, type Ask, type BenchAgent, type BenchRow, type DiagramRef, type FilaPerguntaItem, type ProjectMessage, type ProjectRow, type ProjectStatus } from "./store.js";
import { detectarComandos } from "./verificacao-projeto.js";
import { lerNivel } from "../conversa/niveis.js";
import { RegistroConversa } from "../conversa/registro.js";
import type { CapacidadesDesktop, Nivel, RepositorioTrabalhos } from "../conversa/tipos.js";
import { RepositorioSqlite } from "../conversa/trabalho.js";
import { ConversasDoProjeto, type BuscaDoChat, type EscolhasDaMensagem } from "./conversa-projeto.js";
import { contarPassadasPagas, escolherModeloVerificador, montarCartaoNivel, NIVEIS_VERIFICACAO, politicaDe, recomendarNivel, type NivelVerificacao } from "./verificacao.js";

/**
 * Camada de projetos (docs/API.md): projetos com pasta própria, instâncias projeto × bancada, chat do projeto e
 * execução das bancadas. O chat do projeto é a conversa com o CHEFE DO PROJETO (src/projects/chefe.ts): cada projeto
 * tem o seu, persistente, com identidade, instruções e o resumo de estado no contexto. O chat global (fora dos
 * projetos, src/projects/global.ts) só consulta os chefes. Cada projeto tem uma `Session` do núcleo para o chat (`projeto:<id>:chat`) e uma por
 * bancada (`projeto:<id>:bancada:<bid>`), criadas sob demanda, com `project` = pasta do projeto. Os gastos reais
 * vêm dessas sessões (tabelas `runs` e `sessions` do `Store`).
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

/**
 * Bancadas que cada tipo de projeto anuncia (mesma lista do front: app-data.js FALLBACK_SET / ProjectArt.META):
 * `[nome no projeto, ícone, definição na biblioteca]`. O id da instância é o slug do nome (o front usa esse id); a
 * definição é a da biblioteca `bancadas/<def>`. Só a Interface do mobile usa uma definição com outro id: a do Front-end
 * (mesmo trabalho de telas, com o prompt valendo para web e celular), para não manter duas bancadas quase iguais.
 */
export const BANCADAS_DO_TIPO: Record<TipoProjeto, [nome: string, icone: string, def: string][]> = {
  web: [["Front-end", "layout", "front-end"], ["Banco de dados", "database", "banco-de-dados"], ["API", "api", "api"]],
  mobile: [["Interface", "layout", "front-end"], ["API", "api", "api"], ["Publicação", "cloud", "publicacao"]],
  hardware: [["Esquemático", "file", "esquematico"], ["Firmware", "code", "firmware"], ["Placa", "server", "placa"]],
};

/** A tela manda as bancadas escolhidas em ordem alfabética; a ordem do projeto é a do fluxo: Produto, as do tipo, o resto. */
function ordenarPeloFluxo(kind: TipoProjeto, ids: readonly string[]): string[] {
  const ordem = ["produto", ...BANCADAS_DO_TIPO[kind].map(([, , id]) => id)];
  const pos = (id: string) => (ordem.includes(id) ? ordem.indexOf(id) : ordem.length);
  return [...ids].sort((a, b) => pos(a) - pos(b));
}

const KIND_TXT: Record<TipoProjeto, string> = { web: "um aplicativo web", mobile: "um aplicativo de celular", hardware: "um projeto de hardware" };
const COLORS = ["blue", "orange", "green", "violet", "brown"];
/** janela de contexto usada para a porcentagem (200 mil tokens, ~4 caracteres por token) */
const CTX_TOKENS = 200_000;
const MAX_NAME = 80;
const MAX_SUMMARY = 2000;
export const MAX_MESSAGE = 20_000;
/** imagens coladas numa mensagem do chat (o chefe vê todas junto do texto) */
export const ANEXOS_POR_MENSAGEM = 6;

/** Mesmo slug do front (app-data.js). */
export const slugify = (t: string) =>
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
/** nome do agente para frases ("o designer pergunta"): ids conhecidos ganham nome por extenso, os outros perdem o hífen */
const nomeDoAgente = (id: string) => ({ "verificador-design": "verificador de design", "infra-front": "responsável pela infra do front" } as Record<string, string>)[id] ?? id.replace(/-/g, " ");
/** saída do agente sem as linhas de ferramenta e de retomada (o texto que ele escreveu) */
const limparSaida = (s: string) =>
  s
    .split(/\r?\n/)
    .filter((l) => !/^\[(ferramenta|retomado|sem rede|rede de volta|conferência)/.test(l.trim()))
    .join("\n")
    .trim();
/** Quantas vezes o app devolve o turno a quem encerrou sem entregar, antes de abrir o cartão de parada. */
const MAX_COBRANCAS_ENTREGA = 2;
const PEDIDO_CONTINUAR = "Continue de onde a execução anterior parou; o que já foi gravado continua na pasta.";
const LIMITE_TEXTO_LIVRE = LIMITES_PERGUNTA.texto;
/** O que o chefe pode fazer em cada modo de permissão, em texto para pessoa (sem o nome interno do modo). */
const O_QUE_O_CHEFE_PODE: Record<PermissionMode, string> = {
  default: "O chefe pede a sua aprovação antes de editar arquivos nesta pasta.",
  acceptEdits: "O chefe já pode editar arquivos nesta pasta; comandos arriscados ainda pedem a sua aprovação.",
  plan: "O chefe só planeja: não edita arquivos nem roda comandos nesta pasta.",
  autonomous: "O chefe já pode editar arquivos e rodar comandos nesta pasta sem pedir aprovação.",
};
const listPt = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} e ${a[a.length - 1]}` : (a[0] ?? ""));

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

export const chatSessionId = (pid: string) => `${PROJECT_SESSION_PREFIX}${pid}:chat`;
export const benchSessionId = (pid: string, bid: string) => `${PROJECT_SESSION_PREFIX}${pid}:bancada:${bid}`;

export interface SnapshotOps {
  create: typeof createSnapshot;
  restore: typeof restoreSnapshot;
  sameTree: typeof sameTree;
  diff?: typeof diffSnapshot;
}

export interface ProjectManagerOptions {
  cfg: ArmesConfig;
  /** Store do núcleo: sessões, execuções e gastos */
  store: Store;
  projects: ProjectStore;
  /** um `Llm` por sessão (no modo demo o provedor falso guarda uma resposta por vez); recebe a config efetiva da sessão */
  makeLlm: (cfg?: ArmesConfig) => Llm;
  /** pasta onde nascem as pastas dos projetos (`<dir>/<slug>`) */
  projectsDir: string;
  /** biblioteca de bancadas (`bancadas/`) */
  bancadasDir: string;
  /** workflow do chat do projeto (o mesmo da config) */
  chatWorkflow: WorkflowDef;
  audit?: AuditLog;
  askTimeoutMs?: number;
  toolDriver?: SessionOptions["toolDriver"];
  now?: () => number;
  /** modo de permissão de projetos novos (padrão: acceptEdits) */
  defaultPermissionMode?: PermissionMode;
  /** configurações do usuário (modelos, ferramentas, skills, técnicas e medições; src/ajustes). Ausente = padrão. */
  ajustes?: Ajustes;
  /** biblioteca de bancadas do usuário (`<dados>/bancadas`): criadas/editadas pelo editor; sobrepõem as embutidas de mesmo id */
  userBancadasDir?: string;
  /** arquivo das propostas dos agentes (`<dados>/propostas.json`); ausente = sem ferramentas propor_* */
  propostasFile?: string;
  /** pasta dos artefatos do chat global (`<dados>/artefatos-globais`); padrão: ao lado da pasta dos projetos */
  artefatosGlobaisDir?: string;
  /** operações de snapshot git (padrão: src/workbench/git-snapshot.ts; injetável nos testes) */
  snapshot?: SnapshotOps;
  /** especialistas do chat simples (`agentes/` do Armes) e os do usuário (`<dados>/agentes`), docs/PLANO-VERSAO-SIMPLES.md */
  agentesDir?: string;
  userAgentesDir?: string;
  /** como nascem os projetos novos: `conversa` (chat simples com especialistas) ou `bancadas` (fluxo antigo). Padrão: bancadas */
  modoPadrao?: "bancadas" | "conversa";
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

interface Handle {
  session: Session;
  off: () => void;
  /** a chave ou a configuração mudou: recriar quando ficar livre */
  stale?: boolean;
  /** skills efetivas do agente quando a sessão foi criada (para as medições) */
  skills?: string[];
  /** técnicas ligadas à bancada que valeram na sessão (para as medições) */
  usadas?: string[];
  /** agente da definição que esta sessão roda (descoberta em fases: cada fase tem o seu) */
  agente?: string;
}

interface Live {
  chat?: Handle;
  benches: Map<string, Handle>;
  /** perguntas abertas que seguram o projeto (aprovações e permissões) */
  waiting: Set<string>;
  /** execução atual de cada sessão (para zerar a estimativa de contexto a cada execução nova) */
  runs: Map<string, string>;
  lastStatus?: ProjectStatus;
  lastTotal?: number;
  /** bancada em foco no chat (POST messages com `bench`): destino padrão dos diagramas do chat */
  focus?: string;
  /** texto acumulado e já enviado de cada resposta ao vivo (deltas sem os blocos ```diagrama) */
  streams: Map<string, { acc: string; sent: number }>;
  /** agentes de bancada cuja saída já foi lida em busca de diagramas */
  diagramsRead: Set<string>;
  /** restauração de snapshot em andamento (bloqueia outra e o início de bancadas) */
  restoring?: boolean;
  /** agentes de cada execução em andamento (`<bancada|chat>:<runId>`): modelo, custo, turnos e tokens, para a medição */
  /** resultado de cada execução, conhecido só depois de o fim dela ser tratado: entra na medição */
  resultados: Map<string, { parecer?: "aprovado" | "corrigir" | "inconclusivo"; falta?: boolean; semAlteracoes?: boolean }>;
  /** bancadas cuja próxima execução foi pedida pela resposta a uma pergunta */
  respondeu: Set<string>;
  medidas: Map<string, Map<string, { model: string; papel: string; cost: number; provedor: number; fonte?: string; turns: number; input: number; output: number; cacheRead: number; cacheWrite: number }>>;
  /** bancadas "iniciando" (esperando o snapshot de antes): o Parar marca `cancelled` e o início é desfeito */
  starting: Map<string, { cancelled: boolean }>;
  /** snapshot "antes" da execução atual de cada bancada (para saber se ela mudou a pasta) */
  antes: Map<string, string>;
  /** texto aprovado do plano no começo do passo de quem implementa (o `bash` dele não passa por `gravarEm`) */
  planos: Map<string, string>;
  /** gravações (write_file/edit_file ok) da execução atual de cada bancada */
  writes: Map<string, number>;
  /** texto final do agente da execução atual de cada bancada (parecer do verificador na descoberta em fases) */
  saidas: Map<string, string>;
  /** descoberta em fases: bancadas cujo fim de execução (onBenchEnd) ainda está rodando, e as que já têm o próximo passo na fila */
  terminando: Set<string>;
  proximo: Set<string>;
  /** avisos automáticos de fim de bancada mandados ao chefe desde a última fala ou resposta do usuário */
  avisos: number;
  /** retomadas automáticas já feitas em bancadas sem fases nesta tentativa (INC-21) */
  retomadas: Map<string, number>;
}

export type ProjectEvent = Record<string, unknown> & { type: string; seq?: number; project: string };

export class ProjectManager {
  private lives = new Map<string, Live>();
  private conferindoEntrega = new Map<string, ReturnType<ProjectManager["conferirEntrega"]>>();
  private listeners = new Map<string, Set<(e: ProjectEvent) => void>>();
  private lib: { bancadas: BancadaDef[]; issues: BancadaIssue[] };
  private now: () => number;
  private makeLlm: (cfg?: ArmesConfig) => Llm;
  private snap: SnapshotOps;
  /** aba Configurar, editor de bancadas, comandos, propostas e teste (src/projects/bancada-config.ts) */
  readonly config: ConfigBancadas;
  /** chat global (fora dos projetos): consulta os chefes, só leitura; repasse só com confirmação */
  readonly global: GlobalChat;
  /** artefatos HTML apresentados pelos agentes (src/projects/artefatos.ts) */
  readonly artefatos: Artefatos;
  /** registro estruturado de decisões e suposições com tema e status (CONT-03 + DESC-04) */
  readonly decisoes: DecisoesStore;
  /** registro estruturado de handoffs validados entre bancadas (CONT-04 + CONT-05) */
  readonly handoffs: HandoffStore;
  /** artefatos de passagem versionados entre bancadas (CONT-06) */
  readonly contratos: ContratosStore;
  /** observações derivadas de sinais do Armes e memória buscável (CONT-14 + CONT-15) */
  readonly observacoes: ObservacoesStore;
  /** propostas de lições recorrentes com aprovação humana na tela de Técnicas (ECON-16) */
  readonly licoes: LicoesStore;
  /** livro de evidências em memória por execução de bancada (`pid:bid`, EXEC-06) */
  private evidencias = new Map<string, LivroEvidencias>();
  /** arquivos e texto do pacote de revisão ativo por bancada (VERI-02) */
  private pacotesAtivos = new Map<string, { arquivosNoPacote: string[]; conteudoPorArquivo: Record<string, string>; diff: string }>();
  /** handoff estruturado entregue por concluir_fase aguardando validação em onBenchEnd (CONT-04) */
  /** controle de autonomia por progresso observável (CHEF-13) */
  private autonomiaPausada = new Set<string>();
  private semProgressoSeguidos = new Map<string, number>();
  private autonomiaInfo = new Map<string, { sigoPara?: string; motivo?: string }>();

  /** chat simples de cada projeto em modo `conversa` (src/projects/conversa-projeto.ts) */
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
      bancadasDir: o.bancadasDir,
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
      ferramentasMcp: (pid, dir, ids) => this.config.ferramentasDaConversa(pid, dir, ids),
      restaurando: (pid) => !!this.lives.get(pid)?.restoring,
      salvarMensagem: (pid, m) => this.saveMessage(pid, m),
      fecharPergunta: (pid, mid, escolha, nota, texto) => this.closeAsk(pid, mid, escolha, nota, texto),
      emitir: (pid, payload, persistir) => this.emit(pid, payload, persistir),
      atualizar: (pid, forcar) => this.touch(pid, forcar),
      ativar: (r) => this.activate(r),
      checarTeto: (r) => this.checarTetoDoProjeto(r),
      checarGasto: (r) => this.checkCap(r),
      origemDoCusto: (total, provedor, fonte) => this.origemDoCusto(total, provedor, fonte),
      responderConfianca: (pid, resposta) => this.responderConfiancaPasta(pid, resposta),
    });
    mkdirSync(o.projectsDir, { recursive: true });
    this.decisoes = new DecisoesStore(o.projects.conexao);
    this.handoffs = new HandoffStore(o.projects.conexao);
    this.contratos = new ContratosStore(o.projects.conexao, { now: () => this.now() });
    this.observacoes = new ObservacoesStore(o.projects.conexao, { now: () => this.now() });
    this.licoes = new LicoesStore(o.projects.conexao);
    this.lib = carregarBiblioteca(o.bancadasDir, o.userBancadasDir);
    this.config = new ConfigBancadas(
      {
        cfg: o.cfg,
        store: o.store,
        projects: o.projects,
        ...(o.ajustes ? { ajustes: o.ajustes } : {}),
        ...(o.audit ? { audit: o.audit } : {}),
        ...(o.toolDriver ? { toolDriver: o.toolDriver } : {}),
        makeLlm: (c) => this.makeLlm(c),
        now: () => this.now(),
        embutidas: o.bancadasDir,
        ...(o.userBancadasDir ? { usuario: o.userBancadasDir } : {}),
        biblioteca: () => this.lib.bancadas,
        recarregar: () => this.reloadLibrary(),
        erro: (m, st) => new ProjectError(m, st),
        projeto: (pid, ativo) => (ativo ? this.active(pid) : this.row(pid)),
        bancada: (pid, bid) => this.bench(pid, bid),
        defDe: (b) => this.defOf(b),
        pasta: (r) => this.dirOf(r),
        // o chat global usa o mesmo cartão de proposta, gravado na conversa dele
        salvarMensagem: (pid, m) => (pid === GLOBAL_ID ? this.global.salvar(m) : this.saveMessage(pid, m)),
        salvarBancada: (pid, b) => this.saveBench(pid, b),
        workflow: (d, a) => benchWorkflow(d, a),
        tarefa: (r, d, b, x) => benchTask(r, d, b, x),
        salvarProjeto: (r) => this.o.projects.updateProject(r),
        checarTeto: (r) => this.checkCap(r),
      },
      { ...(o.propostasFile ? { propostasFile: o.propostasFile } : {}) },
    );
    this.artefatos = new Artefatos({
      db: o.projects.conexao,
      now: () => this.now(),
      pastaDoProjeto: (pid, ativo) => this.dirOf(ativo ? this.active(pid) : this.row(pid)),
      pastaGlobal: resolve(o.artefatosGlobaisDir ?? join(o.projectsDir, "..", "artefatos-globais")),
      emitir: (escopo, payload) => (escopo === GLOBAL_ESCOPO ? this.global.avisar(payload) : this.emit(escopo, payload)),
    });
    this.global = new GlobalChat({
      store: o.store,
      projects: o.projects,
      now: () => this.now(),
      llm: () => {
        const cfg = this.o.ajustes?.cfgPara(this.o.cfg) ?? this.o.cfg;
        return this.makeLlm(cfg);
      },
      cartao: () => this.cartao(),
      pendencias: () => this.pendenciasGlobais(),
      resumo: (pid) => this.resumo(pid),
      contextoDoChefe: (pid) => {
        const r = this.row(pid);
        return { nome: nomeDoChefe(r.name), system: systemDoChefe(r), contexto: this.contextText(pid, { consulta: true }) };
      },
      usage: () => this.usage(),
      repassar: (pid, texto) => this.send(pid, texto),
      checarMes: () => this.checarMes(),
      ...(this.config.propostas
        ? { propostas: () => this.config.toolsProposta(GLOBAL_ID, undefined, { global: true }), decidirProposta: (prid: string, answer: string, explicita: boolean) => this.config.decidirCartao(GLOBAL_ID, prid, answer, { explicita }) }
        : {}),
      erro: (m, st) => new ProjectError(m, st),
      artefatos: {
        ajuda: ARTEFATO_HELP_BLOCO,
        anexar: (m) => this.artefatos.anexarDoTexto(GLOBAL_ESCOPO, m, { origem: "global" }),
        // modo demo: "painel/tabela/gráfico/dashboard/artefato" no chat global vira um painel dos projetos
        demo: (text) => {
          if (!pedeArtefato(text)) return undefined;
          const t = `Montei um painel com o estado e o custo dos projetos.\n\n\`\`\`artefato Painel dos projetos\n${htmlDemoGlobal(this.cartao())}\`\`\``;
          const msg: ProjectMessage = { id: randomUUID(), from: "ai", t, ts: this.now() };
          return this.artefatos.anexarDoTexto(GLOBAL_ESCOPO, msg, { origem: "global" });
        },
      },
    });
    o.ajustes?.usarBiblioteca(() => this.lib.bancadas);
    o.ajustes?.onChange(() => this.refreshSessions());
    this.pararDeOuvirOMes = o.mes?.onMudanca((u, m) => this.mudouOMes(u, m));
    this.syncDefinitions();
    this.reconcile();
    this.limparExcluidos();
  }

  // ---------------------------------------------------------------- biblioteca

  reloadLibrary() {
    this.lib = carregarBiblioteca(this.o.bancadasDir, this.o.userBancadasDir);
    this.syncDefinitions();
    this.refreshSessions();
  }

  private def(id: string): BancadaDef | undefined {
    return this.lib.bancadas.find((b) => b.id === id);
  }

  /** Definição de uma instância (a própria id ou a mapeada em `BANCADAS_DO_TIPO`, ex.: interface → front-end). */
  private defOf(b: BenchRow): BancadaDef | undefined {
    const d = this.def(b.def ?? b.id);
    return this.config ? this.config.versaoFixa(b, d) : d;
  }

  /**
   * Instâncias criadas antes de a definição existir (ou com a definição removida) acompanham a biblioteca:
   * `definida`, etapas e o mapeamento da definição. Bancada em andamento não muda.
   */
  private syncDefinitions() {
    for (const r of this.o.projects.listProjects()) {
      const kinds = new Map(BANCADAS_DO_TIPO[r.kind].map(([n, , d]) => [slugify(n), d]));
      this.o.projects.benches(r.id).forEach((b, pos) => {
        const want = kinds.get(b.id);
        let changed = false;
        if (want && want !== b.id && b.def !== want) {
          b.def = want;
          changed = true;
        }
        const def = this.defOf(b);
        if (!!def !== b.definida) {
          b.definida = !!def;
          if (b.state === "idle") b.steps = (def?.etapas ?? []).map((t) => ({ t, done: false }));
          changed = true;
        } else if (def && (b.state === "idle" || b.state === "done") && b.steps.map((s) => s.t).join("\n") !== def.etapas.join("\n")) {
          // etapas editadas (aba Configurar, "aplicar a todos") valem na bancada parada; concluída continua concluída
          b.steps = def.etapas.map((t) => ({ t, done: b.state === "done" }));
          changed = true;
        }
        // versão mostrada acompanha a definição que vale (bancada parada, sem versão presa)
        if (def && b.versaoFixa === undefined && (b.state === "idle" || b.state === "done") && b.versao !== undefined && b.versao !== def.versao) {
          b.versao = def.versao;
          changed = true;
        }
        if (changed) this.o.projects.saveBench(r.id, pos, b);
      });
    }
  }

  /** Biblioteca resumida para a API (sem caminhos da máquina). */
  library() {
    const hide = (m: string) => m.split(resolve(this.o.bancadasDir)).join("bancadas");
    return {
      bancadas: this.lib.bancadas.map((b) => ({
        id: b.id,
        nome: b.nome,
        nomeCurto: b.nomeCurto,
        icone: b.icone,
        descricao: b.descricao,
        versao: b.versao,
        origem: b.origem ?? "embutida",
        ...(b.sobrepoe ? { sobrepoe: true } : {}),
        ...(b.tecnicas ? { tecnicas: b.tecnicas } : {}),
        projetos: this.config.afetados(b.id).length,
        tipos: b.tipos,
        etapas: b.etapas,
        ...(b.skills ? { skills: b.skills.usar ?? "todas" } : {}),
        agentes: b.agentes.map((a) => ({
          id: a.id,
          papel: a.papel,
          principal: a.principal,
          tier: a.tier,
          ...(a.modelo ? { modelo: a.modelo } : {}),
          ferramentas: a.ferramentas,
          ...(a.gravarEm ? { gravarEm: a.gravarEm } : {}),
          ...(a.skills ? { skills: a.skills } : {}),
        })),
      })),
      issues: this.lib.issues.map((i) => ({ bancada: i.bancada, message: hide(i.message) })),
    };
  }

  // ---------------------------------------------------------------- chave (troca do Llm)

  /** Nova fábrica de `Llm` (ex.: a chave chegou). Sessões livres são refeitas na próxima vez; as ocupadas, quando terminarem. */
  setLlmFactory(make: (cfg?: ArmesConfig) => Llm) {
    this.makeLlm = make;
    this.refreshSessions();
  }

  /** Sessões livres são descartadas (a próxima chamada cria outra com a chave e a configuração de agora); as ocupadas, quando terminarem. */
  refreshSessions() {
    for (const live of this.lives.values()) {
      for (const [k, h] of [["chat", live.chat] as const, ...[...live.benches].map(([bid, h]) => [bid, h] as const)]) {
        if (!h) continue;
        if (h.session.isBusy) h.stale = true;
        else {
          h.off();
          if (k === "chat") live.chat = undefined;
          else live.benches.delete(k);
        }
      }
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
    return r.pastaExterna ? resolve(r.pastaExterna) : join(this.o.projectsDir, r.slug);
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

  /** Recusa uma ação que muda a pasta inteira enquanto alguém trabalha nela. */
  exigirParado(id: string, acao: string) {
    const live = this.lives.get(id);
    const ocupado = this.conversas.ocupada(id) || this.o.projects.benches(id).some((x) => x.state === "running") || live?.chat?.session.isBusy || [...(live?.benches.values() ?? [])].some((h) => h.session.isBusy) || (live?.starting.size ?? 0) > 0 || live?.restoring;
    if (ocupado) throw new ProjectError(`há trabalho rodando no projeto: pare antes de ${acao}, porque isso muda os arquivos da pasta inteira`, 409);
  }

  /** Projeto que já usa esta pasta, ou a pasta de um projeto criado pelo Armes que a contém (apagar um levaria o outro). */
  private donoDaPasta(dir: string): ProjectRow | undefined {
    const real = (d: string) => {
      let p = resolve(d);
      try {
        p = realpathSync.native(p);
      } catch {
        /* pasta ainda não existe: vale o caminho */
      }
      return process.platform === "win32" || process.platform === "darwin" ? p.toLowerCase() : p;
    };
    const alvo = real(dir);
    return this.o.projects.listProjects().find((p) => {
      const d = real(this.dirOf(p));
      return alvo === d || (!p.pastaExterna && alvo.startsWith(d + sep));
    });
  }

  private live(pid: string): Live {
    let l = this.lives.get(pid);
    if (!l) this.lives.set(pid, (l = { benches: new Map(), waiting: new Set(), runs: new Map(), streams: new Map(), diagramsRead: new Set(), medidas: new Map(), resultados: new Map(), respondeu: new Set(), starting: new Map(), antes: new Map(), planos: new Map(), writes: new Map(), saidas: new Map(), terminando: new Set(), proximo: new Set(), avisos: 0, retomadas: new Map() }));
    return l;
  }

  create(input: {
    name?: unknown;
    kind?: unknown;
    plataformas?: unknown;
    designSystemCompartilhado?: unknown;
    verificacao?: unknown;
    incluirProduto?: unknown;
    summary?: unknown;
    permissionMode?: unknown;
    benches?: unknown;
    modo?: unknown;
    nivel?: unknown;
  }) {
    if (input.modo !== undefined && input.modo !== "bancadas" && input.modo !== "conversa") throw new ProjectError("modo inválido: use conversa ou bancadas");
    const modo = (input.modo as "bancadas" | "conversa" | undefined) ?? this.o.modoPadrao ?? "bancadas";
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
    let verificacao: NivelVerificacao | undefined;
    if (input.verificacao !== undefined && input.verificacao !== null) {
      if (!(NIVEIS_VERIFICACAO as readonly string[]).includes(String(input.verificacao))) {
        throw new ProjectError(`verificacao inválida: use ${NIVEIS_VERIFICACAO.join(", ")}`);
      }
      verificacao = input.verificacao as NivelVerificacao;
    }
    if (input.summary !== undefined && typeof input.summary !== "string") throw new ProjectError("summary precisa ser texto");
    const summary = ((input.summary as string | undefined) ?? "").trim();
    if (summary.length > MAX_SUMMARY) throw new ProjectError(`resumo longo demais (máximo ${MAX_SUMMARY} caracteres)`);
    const permissionMode = this.checkMode(input.permissionMode) ?? this.o.defaultPermissionMode ?? "acceptEdits";
    // bancadas escolhidas na criação: ids de definições da biblioteca que servem ao tipo (omitido = as do tipo; [] = nenhuma por enquanto)
    let escolhidas: string[] | undefined;
    if (input.benches !== undefined) {
      if (!Array.isArray(input.benches) || !input.benches.every((x) => typeof x === "string")) throw new ProjectError("benches precisa ser uma lista de ids da biblioteca");
      escolhidas = [...new Set((input.benches as string[]).map((x) => x.trim()).filter(Boolean))];
      if (escolhidas.length > 20) throw new ProjectError("bancadas demais (máximo 20)");
      const tiposPermitidos = new Set<TipoProjeto>([kind]);
      if (plataformas.includes("hardware")) tiposPermitidos.add("hardware");
      if (plataformas.includes("mobile")) tiposPermitidos.add("mobile");
      if (plataformas.some((p) => p === "web-desktop" || p === "web-responsivo" || p === "desktop")) tiposPermitidos.add("web");
      for (const bid of escolhidas) {
        const d = this.def(bid);
        if (!d) throw new ProjectError(`a bancada ${bid} não está na biblioteca`, 404);
        if (!d.tipos.some((tp) => tiposPermitidos.has(tp))) throw new ProjectError(`a bancada ${d.nome} não serve a projetos do tipo ${kind}`, 422);
      }
    }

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
      ...(verificacao ? { verificacao } : {}),
      status: "draft",
      summary,
      createdAt: t,
      updatedAt: t,
      archived: false,
      permissionMode,
      decisions: [],
      filesChars: 0,
      toolsChars: 0,
      ...(modo === "conversa" ? { modo } : {}),
      ...(nivel ? { nivel } : {}),
    };
    const dir = this.dirOf(row);
    mkdirSync(dir, { recursive: true });
    ensureGitignore(dir);
    if (!existsSync(join(dir, "README.md"))) writeFileSync(join(dir, "README.md"), `# ${name}\n\n${summary || "Projeto criado no Armes."}\n`);
    // CONT-01: ponteiro curto AGENTS.md criado pelo código, sem tocar um que já exista
    if (!existsSync(join(dir, "AGENTS.md")) && !existsSync(join(dir, "CLAUDE.md"))) {
      writeFileSync(
        join(dir, "AGENTS.md"),
        `# ${name}\n\n${modo === "conversa" ? "- Planos e especificações, quando existem, ficam em \`plano/\`.\n" : "- Planos e especificações do projeto vivem em \`plano/\`.\n- Decisões e suposições ativas estão registradas no painel Decisões do Armes.\n"}${designSystemCompartilhado ? "- Este projeto é multiplataforma e compartilha um único Design System.\n" : ""}`,
        "utf8",
      );
    }
    this.o.projects.insertProject(row);
    if (modo === "conversa") {
      // chat simples: sem bancadas nem menu; o principal faz e chama especialistas quando vale a pena
      this.saveMessage(row.id, {
        id: randomUUID(),
        from: "ai",
        t: `Criei o projeto ${name}.${summary ? citaResumo(summary) : ""} Me diga o que fazer. Eu faço o trabalho e, quando a tarefa for grande, chamo especialistas e mostro cada um aqui.`,
        ts: t,
      });
      this.touch(row.id);
      return this.view(row.id);
    }

    const incluirProduto = input.incluirProduto === true || temPlataformas;
    const doTipo: [string, string, string][] = escolhidas
      ? ordenarPeloFluxo(kind, escolhidas).map((bid) => { const d = this.def(bid)!; return [d.nome, d.icone, d.id] as [string, string, string]; })
      : incluirProduto
        ? bancadasParaPlataformas(plataformas, { incluirProduto: true })
        : BANCADAS_DO_TIPO[kind];
    const benches = doTipo.map(([bname, icon, defId]): BenchRow => {
      const id = slugify(bname);
      const def = this.def(defId);
      // definição com outro id (Interface → front-end): o nome do projeto continua o do tipo
      const own = defId === id;
      return {
        id,
        ...(own ? {} : { def: defId }),
        name: own ? (def?.nome ?? bname) : bname,
        short: own ? (def?.nomeCurto ?? bname) : bname,
        icon,
        definida: !!def,
        ...(def ? { versao: def.versao } : {}),
        ...(escolhidas ? { escolhidaPeloUsuario: true } : {}),
        state: "idle",
        steps: (def?.etapas ?? []).map((t) => ({ t, done: false })),
        agents: [],
        decisions: [],
        files: [],
        diagrams: [],
        snapshots: [],
      };
    });
    benches.forEach((b, i) => this.o.projects.saveBench(row.id, i, b));

    const sum = summary ? citaResumo(summary) : " Você não escreveu um resumo, então começo só pelo tipo e pelo nome.";
    const dsNota = designSystemCompartilhado ? " As plataformas vão compartilhar o mesmo Design System." : "";
    const platNota = temPlataformas && !plataformas.length ? " Ainda sem plataforma fixa: definimos juntos na descoberta do Produto." : "";
    // bancada com descoberta em fases (Produto ou Front-end): começar por ela é a recomendação; o chefe a inicia pelo chat
    const descoberta = benches.find((b) => { const d = this.defOf(b); return !!d && temFases(d); });
    const opts = [...(descoberta ? [`Começar pela descoberta do ${descoberta.name}`] : []), "Desenhar a arquitetura", "Mapear o fluxo de uso", "Montar o plano de execução"];
    const runs = [...(descoberta ? [`Inicie a bancada ${descoberta.name} (id ${descoberta.id}) para começar a descoberta em fases do projeto`] : []), "Desenhe a arquitetura do projeto", "Mapeie o fluxo de uso do projeto", "Monte o plano de execução do projeto"];
    this.saveMessage(row.id, {
      id: randomUUID(),
      from: "ai",
      t: `Criei o projeto ${name}, ${KIND_TXT[kind]}, ${benches.length ? `com as bancadas ${listPt(benches.map((b) => b.name))}` : "sem bancadas por enquanto (você adiciona quando quiser)"}.${dsNota}${platNota}${sum} Antes de montar o plano, me diga por onde começamos.`,
      ts: t,
      ask: {
        q: "Por onde você quer começar?",
        opts,
        picked: null,
        kind: "menu",
        bench: benches[0]?.id,
        runs,
        ...(descoberta ? { recomendada: opts[0] } : {}),
      },
    });
    this.touch(row.id);
    return this.view(row.id);
  }

  /** Atualiza plataformas do projeto ao vivo (multiplataforma evolutivo), sincronizando kind, Design System e bancadas. */
  atualizarPlataformas(pid: string, input: { plataformas?: unknown; designSystemCompartilhado?: unknown; motivo?: unknown }) {
    const r = this.active(pid);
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

    // adiciona bancadas faltantes derivadas das novas plataformas (nunca apaga bancadas já existentes/rodando)
    const atuais = this.o.projects.benches(pid);
    const temProduto = atuais.some((b) => b.id === "produto");
    const desejadas = bancadasParaPlataformas(plataformas, { incluirProduto: temProduto });
    const adicionadas: string[] = [];
    let pos = atuais.length;
    for (const [bname, icon, defId] of desejadas) {
      const bid = slugify(bname);
      if (atuais.some((b) => b.id === bid || (b.def ?? b.id) === defId)) continue;
      const def = this.def(defId);
      const own = defId === bid;
      const novo: BenchRow = {
        id: bid,
        ...(own ? {} : { def: defId }),
        name: own ? (def?.nome ?? bname) : bname,
        short: own ? (def?.nomeCurto ?? bname) : bname,
        icon,
        definida: !!def,
        ...(def ? { versao: def.versao } : {}),
        state: "idle",
        steps: (def?.etapas ?? []).map((t) => ({ t, done: false })),
        agents: [],
        decisions: [],
        files: [],
        diagrams: [],
        snapshots: [],
      };
      this.o.projects.saveBench(pid, pos++, novo);
      adicionadas.push(novo.name);
    }

    const motivo = typeof input.motivo === "string" && input.motivo.trim() ? ` (${input.motivo.trim()})` : "";
    this.decisoes.registrar({
      projeto: pid,
      tema: "plataformas",
      texto: `Plataformas: ${plataformas.length ? plataformas.join(", ") : "a definir"}${ds ? " (Design System compartilhado)" : ""}${motivo}`,
      tipo: "decisao",
      origem: "usuario",
      at: this.now(),
    });
    if (adicionadas.length) {
      this.saveMessage(pid, {
        id: randomUUID(),
        from: "ai",
        system: true,
        ts: this.now(),
        t: `Plataformas atualizadas (${plataformas.join(", ")}). Adicionei as bancadas ${listPt(adicionadas)}${ds ? " com Design System compartilhado" : ""}.`,
      });
    }
    this.touch(pid, true);
    return this.view(pid);
  }

  /** Define o nível de verificação do projeto ou de uma bancada específica (VERI-07a). */
  setVerificacao(pid: string, nivel: unknown, benchId?: string) {
    const r = this.active(pid);
    if (!(NIVEIS_VERIFICACAO as readonly string[]).includes(String(nivel))) {
      throw new ProjectError(`nível de verificação inválido: use ${NIVEIS_VERIFICACAO.join(", ")}`);
    }
    const nv = nivel as NivelVerificacao;
    if (benchId) {
      const b = this.bench(pid, benchId);
      b.verificacao = nv;
      this.saveBench(pid, b);
    } else {
      r.verificacao = nv;
      // no chat simples quem manda é `nivel`: sem isto a rota antiga ficaria sem efeito
      if (r.modo === "conversa") r.nivel = lerNivel(nv);
      r.updatedAt = this.now();
      this.o.projects.updateProject(r);
    }
    this.decisoes.registrar({
      projeto: pid,
      tema: "verificacao",
      texto: `Nível de verificação${benchId ? ` (${benchId})` : ""}: ${politicaDe(nv).rotulo}`,
      tipo: "decisao",
      origem: "usuario",
      ...(benchId ? { bancada: benchId } : {}),
      at: this.now(),
    });
    this.touch(pid, true);
    return { ok: true, nivel: nv, politica: politicaDe(nv) };
  }

  /** Nível do chat simples; vale da próxima mensagem. */
  setNivel(pid: string, nivel: unknown) {
    const r = this.active(pid);
    r.nivel = this.conversas.nivelPedido(nivel, lerNivel(r.nivel ?? r.verificacao));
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
    if (this.active(pid).modo !== "conversa") throw new ProjectError("este projeto não está no chat simples", 409);
    return this.conversas.acaoTrabalho(pid, tid, body);
  }

  /** Servidores MCP do chat simples e a situação de cada um. */
  servidoresMcp(pid: string) {
    return this.conversas.servidoresMcp(pid);
  }

  /** `pedir` abre o cartão de aprovação no chat; `desligar` encerra o programa e esquece a aprovação. */
  acaoMcp(pid: string, servidor: string, acao: unknown) {
    if (this.active(pid).modo !== "conversa") throw new ProjectError("este projeto não está no chat simples", 409);
    return this.conversas.acaoMcp(pid, servidor, acao);
  }

  /** Reativa uma bancada marcada como `nao_se_aplica` (DESC-16a). */
  reativarBancada(pid: string, bid: string) {
    this.active(pid);
    const b = this.bench(pid, bid);
    if (b.state !== "nao_se_aplica") return { ok: true, bench: benchView(b) };
    b.state = "idle";
    delete b.motivoNaoSeAplica;
    this.saveBench(pid, b);
    this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, ts: this.now(), t: `Bancada ${b.name} reativada.` });
    this.touch(pid, true);
    return { ok: true, bench: benchView(b) };
  }

  /** Pausa ou retoma o encadeamento automático do chefe (CHEF-13). */
  pausarAutonomia(pid: string, pausar = true) {
    this.active(pid);
    if (pausar) this.autonomiaPausada.add(pid);
    else {
      this.autonomiaPausada.delete(pid);
      this.semProgressoSeguidos.delete(pid);
    }
    this.touch(pid, true);
    return { ok: true, pausado: pausar };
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

  /** Relatório determinístico de retrabalho e carga do usuário do projeto (ECON-03). */
  retrabalho(pid: string) {
    const r = this.row(pid);
    const benches = this.o.projects.benches(pid);
    const mensagens = this.o.projects.messages(pid, 500);
    const decs = this.decisoes.listar(pid);
    const med = this.o.ajustes?.metricas.listarExecucoes({ projeto: pid }) ?? [];
    // antes de existir algo para olhar, mensagem do usuário é pedido, não correção
    const entregas = [
      ...mensagens.filter((m) => m.from === "ai" && (m.artefato || (m.ask && ["phase", "approval", "portao", "conferencia"].includes(m.ask.kind)))).map((m) => m.ts),
      ...med.filter((m) => m.sucesso && !m.semAlteracoes && m.status === "done").map((m) => m.ts),
    ];
    return calcularRetrabalho({
      primeiraEntregaEm: entregas.length ? Math.min(...entregas) : null,
      projetoCriadoEm: r.createdAt,
      mensagens,
      decisoes: [...r.decisions, ...benches.flatMap((b) => b.decisions)],
      aprovacoes: [...(r.aprovacoes ?? []), ...benches.flatMap((b) => (b.aprovacoes ?? []).map((a) => ({ ...a, bench: b.id })))],
      fases: benches.flatMap((b) => {
        const def = this.defOf(b);
        return (def?.fases ?? []).map((f) => ({
          id: f.id,
          bancada: b.id,
          tipo: f.tipo,
          aprovada: !!b.fase?.aprovadas.includes(f.id),
          tarefas: (b.fase?.tarefas ?? []).filter((t) => t.fase === f.id).map((t) => ({ id: t.id, fase: t.fase, feita: t.feita, estado: estadoDaTarefa(t), arquivos: t.arquivos })),
        }));
      }),
      medicoes: med.map((m) => ({
        custo: m.custo,
        sucesso: m.sucesso,
        status: m.status,
        ts: m.ts,
        veredito: m.veredito,
        stopKind: m.stopKind,
        rodadasVerificador: m.rodadasVerificador,
        ajustesPedidos: m.ajustesPedidos,
        gatilho: m.gatilho,
      })),
      suposicoes: decs
        .filter((d) => d.tipo === "suposicao")
        .map((d) => ({
          id: d.id,
          texto: d.texto,
          custo: d.custoSeErrado,
          revertida: d.status === "rejeitada" || d.status === "substituida",
          status: d.status,
        })),
    });
  }

  /** Lista decisões e suposições estruturadas do projeto (CONT-03 + DESC-04). */
  listarDecisoes(
    pid: string,
    filtro?: { status?: string; tipo?: string; bancada?: string; tema?: string; apenasNaoRevisadas?: boolean },
  ) {
    this.row(pid);
    return this.decisoes.listar(pid, {
      ...(filtro?.status ? { status: filtro.status as any } : {}),
      ...(filtro?.tipo ? { tipo: filtro.tipo as any } : {}),
      ...(filtro?.bancada ? { bancada: filtro.bancada } : {}),
      ...(filtro?.tema ? { tema: filtro.tema } : {}),
      ...(filtro?.apenasNaoRevisadas ? { apenasNaoRevisadas: true } : {}),
    });
  }

  /** Registra manualmente uma decisão, suposição, termo, exclusão ou restrição (CONT-03). */
  registrarDecisaoManual(pid: string, body: Record<string, unknown>) {
    this.active(pid);
    const tema = typeof body.tema === "string" ? body.tema.trim() : "";
    const texto = typeof body.texto === "string" ? body.texto.trim() : "";
    if (!tema) throw new ProjectError("informe o tema da decisão (tema)");
    if (!texto) throw new ProjectError("informe o texto da decisão (texto)");
    if (texto.length > 1000) throw new ProjectError("texto da decisão longo demais (máximo 1000 caracteres)");
    const tipos = ["decisao", "suposicao", "termo", "exclusao", "restricao"] as const;
    const tipo = typeof body.tipo === "string" && (tipos as readonly string[]).includes(body.tipo) ? (body.tipo as (typeof tipos)[number]) : "decisao";
    const custos = ["baixo", "medio", "alto"] as const;
    const custo = typeof body.custoSeErrado === "string" && (custos as readonly string[]).includes(body.custoSeErrado) ? (body.custoSeErrado as (typeof custos)[number]) : undefined;
    const reg = this.decisoes.registrar({
      projeto: pid,
      tema,
      texto,
      tipo,
      origem: "usuario",
      ...(typeof body.bancada === "string" && body.bancada.trim() ? { bancada: body.bancada.trim() } : {}),
      ...(typeof body.porque === "string" && body.porque.trim() ? { porque: body.porque.trim() } : {}),
      ...(custo ? { custoSeErrado: custo } : {}),
      ...(typeof body.mudaProduto === "boolean" ? { mudaProduto: body.mudaProduto } : {}),
      at: this.now(),
    });
    this.touch(pid, true);
    return reg;
  }

  /** Confirma, rejeita ou marca como revisada uma decisão/suposição (CONT-03 + DESC-04). */
  atualizarDecisao(pid: string, did: string, body: Record<string, unknown>) {
    this.active(pid);
    const atual = this.decisoes.obter(pid, did);
    if (!atual) throw new ProjectError("decisão não encontrada", 404);
    const statuses = ["ativa", "substituida", "rejeitada", "precisa_confirmar"] as const;
    let out = atual;
    if (body.status !== undefined) {
      if (typeof body.status !== "string" || !(statuses as readonly string[]).includes(body.status)) {
        throw new ProjectError(`status inválido: use ${statuses.join(", ")}`);
      }
      const next = this.decisoes.atualizarStatus(pid, did, body.status as (typeof statuses)[number]);
      if (next) out = next;
    }
    if (body.revisada !== undefined) {
      if (typeof body.revisada !== "boolean") throw new ProjectError("revisada precisa ser true ou false");
      const next = this.decisoes.marcarRevisada(pid, did, body.revisada);
      if (next) out = next;
    }
    this.touch(pid, true);
    return out;
  }

  /** Lista entregas estruturadas (handoffs) gravadas no projeto (CONT-04). */
  listarHandoffs(pid: string, opts?: { bancada?: string; apenasAtivos?: boolean }) {
    this.row(pid);
    return this.handoffs.listar(pid, opts);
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

  private summary(r: ProjectRow, benches = this.o.projects.benches(r.id)) {
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      kind: r.kind,
      plataformas: r.plataformas ?? plataformasDoTipo(r.kind),
      designSystemCompartilhado: r.designSystemCompartilhado ?? temDesignSystemCompartilhado(r.plataformas ?? plataformasDoTipo(r.kind)),
      ...(r.verificacao ? { verificacao: r.verificacao } : {}),
      ...(r.pastaExterna ? { pastaExterna: true, pastaConfiavel: r.pastaConfiavel !== false } : {}),
      status: this.status(r, benches),
      summary: r.summary,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      archived: r.archived,
      ctx: this.ctx(r, benches).ctx,
      cost: { total: this.cost(r, benches).total },
      benches: benches.map((b) => ({ id: b.id, name: b.name, state: b.state, rotuloEstado: rotuloEstadoBancada(b), progress: progress(b) })),
      agentsWorking: benches.reduce((n, b) => n + b.agents.filter((a) => a.state === "working").length, 0),
      // trabalhando agora (chat simples, chat do chefe ou bancada rodando): o ponto da barra lateral lê daqui sem abrir o projeto
      ocupado: !!(this.conversas.ocupada(r.id) || this.lives.get(r.id)?.chat?.session.isBusy || benches.some((b) => b.state === "running")),
    };
  }

  /** Projeto inteiro no formato do front (CONTRATO.md / app-data.js), com a árvore da pasta. */
  view(id: string) {
    const r = this.row(id);
    // antes de ler as mensagens: os cartões dos trabalhos que esperam resposta voltam aqui
    if (r.modo === "conversa" && !r.archived) this.conversas.abrir(r.id);
    const benches = this.o.projects.benches(r.id);
    const status = this.status(r, benches);
    const { tree, truncated } = listTree(this.dirOf(r));
    const ctx = this.ctx(r, benches);
    const plataformas = r.plataformas ?? plataformasDoTipo(r.kind);
    const designSystemCompartilhado = r.designSystemCompartilhado ?? temDesignSystemCompartilhado(plataformas);
    const registros = this.decisoes.listar(r.id);
    const naoRevisadas = registros.filter((d) => d.tipo === "suposicao" && d.status === "ativa" && !d.revisada).length;
    const autoInfo = this.autonomiaInfo.get(r.id);
    const cicloAtual = this.avaliarCicloAtual(r, benches);
    const contratosLista = this.contratos.listar(r.id);
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      kind: r.kind,
      plataformas,
      designSystemCompartilhado,
      verificacao: r.verificacao ?? "equilibrada",
      ciclo: {
        etapa: cicloAtual.etapa,
        rotulo: cicloAtual.rotulo,
        faltas: cicloAtual.falta,
        etapas: cicloAtual.etapas,
        progressoPct: cicloAtual.progressoPct,
      },
      contratos: contratosLista,
      ...(r.integracaoOk ? { integracaoOk: true } : {}),
      ...(r.revisaoFinalOk ? { revisaoFinalOk: true } : {}),
      ...(r.entregueEm ? { entregueEm: r.entregueEm } : {}),
      ...(r.filaPerguntas?.length ? { filaPerguntas: r.filaPerguntas.map((q) => ({ id: q.id, benchId: q.benchId, pergunta: q.args.pergunta })) } : {}),
      ...(r.pastaExterna ? { pastaExterna: r.pastaExterna, pastaConfiavel: r.pastaConfiavel !== false } : {}),
      ...(r.reconhecidoEm ? { reconhecidoEm: r.reconhecidoEm } : {}),
      autonomia: {
        pausado: this.autonomiaPausada.has(r.id),
        ...(autoInfo?.sigoPara ? { sigoPara: autoInfo.sigoPara } : {}),
        ...(autoInfo?.motivo ? { motivo: autoInfo.motivo } : {}),
      },
      suposicoesNaoRevisadas: naoRevisadas,
      status,
      summary: r.summary,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      archived: r.archived,
      permissionMode: r.permissionMode,
      modo: r.modo ?? "bancadas",
      ...(r.modo === "conversa" ? { conversa: this.conversas.estado(r.id) ?? { ocupada: false, tarefas: [], agentes: [], desligados: [], processos: [] } } : {}),
      ...this.conversas.paraTela(r),
      ...(this.o.mes ? { usoMes: this.o.mes.uso() } : {}),
      chefe: { nome: nomeDoChefe(r.name), ...(r.chefe?.instrucoes ? { instrucoes: r.chefe.instrucoes } : {}), ...(r.chefe?.conselho ? { conselho: true } : {}) },
      ctx: ctx.ctx,
      ctxParts: ctx.parts,
      cost: this.cost(r, benches),
      // o modelo de cada nível (a caixa de texto do chat mostra o do nível escolhido)
      modelos: this.modelosDoChat(),
      benches: benches.map(benchView),
      steps: this.steps(r, benches, status),
      decisions: r.decisions.map(({ q, a }) => ({ q, a })),
      registrosDecisao: registros,
      ...(r.aprovacoes?.length ? { aprovacoes: r.aprovacoes } : {}),
      tree,
      ...(truncated ? { treeTruncated: true } : {}),
      messages: this.o.projects.messages(r.id),
      artefatos: this.artefatos.lista(r.id),
    };
  }

  update(id: string, patch: { name?: unknown; summary?: unknown; permissionMode?: unknown; archived?: unknown; chefe?: unknown; modo?: unknown }) {
    const r = this.row(id);
    const known = ["name", "summary", "permissionMode", "archived", "chefe", "modo"];
    const extra = Object.keys(patch).filter((k) => !known.includes(k));
    if (extra.length) throw new ProjectError(`campos não aceitos: ${extra.join(", ")} (use ${known.join(", ")})`);
    if (patch.archived !== undefined) {
      if (typeof patch.archived !== "boolean") throw new ProjectError("archived precisa ser true ou false");
      if (patch.archived) return this.archive(id);
      r.archived = false;
    } else if (r.archived) throw new ProjectError("Este projeto está arquivado. Restaure para continuar.", 409);
    if (patch.name !== undefined) {
      const name = typeof patch.name === "string" ? patch.name.replace(/\s+/g, " ").trim() : "";
      if (!name) throw new ProjectError("o nome não pode ficar vazio");
      if (name.length > MAX_NAME) throw new ProjectError(`nome longo demais (máximo ${MAX_NAME} caracteres)`);
      if (name !== r.name) this.renewChat(id); // o chefe muda de nome junto com o projeto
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
      r.chefe = ins || conselho ? { ...(ins ? { instrucoes: ins } : {}), ...(conselho ? { conselho: true } : {}) } : undefined;
    }
    if (patch.summary !== undefined) {
      if (typeof patch.summary !== "string") throw new ProjectError("summary precisa ser texto");
      if (patch.summary.length > MAX_SUMMARY) throw new ProjectError(`resumo longo demais (máximo ${MAX_SUMMARY} caracteres)`);
      r.summary = patch.summary.trim();
    }
    let saiuDaConversa = false;
    if (patch.modo !== undefined) {
      if (patch.modo !== "bancadas" && patch.modo !== "conversa") throw new ProjectError("modo inválido: use conversa ou bancadas");
      if (patch.modo !== (r.modo ?? "bancadas")) {
        const live = this.lives.get(id);
        const ocupado = this.conversas.ocupada(id) || [live?.chat, ...(live ? live.benches.values() : [])].some((h) => h?.session.isBusy);
        if (ocupado) throw new ProjectError("o projeto está trabalhando: pare antes de trocar o modo do chat", 409);
        saiuDaConversa = r.modo === "conversa";
        r.modo = patch.modo;
      }
    }
    const mode = this.checkMode(patch.permissionMode);
    if (mode && mode !== r.permissionMode) {
      r.permissionMode = mode;
      const live = this.lives.get(id);
      for (const h of [live?.chat, ...(live ? live.benches.values() : [])]) h?.session.setPermissionMode(mode);
    }
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    // processos e servidores MCP do chat simples ficariam abertos sem ninguém para usá-los; sem esperar, como ao arquivar
    if (saiuDaConversa) void this.conversas.fechar(id);
    this.touch(id, true);
    return this.view(id);
  }

  /** Arquivar: para o que estiver rodando e tira o projeto da lista. Nada é apagado (nem a pasta). */
  archive(id: string) {
    const r = this.row(id);
    this.stop(id);
    // sem esperar: a pasta não muda de lugar
    void this.conversas.fechar(id);
    r.archived = true;
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    this.touch(id, true);
    return this.view(id);
  }

  /**
   * Excluir de vez: para o que estiver rodando, apaga a pasta do projeto (com os snapshots em .armes/) e tudo o que é
   * dele no banco (bancadas, mensagens, eventos, quadro, artefatos, sessões e execuções). Não tem volta, então exige
   * `confirmar` = o nome exato do projeto. A pasta só é apagada se estiver dentro da pasta dos projetos; se não der para
   * apagá-la (arquivo aberto em outro programa), nada sai do banco e o erro diz o motivo.
   */
  async excluir(id: string, confirmar: unknown) {
    const r = this.row(id);
    if (typeof confirmar !== "string" || confirmar.trim() !== r.name) throw new ProjectError(`para excluir, confirme com o nome exato do projeto (“${r.name}”)`);
    const live = this.lives.get(id);
    if (live?.restoring) throw new ProjectError("restaurando um snapshot do projeto: tente de novo em instantes", 409);
    const ehPastaExterna = !!r.pastaExterna;
    const base = resolve(this.o.projectsDir);
    const dir = resolve(this.dirOf(r));
    if (!ehPastaExterna && (!dir.startsWith(base + sep) || dir === base)) {
      throw new ProjectError("a pasta do projeto está fora da pasta dos projetos: não apago", 409);
    }
    // dados de antes desta trava: outro projeto aberto na mesma pasta perderia os arquivos
    const outro = ehPastaExterna ? undefined : this.o.projects.listProjects().find((p) => p.id !== id && p.pastaExterna && (resolve(p.pastaExterna) === dir || resolve(p.pastaExterna).startsWith(dir + sep)));
    if (outro) throw new ProjectError(`o projeto “${outro.name}” usa esta mesma pasta: exclua ele primeiro (a pasta fica)`, 409);
    this.stop(id);
    const handles = () => (live ? [live.chat, ...live.benches.values()] : []).filter((h): h is NonNullable<typeof h> => !!h);
    for (let i = 0; i < 100 && (handles().some((h) => h.session.isBusy) || (live?.terminando.size ?? 0) > 0 || (live?.starting.size ?? 0) > 0); i++) await new Promise((ok) => setTimeout(ok, 50));
    for (const h of handles()) h.off();
    this.lives.delete(id);
    for (let i = 0; i < 100 && this.conversas.ocupada(id); i++) await new Promise((ok) => setTimeout(ok, 50));
    // no Windows, processo com a pasta aberta impede a troca de nome
    await this.conversas.fechar(id);
    this.conversas.esquecer(id);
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
      this.artefatos.removerProjeto(id);
      this.observacoes.removerProjeto(id);
      this.registroConversa.removerProjeto(id);
      this.trabalhos.removerProjeto(id);
      this.o.store.apagarSessoes(`${PROJECT_SESSION_PREFIX}${id}:`);
      this.o.projects.deleteProject(id);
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
    this.emit(id, { type: "deleted", projectId: id }, false);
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
    const r = this.row(id);
    const b = this.o.projects.getBoard(r.id);
    return b ? { board: b.board, updatedAt: b.updatedAt, rev: b.rev } : { board: null, updatedAt: null, rev: 0 };
  }

  /**
   * Grava o quadro inteiro (o JSON que o BoardApp serializa). Confere só a forma de cima (v 1, listas, vista) e o
   * tamanho; o conteúdo dos itens é do front. `board: null` apaga. Projeto arquivado recusa (409).
   */
  saveBoard(id: string, body: { board?: unknown }) {
    const r = this.active(id);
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

  private status(r: ProjectRow, benches: BenchRow[]): ProjectStatus {
    // arquivado: o Parar já foi chamado; nunca aparece "rodando" nem "aguardando você"
    if (r.archived) return "archived";
    const live = this.lives.get(r.id);
    const aplicaveis = benches.filter((b) => b.state !== "nao_se_aplica");
    if (aplicaveis.some((b) => b.state === "waiting") || live?.waiting.size) return "waiting";
    if (aplicaveis.some((b) => b.state === "running") || live?.chat?.session.isBusy) return "running";
    if (aplicaveis.length && aplicaveis.every((b) => b.state === "done")) return "done";
    return r.status === "draft" ? "draft" : "running";
  }

  /** Etapas do projeto: Escopo, uma por bancada aplicável, Integração, Entrega (CHEF-04 usa ciclo real). */
  private steps(r: ProjectRow, benches: BenchRow[], status: ProjectStatus) {
    const map = { done: "done", running: "now", waiting: "now", idle: "todo", nao_se_aplica: "skipped" } as const;
    const aplicaveis = benches.filter((b) => b.state !== "nao_se_aplica");
    const started = aplicaveis.some((b) => b.state !== "idle") || r.status !== "draft";
    const allDone = aplicaveis.length > 0 && aplicaveis.every((b) => b.state === "done");
    const integEstado = r.integracaoOk ? "done" : allDone ? (status === "done" ? "now" : "now") : "todo";
    const entregaEstado = r.entregueEm ? "done" : r.revisaoFinalOk ? "now" : status === "done" && r.integracaoOk ? "now" : "todo";
    return [
      { n: "Escopo", s: started ? "done" : "now" },
      ...benches.map((b) => ({ n: b.name, s: map[b.state], b: b.id })),
      { n: "Integração", s: integEstado },
      { n: "Entrega", s: entregaEstado },
    ];
  }

  /** Custo real por parte: cada bancada que já rodou e o Chat (execuções + conversa das sessões do projeto). */
  cost(r: ProjectRow, benches = this.o.projects.benches(r.id)) {
    const usd = (sid: string) => {
      const s = this.o.store.getSession(sid);
      return s ? s.runsUsd + s.chatUsd : undefined;
    };
    const parts: [string, number][] = [];
    for (const b of benches) {
      const v = usd(benchSessionId(r.id, b.id));
      if (v !== undefined) parts.push([b.name, r6(v)]);
    }
    for (const b of benches) {
      const v = usd(testeSessionId(r.id, b.id));
      if (v) parts.push([`Teste: ${b.name}`, r6(v)]);
    }
    parts.push(["Chat", r6(usd(chatSessionId(r.id)) ?? 0)]); // a conversa com o chefe do projeto (nome mantido: o front e os testes leem "Chat")
    const conversa = this.registroConversa.custoTotal(r.id);
    if (conversa > 0) parts.push(["Conversa", r6(conversa)]);
    return { total: r6(parts.reduce((s, p) => s + p[1], 0)), parts };
  }

  /**
   * Contexto (0-100) em quatro partes, estimado por caracteres (~4 por token, janela de 200 mil tokens):
   * sistema (prompts fixos do chefe do projeto e dos agentes das bancadas), conversa (mensagens recentes), arquivos (lidos
   * por read_file na execução atual) e ferramentas (saídas das outras ferramentas na execução atual).
   */
  private ctx(r: ProjectRow, benches: BenchRow[]) {
    const pct = (chars: number) => (chars / 4 / CTX_TOKENS) * 100;
    let sistema = 1200; // instruções do chefe do projeto e das ferramentas
    for (const b of benches) {
      const d = b.definida ? this.defOf(b) : undefined;
      const a = d?.agentes.find((x) => x.principal);
      if (a) sistema += a.prompt.length;
    }
    // a conversa conta o texto das mensagens e o JSON dos diagramas apresentados por elas (o modelo os escreveu e os relê no histórico)
    const recent = this.o.projects.messages(r.id, 40);
    const shown = new Set(recent.flatMap((m) => (m.diagrams ?? (m.diagram ? [m.diagram] : [])).map((d) => d.id)));
    const diagramChars = benches.flatMap((b) => b.diagrams).filter((d) => shown.has(d.id)).reduce((s, d) => s + JSON.stringify(d.data ?? {}).length, 0);
    // o HTML de artefato escrito na própria resposta (bloco ```artefato do chefe) também está no histórico
    const conversa = recent.reduce((s, m) => s + m.t.length, 0) + diagramChars + Artefatos.charsEmbutidos(recent);
    const parts = { sistema: pct(sistema), conversa: pct(conversa), arquivos: pct(r.filesChars), ferramentas: pct(r.toolsChars) };
    // nunca passa de 100%: o excesso sai da conversa, depois das ferramentas e dos arquivos
    for (const k of ["conversa", "ferramentas", "arquivos"] as const) {
      const over = parts.sistema + parts.conversa + parts.arquivos + parts.ferramentas - 100;
      if (over > 0) parts[k] = Math.max(0, parts[k] - over);
    }
    const round = (n: number) => Math.round(n * 10) / 10;
    const out = { sistema: round(parts.sistema), conversa: round(parts.conversa), arquivos: round(parts.arquivos), ferramentas: round(parts.ferramentas) };
    return { ctx: round(Math.min(100, parts.sistema + parts.conversa + parts.arquivos + parts.ferramentas)), parts: out };
  }

  /** Recalcula o estado do projeto e avisa (evento `project`) se mudou; `usage` se o custo mudou. */
  private touch(pid: string, force = false) {
    const r = this.o.projects.getProject(pid);
    if (!r) return;
    const benches = this.o.projects.benches(pid);
    const live = this.live(pid);
    const s = this.summary(r, benches);
    if (force || s.status !== live.lastStatus) {
      live.lastStatus = s.status;
      this.emit(pid, { type: "project", info: s });
    }
    const cost = this.cost(r, benches);
    if (cost.total !== live.lastTotal) {
      live.lastTotal = cost.total;
      const ctx = this.ctx(r, benches);
      this.emit(pid, { type: "usage", cost, ctx: ctx.ctx, ctxParts: ctx.parts });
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

  private saveBench(pid: string, b: BenchRow) {
    // nome da fase atual vai junto (o front não conhece a definição)
    if (b.fase) {
      const def = this.defOf(b);
      const nome = def ? (faseDe(def, b.fase.atual)?.nome ?? "") : b.fase.atualNome;
      if (nome !== undefined) b.fase.atualNome = nome;
    }
    const pos = this.o.projects.benches(pid).findIndex((x) => x.id === b.id);
    this.o.projects.saveBench(pid, pos < 0 ? 99 : pos, b);
    this.emit(pid, { type: "bench", bench: benchView(b) });
  }

  private bench(pid: string, bid: string): BenchRow {
    const b = this.o.projects.benches(pid).find((x) => x.id === bid);
    if (!b) throw new ProjectError("bancada não encontrada neste projeto", 404);
    return b;
  }

  // ---------------------------------------------------------------- sessões

  private sessionOpts(r: ProjectRow, sessionId: string, extra: Partial<SessionOptions> = {}): SessionOptions {
    return {
      project: this.dirOf(r),
      sessionId,
      // CHEF-22: pasta externa só sai do modo somente leitura ("plan") após confirmação explícita de confiança
      permissionMode: r.pastaConfiavel === false ? "plan" : r.permissionMode,
      ...(this.o.audit ? { audit: this.o.audit } : {}),
      ...(this.o.askTimeoutMs !== undefined ? { askTimeoutMs: this.o.askTimeoutMs } : {}),
      ...(this.o.toolDriver ? { toolDriver: this.o.toolDriver } : {}),
      ...(this.o.now ? { now: this.o.now } : {}),
      ...extra,
    };
  }

  private modelosDoChat(): Record<"light" | "medium" | "heavy", string> {
    const cfg = this.o.ajustes?.cfgPara(this.o.cfg) ?? this.o.cfg;
    return { light: cfg.tiers.light.model, medium: cfg.tiers.medium.model, heavy: cfg.tiers.heavy.model };
  }

  /** Histórico de conversa pura (só usuário e respostas diretas do chefe) para restaurar na recriação da sessão (INC-14). */
  private historicoDoChefe(pid: string): { role: "user" | "commander"; text: string }[] {
    return this.o.projects
      .messages(pid, 200)
      .filter((m) => {
        if (m.from === "me") return !m.queued && !m.discarded && !!m.t.trim();
        return !m.bench && !m.system && !m.ask && !!m.t.trim();
      })
      .slice(-16)
      .map((m) => ({ role: m.from === "me" ? ("user" as const) : ("commander" as const), text: m.t }));
  }

  private chat(pid: string): Session {
    const live = this.live(pid);
    if (live.chat && !(live.chat.stale && !live.chat.session.isBusy)) return live.chat.session;
    live.chat?.off();
    const r = this.row(pid);
    const base = this.o.ajustes?.cfgPara(this.o.cfg) ?? this.o.cfg;
    const userUsd = this.o.ajustes?.limites().execucaoUsd;
    const cfg = { ...base, stop: limitesDoChat(base.stop, userUsd) };
    const propor = this.config.propostas ? { extraTools: () => this.config.toolsProposta(pid) } : {};
    const persona = { nome: nomeDoChefe(r.name), system: () => systemDoChefe(this.o.projects.getProject(pid) ?? r) };
    const s = new Session(
      cfg,
      this.chatFlow(),
      this.makeLlm(cfg),
      this.o.store,
      this.sessionOpts(r, chatSessionId(pid), {
        context: () => this.contextText(pid),
        persona,
        conversaInicial: this.historicoDoChefe(pid),
        tetoLeituraChars: 30_000,
        afinidade: `proj:${pid}:chat`,
        resumo: "template",
        memoriaProjeto: loadProjectContext(this.dirOf(r), { maxChars: 4000 }).block || undefined,
        estadoProjeto: () => this.estadoCongeladoDoProjeto(pid),
        pedidoDaTarefa: (resumoChefe, falaLiteral) => {
          const cur = this.o.projects.getProject(pid) ?? r;
          const benches = this.o.projects.benches(pid);
          const dec = this.respostasDoProjeto(cur, benches).slice(-20).map((d) => `- ${d.q}: ${d.a}`);
          return [
            resumoChefe ? `Resumo do chefe: ${resumoChefe}` : "",
            `Pedido literal do usuário: ${falaLiteral}`,
            cur.summary ? `Resumo do projeto: ${cur.summary}` : "",
            dec.length ? `Decisões ativas do projeto:\n${dec.join("\n")}` : "",
          ]
            .filter(Boolean)
            .join("\n\n");
        },
        antesDeGravar: async () => {
          try {
            const dir = this.dirOf(this.row(pid));
            ensureGitignore(dir);
            await this.snap.create(dir, "antes: tarefa do chat");
          } catch {
            /* snapshot indisponível não impede a tarefa */
          }
        },
        ...propor,
      }),
    );
    live.chat = { session: s, off: s.subscribe((e) => this.onEvent(pid, undefined, e)) };
    s.recover();
    return s;
  }

  /** Árvore das delegações do chat simples (src/projects/conversa-projeto.ts). */
  delegacoes(pid: string, limite?: unknown) {
    return this.conversas.delegacoes(pid, limite);
  }

  /** Medição de um especialista sozinho (bench/conversa): só em projetos no modo conversa. */
  medirEspecialista(pid: string, pedido: Record<string, unknown>) {
    return this.conversas.medirEspecialista(pid, pedido);
  }

  /** Para um especialista do chat simples (o principal e os outros seguem). */
  pararAgente(pid: string, id: unknown) {
    return this.conversas.pararAgente(pid, id);
  }

  /** O chefe mudou de identidade (nome do projeto): a sessão do chat é refeita quando ficar livre. */
  private renewChat(pid: string) {
    const live = this.lives.get(pid);
    if (!live?.chat) return;
    live.chat.stale = true;
    this.dropStale(pid);
  }

  /** Sessão da instância `bid` (o id da instância, não o da definição: a Interface do mobile usa a definição front-end). */
  private benchSession(pid: string, bid: string, def: BancadaDef, agenteId?: string, opts?: { maxTurns?: number }): Session {
    const live = this.live(pid);
    const h = live.benches.get(bid);
    const a = (agenteId && def.agentes.find((x) => x.id === agenteId)) || def.agentes.find((x) => x.principal)!;
    // descoberta em fases: cada passo pode ser de outro agente; a sessão (livre entre passos) é refeita para ele
    const outroAgente = !!h && (h.agente ?? def.agentes.find((x) => x.principal)!.id) !== a.id && !h.session.isBusy;
    if (h && !(h.stale && !h.session.isBusy) && !outroAgente && !opts?.maxTurns) return h.session;
    h?.off();
    const r = this.row(pid);
    // a bancada tem teto próprio de chamadas, tempo e trava de gasto por tier (ECON-22)
    const base = this.cfgDoAgente(pid, bid, a);
    const userUsd = this.o.ajustes?.limites().execucaoUsd;
    const cfg = { ...base, stop: limitesDaBancada(base.stop, a.tier, userUsd) };
    const ajuste = this.config.ajusteDe(def, a, pid);
    const dir = this.dirOf(r);
    const ehVerificador = a.papel === "verificador" || a.papel === "revisor";
    const ehProduto = def.id === "produto";
    const temInfraFase = !!def.fases?.some((f) => f.id === "infra") || ehProduto;
    const imagens = temFases(def) && (def.id === "front-end" || def.fases?.some((f) => f.id === "referencias")) ? this.ferramentasDeImagem(pid, bid) : [];
    // CONT-01: memória do projeto (teto ~1.000 tokens = 4.000 chars); verificadores/revisores não recebem (recebem pacote)
    const memoriaProjeto = !ehVerificador ? loadProjectContext(dir, { maxChars: 4000 }).block || undefined : undefined;
    // CONT-02: <estado_projeto> congelado por execução (fora do verificador)
    const estadoProjeto = !ehVerificador ? () => this.estadoCongeladoDoProjeto(pid, bid, def) : undefined;
    const bRow = this.o.projects.benches(pid).find((x) => x.id === bid);
    const nivel = bRow?.verificacao ?? r.verificacao ?? "equilibrada";
    const pol = politicaDe(nivel);
    // EXEC-02 + VERI-03: portões grátis no gancho de parada para agentes que gravam código
    const ehCodigo = def.tipoEntrega !== "documento" && !ehVerificador && a.gravarEm?.some((p) => !/^plano\/|^docs\/|^artefatos\//.test(p));
    const gates: SessionOptions["gates"] = ehCodigo ? ({ exec }) => this.portoesDaEntrega(pid, bid, def, dir, exec) : undefined;
    // INC-05 + VERI-02: verificador que encerrar sem `relatar_parecer` nem linha `VEREDITO:` recebe cobrança 1× em cache quente
    let cobrouVeredito = false;
    let cobrouEntrega = 0;
    const reviewExtra =
      ehVerificador
        ? ({ output }: { output: string }) => {
            if (cobrouVeredito) return null;
            const curBench = this.o.projects.benches(pid).find((x) => x.id === bid);
            if (curBench?.fase?.passo?.tipo !== "verificar") return null;
            if (curBench.fase.passo.parecerEstruturado) return null;
            if (lerParecer(output).veredito !== "inconclusivo") return null;
            cobrouVeredito = true;
            return "Seu parecer não trouxe `relatar_parecer` nem a linha obrigatória `VEREDITO: aprovado` ou `VEREDITO: corrigir`. Responda novamente no formato exigido, começando com `VEREDITO: aprovado` ou `VEREDITO: corrigir`.";
          }
        : async () => {
            // encerrou em texto, sem concluir_tarefa/concluir_fase: só vale se a entrega existe de fato
            const falta = await this.faltaNaEntrega(pid, bid);
            if (!falta || cobrouEntrega >= MAX_COBRANCAS_ENTREGA) return null;
            cobrouEntrega++;
            return `Esta etapa ainda não foi entregue: ${falta}. Faça o que falta e encerre com a ferramenta de conclusão (\`concluir_tarefa\` ou \`concluir_fase\`).`;
          };
    const extraToolsDinamicas = () => {
      const curBench = this.o.projects.benches(pid).find((x) => x.id === bid);
      const passoCur = curBench?.fase?.passo;
      const fCur = passoCur ? faseDe(def, passoCur.fase) : undefined;
      const baseTools = [...this.config.ferramentasDaBancada(pid, bid, def, dir, { propor: !!a.principal }), this.ferramentaArtefato(pid, bid), ...imagens];
      // CONT-15 + CONT-18 ([MEDIR], posição fixa após ferramentas canônicas; só entram se a técnica estiver ligada)
      const optInTools = [
        ...(this.tecnicaAtiva("memoria-busca")
          ? [
              ferramentaMemoria(this.observacoes, pid, {
                dirProjeto: dir,
                fontesExtras: () => ({
                  decisoes: this.decisoes.listar(pid),
                  handoffs: this.handoffs.listar(pid),
                  mensagens: this.o.projects.messages(pid, 100),
                }),
              }),
            ]
          : []),
        ...(this.tecnicaAtiva("mapa-codigo") ? [ferramentaMapa(dir)] : []),
      ];
      if (!temFases(def)) return [...baseTools, ...optInTools];
      if (passoCur?.tipo === "checar") {
        // DESC-10: checagem do construtor só recebe listar_duvidas (somente leitura)
        return [
          ferramentaListarDuvidas((duvidas: DuvidaConstrutor[]) => {
            const cur = this.bench(pid, bid);
            if (!cur.fase?.passo) return "não há checagem em andamento";
            cur.fase.passo.duvidas = duvidas;
            this.saveBench(pid, cur);
            return null;
          }),
        ];
      }
      if (passoCur?.tipo === "verificar") {
        // VERI-02: relatar_parecer ancorado no pacote de revisão (além do fallback textual legado)
        return [
          ...baseTools,
          ferramentaRelatarParecer(
            (parecer) => {
              const cur = this.bench(pid, bid);
              if (!cur.fase?.passo) return "não há verificação em andamento";
              cur.fase.passo.parecerEstruturado = parecer;
              this.saveBench(pid, cur);
            },
            () => {
              const pkt = this.pacotesAtivos.get(`${pid}:${bid}`);
              const curB = this.o.projects.benches(pid).find((x) => x.id === bid);
              if (!pkt) return undefined;
              return {
                arquivosNoPacote: pkt.arquivosNoPacote,
                conteudoPorArquivo: pkt.conteudoPorArquivo,
                textoPacote: pkt.diff,
                ...(passoCur.rodada > 0 && curB?.fase?.parecerEstruturado
                  ? { achadosAnterioresIds: curB.fase.parecerEstruturado.achados.map((x) => x.id) }
                  : {}),
              };
            },
          ),
        ];
      }
      if (ehVerificador) return baseTools;
      const faseTools = ferramentasDaFase(this.cbDaFase(pid, bid), {
        tarefas: def.fases!.some((f) => f.agente === a.id && (f.tipo === "descoberta" || f.registraTarefas)),
        suposicao: true,
        infraestrutura: temInfraFase,
        plataformas: ehProduto,
        emImplementacao: fCur?.tipo === "implementacao",
        concluirTarefa: fCur?.tipo === "implementacao" && !!passoCur?.tarefa,
        dirProjeto: dir,
        contratosExistentes: this.contratos.listar(pid).map((c) => c.id),
      });
      // EXEC-15: na rodada de correção com parecer estruturado, autor pode contestar ou comprovar cada achado
      const responderTools =
        passoCur && passoCur.rodada > 0 && curBench?.fase?.parecerEstruturado?.achados.length
          ? [
              ferramentaResponderParecer(
                (itens) => {
                  const cur = this.bench(pid, bid);
                  if (!cur.fase?.passo) return "não há correção em andamento";
                  cur.fase.passo.respostasParecer = itens;
                  this.saveBench(pid, cur);
                },
                () => ({
                  achadosObrigatoriosIds: (curBench.fase?.parecerEstruturado?.achados ?? [])
                    .filter((x) => x.severidade === "grave" || x.severidade === "importante")
                    .map((x) => x.id),
                }),
              ),
            ]
          : [];
      return [...baseTools, ...faseTools, ...responderTools, ...optInTools];
    };
    const s = new Session(
      cfg,
      benchWorkflow(def, ajuste, a.id, opts),
      this.makeLlm(cfg),
      this.o.store,
      this.sessionOpts(r, benchSessionId(pid, bid), {
        silencioso: true,
        tetoLeituraChars: 30_000,
        afinidade: `proj:${pid}:bancada:${bid}:${a.id}`,
        maxDevolucoesGate: pol.devolucoesG0,
        excludePaths: () => extrairZonaExclusao(this.decisoes.listar(pid)).map((e) => ({ padrao: e.alvo, motivo: e.motivo })),
        ...(memoriaProjeto ? { memoriaProjeto } : {}),
        ...(estadoProjeto ? { estadoProjeto } : {}),
        ...(gates ? { gates } : {}),
        reviewExtra,
        extraTools: extraToolsDinamicas,
      }),
    );
    live.benches.set(bid, { session: s, off: s.subscribe((e) => this.onEvent(pid, bid, e)), agente: a.id, ...(ajuste?.skills ? { skills: ajuste.skills } : {}), ...(ajuste?.usadas ? { usadas: ajuste.usadas } : {}) });
    s.recover();
    return s;
  }

  /** Configuração de modelos de um agente da bancada: modelo escolhido nesta instância (descoberta) > modelo fixo > papel/nível. */
  private cfgDoAgente(pid: string, bid: string, a: AgenteDef) {
    const aj = this.o.ajustes;
    const escolhido = this.o.projects.benches(pid).find((x) => x.id === bid)?.fase?.modelos?.[a.id];
    const modelo = escolhido ?? a.modelo;
    return aj?.cfgPara(this.o.cfg, { papel: a.papel, tier: a.tier, ...(modelo ? { modelo } : {}) }) ?? this.o.cfg;
  }

  /** Modelo que o agente vai usar (o mesmo que a sessão dele resolve). */
  private modeloDoAgente(pid: string, bid: string, a: AgenteDef): string {
    const escolhido = this.o.projects.benches(pid).find((x) => x.id === bid)?.fase?.modelos?.[a.id];
    if (escolhido) return escolhido;
    try {
      return this.makeLlm(this.cfgDoAgente(pid, bid, a)).modelFor(a.tier);
    } catch {
      return a.modelo ?? "";
    }
  }

  /** Workflow do chat com ferramentas desligadas e descrições do app (INC-31) aplicadas por nó. */
  private chatFlow(): WorkflowDef {
    const aj = this.o.ajustes;
    const wf = this.o.chatWorkflow;
    if (!aj) return wf;
    const tpChat = aj.registry.list("tool-perfil").find((t) => aj.ativa(t) && t.escopo.includes("chat"));
    const descChat = (tpChat?.dados as { descricoes?: Partial<Record<ToolName, string>> } | undefined)?.descricoes;
    let changed = false;
    const nodes = wf.nodes.map((n) => {
      const node = n as typeof n & { tools?: unknown; agent?: string; writePaths?: string[]; descricoes?: Partial<Record<ToolName, string>> };
      if (!node.tools) return n;
      const base = toolsOf(node.tools);
      const t = aj.ferramentas(aj.papelDoAgente(node.agent), base);
      const grava = t.some((x) => x === "write_file" || x === "edit_file");
      const aplicarDesc = grava && descChat && Object.keys(descChat).length > 0;
      if (t.length === base.length && !aplicarDesc) return n;
      changed = true;
      const { tools: _t, writePaths, ...rest } = node;
      return {
        ...rest,
        ...(t.length ? { tools: t } : {}),
        ...(writePaths && grava ? { writePaths } : {}),
        ...(aplicarDesc ? { descricoes: { ...descChat, ...(node.descricoes ?? {}) } } : {}),
      } as typeof n;
    });
    return changed ? { ...wf, nodes } : wf;
  }

  /**
   * Contexto do chefe do projeto com orçamento por seção (INC-14, INC-15, INC-55, INC-53):
   * resumo do projeto, decisões e todos os cartões abertos nunca são cortados no meio.
   * No modo `consulta` (chat global), omite instruções de orquestração (`BANCADA_HELP`, etc.).
   */
  private contextText(pid: string, opts: { consulta?: boolean } = {}): string {
    const r = this.o.projects.getProject(pid);
    if (!r) return "";
    const benches = this.o.projects.benches(pid);
    const focus = this.lives.get(pid)?.focus;
    const ciclo = this.avaliarCicloAtual(r, benches);
    const head = [
      `Projeto: ${r.name} (${KIND_TXT[r.kind]}).`,
      `Etapa do ciclo: ${ciclo.rotulo}${ciclo.falta.length ? `; falta: ${ciclo.falta.join("; ")}` : ""}.`,
      `Bancadas: ${benches.map((b) => `${b.name} (${this.estadoParaOChefe(b)})`).join(", ")}.`,
      `Ids das bancadas: ${benches.map((b) => `${b.name} = ${b.id}`).join(", ")}.${focus ? ` Em foco: ${focus}.` : ""}`,
    ].join("\n");
    const abertos = this.aprovacaoParaOChefe(pid).trim();
    const resumoProj = r.summary ? `Resumo: ${r.summary}` : "";
    const todasDec = this.respostasDoProjeto(r, benches);
    const decLinhas: string[] = [];
    let decChars = 0;
    for (let i = todasDec.length - 1; i >= 0; i--) {
      const d = todasDec[i];
      const linha = `- ${d.q}: ${d.a}`;
      if (decLinhas.length > 0 && decChars + linha.length > 1600) break;
      decLinhas.unshift(linha);
      decChars += linha.length + 1;
    }
    const decSec = decLinhas.length ? `Decisões:\n${decLinhas.join("\n")}` : "";
    const estado = this.resumo(pid).texto.split("\n").slice(1).filter((l) => !l.startsWith("Bancadas:") && !l.startsWith("Decisões recentes:")).join("\n");
    const corpo = [head, resumoProj, decSec, abertos, clip(estado, 1200)].filter(Boolean).join("\n");
    if (opts.consulta) return corpo;
    return `${corpo}\n\n${BANCADA_HELP}\n\n${DIAGRAM_HELP}\nPedido para ver, desenhar ou mostrar a arquitetura, o fluxo ou o plano como diagrama NÃO é TAREFA: responda com o bloco diagrama.\n\n${ARTEFATO_HELP_BLOCO}\nPedido para ver um painel, uma tabela ou um gráfico NÃO é TAREFA: responda com o bloco artefato.`;
  }

  /**
   * Todos os cartões abertos do projeto, como o chefe lê no contexto (INC-55): perguntas, aprovações de fase,
   * paradas e conferências, cada um com o id da bancada.
   */
  private aprovacaoParaOChefe(pid: string): string {
    const benches = this.o.projects.benches(pid);
    const abertos = this.o.projects.messages(pid).filter((m) => m.ask && !m.ask.picked && m.ask.kind !== "menu");
    if (!abertos.length) return "";
    const linhas: string[] = [];
    for (const card of abertos) {
      const a = card.ask!;
      const bid = a.bench;
      const b = bid ? benches.find((x) => x.id === bid) : undefined;
      const nome = b?.name ?? bid ?? "chat";
      if (a.kind === "question" && !a.modeloPara && bid) {
        linhas.push(`Pergunta aberta: a bancada ${nome} (${bid}) espera a resposta do usuário a “${a.q}”. Opções: ${a.opts.join("; ")}${a.recomendada ? ` (recomendada: ${a.recomendada})` : ""}${a.livre ? "; aceita resposta livre" : ""}.`);
      } else if (a.kind === "phase" && b) {
        const def = this.defOf(b);
        if (!def) continue;
        const f = faseDe(def, a.fase ?? "");
        const modelos = def.agentes.map((ag) => `${nomeDoAgente(ag.id)} (${ag.id}) → ${this.modeloDoAgente(pid, b.id, ag) || "modelo padrão"}`).join("; ");
        const art = this.artefatoDaFase(pid, b.id, a.fase ?? "");
        const autor = f ? def.agentes.find((ag) => ag.id === f.agente) : undefined;
        const artTxt = art
          ? ` Artefato da fase: “${art.titulo}” (versão ${art.versao}, artefatos/${art.id}/index.html)${autor ? `, feito pelo ${nomeDoAgente(autor.id)} em ${this.modeloDoAgente(pid, b.id, autor) || "modelo padrão"}` : ""}.`
          : "";
        linhas.push(`Aprovação aberta: a bancada ${b.name} (${b.id}) espera o usuário aprovar a fase “${f?.nome ?? a.fase}”.${artTxt} Modelos dos agentes da bancada: ${modelos}.${a.resumo ? ` Entrega: ${clip(a.resumo, 600)}` : ""}`);
      } else if (a.kind === "parada" && bid) {
        linhas.push(`Parada aberta: a bancada ${nome} (${bid}) parou (${a.detalhe ?? a.q}). Opções no cartão: ${a.opts.join("; ")}.`);
      } else if (a.kind === "conferencia" && bid) {
        linhas.push(`Conferência reprovada aberta: a bancada ${nome} (${bid}) falhou em \`${a.comando ?? "verificação"}\`. Opções no cartão: ${a.opts.join("; ")}.`);
      } else if (a.kind === "approval") {
        linhas.push(`Aprovação de plano aberta${bid ? ` (${nome}, ${bid})` : " (chat do projeto)"}: “${a.q}”. Opções: ${a.opts.join("; ")}.`);
      }
    }
    const rFila = this.o.projects.getProject(pid);
    for (const qf of rFila?.filaPerguntas ?? []) {
      const bn = benches.find((x) => x.id === qf.benchId)?.name ?? qf.benchId;
      linhas.push(`Pergunta na fila (${bn}, ${qf.benchId}): “${qf.args.pergunta}” (abre automaticamente assim que a pergunta atual for respondida).`);
    }
    return linhas.length ? `${linhas.join("\n")}\n` : "";
  }

  /** Estado de uma bancada como o chefe lê no contexto (com a descoberta em fases, quando a bancada tem). */
  private estadoParaOChefe(b: BenchRow): string {
    if (b.state === "nao_se_aplica") return `não se aplica${b.motivoNaoSeAplica ? ` (${b.motivoNaoSeAplica})` : ""}`;
    const def = this.defOf(b);
    const est = rotuloEstadoBancada(b);
    if (!b.definida || !def) return `${est}, sem definição: não dá para iniciar`;
    if (!temFases(def)) return est;
    const f = b.fase;
    if (!f || (!f.aprovadas?.length && !f.passo && b.state === "idle" && !b.lastRun)) return `${est}, descoberta em fases ainda não começou`;
    const atual = f.atual ? faseDe(def, f.atual)?.nome : undefined;
    return `${est}, descoberta em fases${atual ? `: fase ${atual}` : ""}`;
  }

  /** Tira os blocos ```bancada da resposta do chefe: devolve os pedidos de bancadas que existem e anota os recusados. */
  private lerPedidosDeBancada(pid: string, msg: ProjectMessage): PedidoDeBancada[] {
    const ex = extrairBancadas(msg.t);
    if (!ex.pedidos.length && !ex.erros.length) return [];
    const benches = this.o.projects.benches(pid);
    const erros = [...ex.erros];
    const ok: PedidoDeBancada[] = [];
    for (const p of ex.pedidos) {
      const b = benches.find((x) => x.id === p.bench) ?? benches.find((x) => x.name.toLowerCase() === p.bench.toLowerCase());
      if (!b) erros.push(`não existe a bancada “${p.bench}” neste projeto`);
      else ok.push({ ...p, bench: b.id });
    }
    let t = ex.text;
    if (!t && ok.length) t = `Vou iniciar ${listPt(ok.map((p) => benches.find((x) => x.id === p.bench)!.name))}.`;
    if (erros.length) t = `${t}${t ? "\n\n" : ""}_(bancada não iniciada: ${erros.join("; ")})_`;
    msg.t = t;
    return ok;
  }

  /** Grava a resposta no registro de decisões, ligada à que ficou na bancada ou no projeto. */
  private registrarResposta(pid: string, bid: string | undefined, d: { q: string; a: string; at: number }, extra: { tema?: string; fase?: string } = {}) {
    this.decisoes.registrar({
      projeto: pid,
      tema: extra.tema || "geral",
      texto: `${clip(d.q, 200)} → ${clip(d.a, 400)}`,
      tipo: "decisao",
      origem: "usuario",
      ...(bid ? { bancada: bid } : {}),
      ...(extra.fase ? { fase: extra.fase } : {}),
      fonte: fonteLegada(bid ? `bancada:${bid}` : "projeto", d),
      at: d.at,
    });
  }

  /** Respostas que continuam valendo: as trocadas ou rejeitadas no registro não vão mais para agente nenhum. */
  private respostasValidas<T extends { q: string; a: string; at: number }>(pid: string, bid: string | undefined, lista: T[]): T[] {
    if (!lista.length) return lista;
    const fora = new Set(this.decisoes.listar(pid).filter((x) => x.fonte && (x.status === "substituida" || x.status === "rejeitada")).map((x) => x.fonte!));
    return lista.filter((d) => !fora.has(fonteLegada(bid ? `bancada:${bid}` : "projeto", d)));
  }

  /** Todas as respostas do projeto que continuam valendo (do projeto e das bancadas). */
  private respostasDoProjeto(r: ProjectRow, benches: BenchRow[]) {
    return [...this.respostasValidas(r.id, undefined, r.decisions), ...benches.flatMap((b) => this.respostasValidas(r.id, b.id, b.decisions))];
  }

  /** Monta o bloco congelado `<estado_projeto>` para cache entre tarefas (CONT-02). */
  private estadoCongeladoDoProjeto(pid: string, bid?: string, def?: BancadaDef): string | undefined {
    const r = this.o.projects.getProject(pid);
    if (!r) return undefined;
    const registros = this.decisoes.listar(pid);
    const handoffs = this.handoffs.recentes(pid, 3);
    const plataformas = r.plataformas ?? plataformasDoTipo(r.kind);
    const ds = r.designSystemCompartilhado ?? temDesignSystemCompartilhado(plataformas);
    if (!registros.length && !handoffs.length && !ds && plataformas.length <= 1) return undefined;
    const consumidas = def?.consome?.map((c) => c.id);
    const bloco = montarEstadoProjeto({
      projeto: {
        nome: r.name,
        ...(r.summary ? { resumo: r.summary } : {}),
        tipo: r.kind,
        plataformas,
        ...(ds ? { designSystemCompartilhado: "Design System único compartilhado entre as plataformas visuais (plano/design-system.md)." } : {}),
      },
      registros,
      handoffs,
      ...(bid ? { bancadaAtual: bid } : {}),
      ...(consumidas?.length ? { bancadasConsumidas: consumidas } : {}),
    }).texto;
    // CONT-18 ([MEDIR]): resumo compacto <mapa_projeto> somente se técnica `mapa-resumo` estiver ativa
    if (this.tecnicaAtiva("mapa-resumo")) {
      const mapaBloco = resumoMapaProjeto(this.dirOf(r), 1500);
      if (mapaBloco) return `${bloco}\n\n${mapaBloco}`;
    }
    return bloco;
  }

  /**
   * Uma bancada terminou: o chefe recebe um aviso no chat dele e decide o próximo passo (CONT-05 + CHEF-13).
   * Só segue se autonomia não estiver pausada, não houve 2 execuções seguidas sem progresso, e passou pelo portão de encadeamento.
   */
  private avisarChefe(pid: string, bid: string, detalhe = "", opts: { forcar?: boolean; handoff?: HandoffRegistro } = {}) {
    const r = this.o.projects.getProject(pid);
    if (!r || r.archived) return;
    const b = this.o.projects.benches(pid).find((x) => x.id === bid);
    if (!b || b.state !== "done" || !b.peloChefe) return;
    const live = this.live(pid);
    // CHEF-13: autonomia pausada pelo usuário
    if (this.autonomiaPausada.has(pid) && !opts.forcar) {
      this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, ts: this.now(), t: `${b.name} terminou. O encadeamento automático está pausado; diga no chat ou clique em Continuar quando quiser seguir.` });
      return;
    }
    const prox = this.o.projects.benches(pid).find((x) => x.id !== bid && x.state === "idle" && x.definida);
    // CHEF-13: duas execuções seguidas sem progresso interrompem o encadeamento automático (quando há próxima bancada)
    if (b.semAlteracoes) {
      const n = (this.semProgressoSeguidos.get(pid) ?? 0) + 1;
      this.semProgressoSeguidos.set(pid, n);
      if (n >= 2 && prox && !opts.forcar) {
        this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, ts: this.now(), t: `${b.name} terminou sem alterações (${n} execuções seguidas sem progresso). Pausei o encadeamento automático para você conferir antes de gastar mais.` });
        return;
      }
    } else {
      this.semProgressoSeguidos.set(pid, 0);
    }
    // CONT-05: portão de encadeamento em código
    const def = this.defOf(b);
    const handoff = opts.handoff ?? this.handoffs.ultimo(pid, bid);
    const nivel = b.verificacao ?? r.verificacao ?? "equilibrada";
    if (!opts.forcar && handoff) {
      const supMudaNaoRev = this.decisoes.listar(pid, { status: "ativa", tipo: "suposicao", apenasNaoRevisadas: true }).filter((d) => d.mudaProduto).length;
      const portao = avaliarPortaoEncadeamento({
        handoff,
        tipoEntrega: def?.tipoEntrega ?? (def?.id === "produto" ? "documento" : "codigo"),
        stopKind: b.lastRun?.stopKind,
        suposicoesMudaProdutoNaoRevisadas: supMudaNaoRev,
        nivel,
      });
      if (!portao.passou && portao.bloqueante) {
        const mid = `portao-${randomUUID()}`;
        const c = montarCartaoPortao({ id: mid, benchId: bid, benchName: b.name, motivos: portao.motivos });
        b.state = "waiting";
        this.saveBench(pid, b);
        this.saveMessage(pid, { id: mid, from: "ai", bench: bid, ts: this.now(), t: c.texto, ask: c.ask });
        this.setBenchPending(pid, bid, { q: c.ask.q, opts: c.ask.opts, kind: c.ask.kind, ref: mid });
        this.touch(pid);
        return;
      }
    }
    if (live.avisos >= MAX_AVISOS_SEGUIDOS) {
      this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, t: `${b.name} terminou. O chefe já seguiu sozinho ${MAX_AVISOS_SEGUIDOS} vezes seguidas; para continuar, diga no chat o que fazer.`, ts: this.now() });
      return;
    }
    live.avisos++;
    if (prox) {
      this.autonomiaInfo.set(pid, { sigoPara: prox.name, motivo: `${b.name} terminou sem pendências bloqueantes` });
    } else {
      this.autonomiaInfo.delete(pid);
    }
    const detalheHandoff = handoff
      ? {
          entregue: handoff.entregue.map((e) => e.item),
          pendenciasBloqueantes: handoff.pendente.filter((p) => p.bloqueante).map((p) => p.item),
          artefatos: handoff.artefatos,
          suposicoesAbertas: handoff.suposicoes,
        }
      : undefined;
    try {
      this.chat(pid).send(avisoDeFim(b.name, b.id, detalhe, detalheHandoff), undefined, undefined, { automatico: true });
    } catch (err) {
      this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, t: `${b.name} terminou, mas não consegui avisar o chefe: ${err instanceof Error ? err.message : String(err)}`, ts: this.now() });
    }
  }

  /** Inicia as bancadas pedidas pelo chefe, uma de cada vez; trata suposições e caminho `direto` (CHEF-15a). */
  private async iniciarPedidos(pid: string, pedidos: PedidoDeBancada[]) {
    for (const p of pedidos) {
      try {
        // DESC-04: registra suposições declaradas pelo chefe no bloco bancada
        if (p.suposicoes?.length) {
          for (const s of p.suposicoes) {
            this.decisoes.registrar({
              projeto: pid,
              tema: s.tema || "geral",
              texto: s.suposicao,
              tipo: "suposicao",
              origem: "chefe",
              bancada: p.bench,
              ...(s.motivo ? { porque: s.motivo } : {}),
              custoSeErrado: s.custo_se_errado ?? "baixo",
              mudaProduto: !!s.muda_produto,
              at: this.now(),
            });
          }
        }
        this.live(pid).focus = p.bench;
        // CHEF-15a: caminho direto sem falta -> snapshot antes, executa focado e abre cartão "Manter" / "Desfazer"
        if (p.caminho === "direto" && (!p.falta || !p.falta.length)) {
          await this.executarDireto(pid, p);
          continue;
        }
        // CHEF-15b: caminho curto -> tarefa avulsa escopada na instância da bancada dona (sem plan-and-build.yaml)
        if (p.caminho === "curto") {
          const bCurto = this.bench(pid, p.bench);
          const defCurto = this.defOf(bCurto);
          if (defCurto && temFases(defCurto) && (bCurto.state === "idle" || bCurto.state === "done")) {
            const faseImpl = defCurto.fases!.find((f) => f.tipo === "implementacao") ?? defCurto.fases![defCurto.fases!.length - 1];
            const tid = `curto-${randomUUID().slice(0, 6)}`;
            const novaTarefa: TarefaFase = {
              id: tid,
              fase: faseImpl.id,
              titulo: clip(p.pedido || `Ajuste em ${bCurto.name}`, 100),
              foco: p.pedido || `Executar o ajuste solicitado em ${bCurto.name}`,
              tipo: "alteracao",
              feita: false,
            };
            bCurto.fase = {
              ...(bCurto.fase ?? estadoInicial(defCurto)),
              atual: faseImpl.id,
              tarefas: [...(bCurto.fase?.tarefas ?? []), novaTarefa],
            };
            this.saveBench(pid, bCurto);
            await this.startBench(pid, p.bench, p.pedido || undefined, {
              passo: { tipo: "autor", fase: faseImpl.id, agente: faseImpl.agente, tarefa: tid, rodada: 0 },
              peloChefe: true,
            });
            continue;
          }
        }
        // a bancada espera a aprovação de uma fase: o chefe repassa o ajuste (ou a aprovação) do usuário
        const card = this.cartaoDeFaseAberto(pid, p.bench);
        if (card) {
          if (!p.aprovar && !p.pedido) throw new ProjectError("diga o ajuste no pedido, ou aprove a fase");
          this.decidirDescoberta(pid, card, [p.aprovar ? OPC_APROVAR : OPC_AJUSTE], p.pedido, []);
          continue;
        }
        // a bancada fez uma pergunta: a resposta que o usuário deu ao chefe vai para ela (opção do cartão e/ou texto livre)
        const q = this.perguntaAberta(pid, p.bench);
        if (q) {
          const ask = q.ask!;
          const escolhas = opcoesDaResposta(ask.opts, !!ask.multipla, p.resposta, p.pedido);
          const texto = ask.livre && p.pedido && !(escolhas.length && semAcentos(p.pedido) === semAcentos(escolhas.join(" "))) ? clip(p.pedido, LIMITE_TEXTO_LIVRE) : "";
          if (!escolhas.length && !texto) throw new ProjectError(`a pergunta “${ask.q}” espera uma destas opções: ${ask.opts.join(", ")}`);
          this.decidirDescoberta(pid, q, escolhas, texto, []);
          continue;
        }
        await this.startBench(pid, p.bench, p.pedido || undefined, { peloChefe: true });
      } catch (err) {
        const nome = this.o.projects.benches(pid).find((x) => x.id === p.bench)?.name ?? p.bench;
        this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: p.bench, t: `Não consegui iniciar ${nome}: ${err instanceof Error ? err.message : String(err)}`, ts: this.now() });
      }
    }
  }

  /** Caminho direto (CHEF-15a): aplica ajuste pequeno sem cartão de plano, com snapshot antes e cartão Manter/Desfazer. */
  async executarDireto(pid: string, p: Pick<PedidoDeBancada, "bench" | "pedido" | "falta">) {
    if (p.falta?.length) throw new ProjectError(`caminho direto recusado porque ainda falta: ${p.falta.join(", ")}`, 400);
    const r = this.active(pid);
    const b = this.bench(pid, p.bench);
    const def = this.defOf(b);
    if (!def) throw new ProjectError(`a bancada ${b.name} não tem definição`, 409);
    const dir = this.dirOf(r);
    ensureGitignore(dir);
    const faseCodigo = temFases(def) ? [...def.fases!].reverse().find((f) => f.tipo === "implementacao") : undefined;
    // bancada que só entrega documento (Produto): o ajuste é no plano, e segue o caminho normal dela
    if (temFases(def) && !faseCodigo) return this.startBench(pid, b.id, p.pedido, { peloChefe: true });
    if (b.state === "running" || b.state === "waiting") throw new ProjectError(`${b.name} está ${b.state === "running" ? "trabalhando" : "esperando a sua resposta"}: o ajuste fica para depois`, 409);
    const snapAntes = await this.snap.create(dir, `antes direto: ${clip(p.pedido || b.name, 60)}`);
    if (snapAntes.ok) {
      b.snapshots = [...b.snapshots, { id: snapAntes.id, label: snapAntes.label, at: this.now() }].slice(-20);
      this.salvarEstadoSnapshot(pid, snapAntes.id);
    }
    b.direto = {
      pedido: p.pedido || `Ajuste em ${b.name}`,
      ...(snapAntes.ok ? { snapshot: snapAntes.id } : {}),
      antes: { state: b.state, steps: b.steps, files: [...b.files], ...(b.fase ? { fase: structuredClone(b.fase) } : {}) },
    };
    let passo: Passo | undefined;
    if (faseCodigo) {
      // uma tarefa avulsa, com as fases da bancada guardadas como estavam: não abre descoberta nem mexe no que já foi aprovado
      // sem `tipo`: a troca de um texto não tem teste próprio para rodar; os portões do projeto conferem no fim
      const tarefa: TarefaFase = { id: `direto-${randomUUID().slice(0, 6)}`, fase: faseCodigo.id, titulo: clip(b.direto.pedido, 100), foco: b.direto.pedido, feita: false };
      b.fase = { ...(b.fase ?? estadoInicial(def)), atual: faseCodigo.id, tarefas: [tarefa] };
      delete b.fase.passo;
      delete b.fase.bases;
      passo = { tipo: "autor", fase: faseCodigo.id, agente: def.agentes.find((x) => x.principal)!.id, tarefa: tarefa.id, rodada: 0 };
    }
    this.saveBench(pid, b);
    const pedido = `Ajuste direto (faça só esta mudança pontual, sem abrir plano nem perguntar): ${b.direto.pedido}`;
    try {
      await this.startBench(pid, b.id, pedido, passo ? { passo } : { peloChefe: false });
    } catch (err) {
      const cur = this.bench(pid, b.id);
      this.voltarDoDireto(cur);
      this.saveBench(pid, cur);
      throw err;
    }
    return { ok: true, ...(snapAntes.ok ? { snapshotAntes: snapAntes.id } : {}) };
  }

  /** Devolve à bancada o estado que ela tinha antes do ajuste direto. Muda `b`; quem chama salva. */
  private voltarDoDireto(b: BenchRow) {
    const d = b.direto;
    if (!d) return;
    delete b.direto;
    delete b.pending;
    delete b.semAlteracoes;
    delete b.base;
    if (d.antes.fase) b.fase = d.antes.fase;
    else delete b.fase;
    b.steps = d.antes.steps;
    b.state = d.antes.state === "done" ? "done" : "idle";
    b.agents = b.agents.map((a) => ({ ...a, state: b.state === "done" ? "done" : "idle", task: "Ajuste terminado" }));
  }

  /** O ajuste direto acabou (ou parou): a bancada volta ao que era e, se a pasta mudou, abre o cartão Manter/Desfazer. */
  private async fecharDireto(pid: string, bid: string) {
    const r = this.row(pid);
    const b = this.bench(pid, bid);
    const d = b.direto;
    if (!d) return;
    const dir = this.dirOf(r);
    const arquivos = d.snapshot ? await this.arquivosMudados(dir, d.snapshot) : b.files.filter((f) => !d.antes.files.includes(f));
    const depois = d.snapshot && arquivos.length ? await this.snap.create(dir, `depois direto: ${clip(d.pedido, 60)}`) : undefined;
    const cur = this.bench(pid, bid);
    this.voltarDoDireto(cur);
    const evidencia = this.evidencias.get(`${pid}:${bid}`)?.resumir().linhaResumo;
    if (evidencia) cur.ultimaEvidencia = evidencia;
    this.saveBench(pid, cur);
    if (arquivos.length && d.snapshot && depois?.ok) {
      const mid = `direto-${randomUUID()}`;
      const c = montarCartaoDireto({ id: mid, benchId: bid, resumo: d.pedido, arquivos, snapshotAntes: d.snapshot, snapshotDepois: depois.id, ...(evidencia ? { evidencia } : {}) });
      this.saveMessage(pid, { id: mid, from: "ai", bench: bid, ts: this.now(), t: c.texto, ask: c.ask });
    } else
      this.saveMessage(pid, {
        id: randomUUID(),
        from: "ai",
        system: true,
        bench: bid,
        ts: this.now(),
        t: arquivos.length
          ? `Ajuste aplicado em ${listPt(arquivos.slice(0, 10))}. Não consegui guardar uma cópia da pasta, então não dá para desfazer por aqui.`
          : `O ajuste “${clip(d.pedido, 120)}” terminou sem mudar nenhum arquivo.`,
      });
    this.touch(pid);
  }

  /** "Desfazer" do ajuste direto: volta a pasta ao que era antes dele. Se não der, diz por quê e o cartão reabre. */
  private async desfazerDireto(pid: string, mid: string) {
    const ask = this.o.projects.getMessage(pid, mid)?.ask;
    const recusar = (motivo: string) => {
      const m = this.o.projects.getMessage(pid, mid);
      if (m?.ask) this.saveMessage(pid, { ...m, ask: { ...m.ask, picked: null } });
      this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, ...(ask?.bench ? { bench: ask.bench } : {}), ts: this.now(), t: `Não desfiz o ajuste: ${motivo}` });
      this.touch(pid);
    };
    try {
      const antes = ask?.mudou?.snapshotAntes;
      if (!ask?.bench || !antes) return recusar("não há cópia da pasta de antes dele.");
      const dir = this.dirOf(this.row(pid));
      if (ask.mudou?.snapshotDepois) {
        // o snapshot é da pasta inteira: desfazer agora levaria junto o que foi feito depois do ajuste
        const depois = await this.arquivosMudados(dir, ask.mudou.snapshotDepois);
        if (depois.length) return recusar(`a pasta mudou depois dele (${listPt(depois.slice(0, 5))}${depois.length > 5 ? " e outros" : ""}), e voltar apagaria isso também. Peça no chat para reverter só o ajuste.`);
      }
      await this.restoreBench(pid, ask.bench, antes);
    } catch (err) {
      recusar(err instanceof Error ? `${err.message}.` : String(err));
    }
  }

  /** Ao subir: migra formatos legados (CONT-21), concilia bancadas abertas e reabre cartões pós-execução (CHEF-21). */
  private reconcile() {
    for (const r of this.o.projects.listProjects()) {
      const benches = this.o.projects.benches(r.id);
      // CONT-21: migrações tolerantes e idempotentes (decisões legadas -> project_decisions; TarefaFase.feita -> estado)
      try {
        migrarDecisoesLegadas(this.decisoes, r.id, r.decisions, benches);
      } catch {
        /* tolerante */
      }
      for (const b of benches) {
        if (b.fase) {
          const validas = this.defOf(b)?.fases?.map((f) => f.id);
          const migrada = migrarEstadoFasesLegado(b.fase, validas?.length ? { fasesValidas: validas } : undefined);
          if (migrada && JSON.stringify(migrada) !== JSON.stringify(b.fase)) {
            b.fase = migrada as EstadoFases;
            this.saveBench(r.id, b);
          }
        }
        if (b.state !== "running" && b.state !== "waiting") continue;
        b.state = "idle";
        delete b.pending;
        b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" ? { ...a, state: "idle", task: "Parado: o app foi fechado" } : a));
        // com evento: a tela que volta a se ligar (?after= o último que viu) recebe a mudança, e não fica com o estado velho
        this.saveBench(r.id, b);
      }
      for (const m of this.o.projects.messages(r.id)) {
        if (m.ask && !m.ask.picked && (m.ask.kind === "permission" || m.ask.kind === "approval")) {
          m.ask.picked = "—";
          m.ask.pending = false;
          this.saveMessage(r.id, { ...m, t: `${m.t}\n\n_(pergunta encerrada: o app foi fechado)_` });
        }
        // cartões pós-execução (com ou sem fases) não dependem de uma execução aberta em memória: continuam abertos (CHEF-21)
        if (m.ask && !m.ask.picked && m.ask.pending && ehCartaoPosExecucao(m.ask.kind) && m.ask.bench) {
          const benches = this.o.projects.benches(r.id);
          const b = benches.find((x) => x.id === m.ask!.bench);
          if (b) {
            b.state = "waiting";
            b.pending = { q: m.ask.q, opts: m.ask.opts, kind: m.ask.kind, ref: m.id, work: "Aguardando sua resposta" };
            b.agents = b.agents.map((a) => ({ ...a, state: "waiting", task: "Aguardando sua resposta" }));
            this.saveBench(r.id, b);
          }
        }
      }
    }
    for (const run of this.o.store.openRuns()) {
      const m = run.session?.match(/^projeto:([^:]+):(chat|bancada:([^:]+))$/);
      if (!m) continue;
      const r = this.o.projects.getProject(m[1]);
      if (!r || r.archived) continue;
      try {
        if (m[2] === "chat") this.chat(r.id);
        else {
          const b = this.o.projects.benches(r.id).find((x) => x.id === m[3]);
          const def = b && this.defOf(b);
          if (def) this.benchSession(r.id, m[3], def);
        }
      } catch {
        /* segue: a execução fica para quando a sessão for aberta */
      }
    }
  }

  // ---------------------------------------------------------------- eventos do núcleo → projeto

  private onEvent(pid: string, bid: string | undefined, e: any) {
    const r = this.o.projects.getProject(pid);
    if (!r) return;
    const live = this.live(pid);
    switch (e.type) {
      case "delta": {
        // o bloco ```diagrama não aparece ao vivo: só a parte visível do texto acumulado vai para o front
        const key = `${e.target}:${e.id}`;
        const st = live.streams.get(key) ?? { acc: "", sent: 0 };
        st.acc += e.text;
        live.streams.set(key, st);
        const vis = semBancadaAoVivo(semArtefatoAoVivo(visibleWhileStreaming(st.acc)));
        if (vis.length <= st.sent) return;
        const text = vis.slice(st.sent);
        st.sent = vis.length;
        this.emit(pid, { type: "delta", ...(bid ? { bench: bid } : {}), target: e.target, id: e.id, text }, false);
        return;
      }
      case "message": {
        if (e.streaming) {
          this.emit(pid, { type: "delta", ...(bid ? { bench: bid } : {}), target: "message", id: e.id, text: "", start: true }, false);
          return;
        }
        if (e.role === "user") {
          if (bid) return; // o pedido montado para a bancada não vai para o chat
          const prev = this.o.projects.getMessage(pid, e.id);
          if (typeof e.text === "string" && e.text.startsWith(AVISO_DO_ARMES)) {
            // aviso automático ao chefe (uma bancada terminou): no chat é uma nota do sistema, não fala do usuário
            const fim = /a bancada (.+?) \(id [^)]+\) terminou\.(.*?) Decida o próximo passo/.exec(e.text);
            this.saveMessage(pid, { id: e.id, from: "ai", system: true, t: fim ? `${fim[1]} terminou.${fim[2]} O chefe do projeto vai decidir o próximo passo.` : e.text.slice(AVISO_DO_ARMES.length).trim(), ts: prev?.ts ?? this.now() });
            break;
          }
          this.saveMessage(pid, {
            id: e.id,
            from: "me",
            t: e.text,
            ts: prev?.ts ?? this.now(),
            ...(e.queued ? { queued: true } : {}),
            ...(e.discarded ? { discarded: true } : {}),
            ...(e.anexos?.length ? { anexos: e.anexos } : {}),
          } as ProjectMessage);
          this.activate(r);
        } else {
          live.streams.delete(`message:${e.id}`);
          const msg: ProjectMessage = { id: e.id, from: "ai", t: e.text, ts: this.now(), ...(bid ? { bench: bid } : {}), ...(e.role === "system" ? { system: true } : {}), ...(e.falha ? { falha: e.falha } : {}) };
          if (e.role !== "system") {
            // artefato antes do diagrama: o HTML do bloco ```artefato não passa pela leitura dos diagramas
            this.artefatos.anexarDoTexto(pid, msg, { origem: bid ? "bancada" : "chefe", ...(bid ? { benchId: bid } : {}) });
            this.attachDiagrams(pid, msg, bid, "chat");
          }
          // o chefe do projeto inicia bancadas com o bloco ```bancada (src/projects/orquestracao.ts)
          const pedidos = !bid && e.role !== "system" ? this.lerPedidosDeBancada(pid, msg) : [];
          this.saveMessage(pid, msg);
          if (pedidos.length) void this.iniciarPedidos(pid, pedidos);
        }
        break;
      }
      case "approval": {
        const ref = `${e.runId}|${e.stepId}`;
        const mid = `ap-${e.runId}-${e.stepId}`;
        if (e.status === "pending") {
          live.waiting.add(ref);
          const q = e.message as string;
          const retomar = e.stepId === RESUME_STEP;
          const opts = retomar ? [OPC_RETOMAR, OPC_ENCERRAR] : [OPC_APROVAR_PLANO, OPC_PEDIR_AJUSTE_PLANO];
          this.saveMessage(pid, {
            id: mid,
            from: "ai",
            t: e.content ? `${q}\n\n${clip(String(e.content), 4000)}` : q,
            ts: this.now(),
            ...(bid ? { bench: bid } : {}),
            ask: { q, opts, recomendada: opts[0], picked: null, kind: "approval", ref, pending: true, ...(bid ? { bench: bid } : {}) },
          });
          if (bid) this.setBenchPending(pid, bid, { q, opts, kind: "approval", ref });
        } else {
          live.waiting.delete(ref);
          this.closeAsk(pid, mid, e.stepId === RESUME_STEP ? (e.status === "approved" ? OPC_RETOMAR : OPC_ENCERRAR) : e.status === "approved" ? OPC_APROVAR_PLANO : e.status === "revised" ? OPC_PEDIR_AJUSTE_PLANO : "Rejeitar");
          if (bid) this.clearBenchPending(pid, bid, ref);
        }
        break;
      }
      case "permission": {
        const mid = `perm-${e.id}`;
        if (e.status === "pending") {
          live.waiting.add(e.id);
          const what = e.args?.path ? `${e.tool} em ${e.args.path}` : e.args?.command ? `${e.tool}: ${clip(String(e.args.command), 120)}` : e.tool;
          const q = `Permitir ${what}?`;
          const who = bid ? this.bench(pid, bid).name : "O chat";
          this.saveMessage(pid, {
            id: mid,
            from: "ai",
            t: `${who} pede permissão (${e.reason}).`,
            ts: this.now(),
            ...(bid ? { bench: bid } : {}),
            ask: { q, opts: ["Permitir", "Negar"], picked: null, kind: "permission", ref: e.id, pending: true, ...(bid ? { bench: bid } : {}) },
          });
          if (bid) this.setBenchPending(pid, bid, { q, opts: ["Permitir", "Negar"], kind: "permission", ref: e.id });
        } else {
          live.waiting.delete(e.id);
          this.closeAsk(pid, mid, e.status === "allowed" ? "Permitir" : "Negar", e.decidedBy === "timeout" ? "sem resposta a tempo: negado" : e.decidedBy === "stop" ? "parado" : undefined);
          if (bid) this.clearBenchPending(pid, bid, e.id);
        }
        break;
      }
      case "tool": {
        if (e.status === "running") return;
        if (e.name === "read_file") r.filesChars += e.outputChars ?? 0;
        else r.toolsChars += e.outputChars ?? 0;
        this.o.projects.updateProject(r);
        if (bid && (e.name === "write_file" || e.name === "edit_file") && e.status === "ok") live.writes.set(bid, (live.writes.get(bid) ?? 0) + 1);
        if (bid && (e.name === "write_file" || e.name === "edit_file") && e.status === "ok" && typeof e.path === "string") {
          const b = this.bench(pid, bid);
          if (!b.files.includes(e.path)) {
            b.files.push(e.path);
            this.saveBench(pid, b);
          }
          // EXEC-06: registra edição no livro de evidências da execução
          const evKey = `${pid}:${bid}`;
          let livro = this.evidencias.get(evKey);
          if (!livro) this.evidencias.set(evKey, (livro = new LivroEvidencias()));
          livro.registrarEdicao(e.path, { ts: this.now() });
        }
        if (bid && e.name === "bash" && typeof e.args?.command === "string") {
          const cmdRaw = String(e.args.command);
          const saidaRaw = typeof e.output === "string" ? e.output : "";
          const cls = classificarComando("bash", { command: cmdRaw }, saidaRaw);
          if (cls.verificacao) {
            const evKey = `${pid}:${bid}`;
            let livro = this.evidencias.get(evKey);
            if (!livro) this.evidencias.set(evKey, (livro = new LivroEvidencias()));
            const ult = saidaRaw.trim().split(/\r?\n/).filter((l: string) => l.trim()).pop() ?? "";
            const resEv = cls.resultado === "passou" ? "pass" : cls.resultado === "falhou" ? "fail" : "inconclusive";
            livro.registrarVerificacao(cmdRaw, resEv, clip(ult, 180), { ts: this.now() });
          }
        }
        // o chat desenha uma linha de ação por evento: quem fez (agent), o comando (bash) e, se falhou, a última linha da saída
        const cmd = e.name === "bash" && typeof e.args?.command === "string" ? clip(String(e.args.command).replace(/\s+/g, " ").trim(), 160) : undefined;
        const out = e.status === "error" && typeof e.output === "string" ? clip(String(e.output).trim().split(/\r?\n/).filter((l: string) => l.trim()).pop() ?? "", 200) : undefined;
        this.emit(pid, { type: "tool", ...(bid ? { bench: bid } : {}), ...(e.agentId ? { agent: e.agentId } : {}), name: e.name, status: e.status, ...(e.path ? { path: e.path } : {}), ...(cmd ? { cmd } : {}), ...(out ? { out } : {}), ms: e.ms });
        break;
      }
      case "narration": {
        // a frase do agente antes das ferramentas: o chat a mostra entre as linhas de ação
        if (typeof e.text === "string" && e.text.trim()) this.emit(pid, { type: "narration", ...(bid ? { bench: bid } : {}), ...(e.agentId ? { agent: e.agentId } : {}), text: e.text });
        return;
      }
      case "chat": {
        if (!bid && e.turno) this.medirConversa(pid, e.turno as Usage, String(e.model ?? "desconhecido"));
        break;
      }
      case "agent": {
        this.trackAgent(pid, bid, e.agent as AgentInfo);
        if (!bid || e.agent.id === "commander") return;
        this.onBenchAgent(pid, bid, e.agent as AgentInfo);
        return;
      }
      case "run": {
        const run = e.run as RunInfo;
        const key = bid ?? "chat";
        if (live.runs.get(key) !== run.id) {
          live.runs.set(key, run.id);
          if (bid) {
            live.writes.set(bid, 0);
            this.evidencias.set(`${pid}:${bid}`, new LivroEvidencias());
          }
          r.filesChars = 0;
          r.toolsChars = 0;
          this.o.projects.updateProject(r);
        }
        const medir = FINAL_RUN.includes(run.status) ? this.prepararMedicao(pid, bid, run) : undefined;
        if (bid) {
          if (FINAL_RUN.includes(run.status)) {
            // marcado já aqui (antes dos awaits do snapshot): o passo seguinte da descoberta espera este fim terminar
            const lv = this.live(pid);
            lv.terminando.add(bid);
            void this.onBenchEnd(pid, bid, run).finally(() => {
              lv.terminando.delete(bid);
              medir?.();
              // qualquer fim (entrega, cartão, erro, Parar) pode ter liberado a vez de quem espera na fila de código
              this.iniciarProximaNaFila(pid);
            });
          }
          else {
            const b = this.bench(pid, bid);
            const want = run.status === "waiting_approval" ? "waiting" : "running";
            if (b.state !== want && !(want === "running" && b.pending)) {
              b.state = want;
              this.saveBench(pid, b);
            }
          }
        }
        if (FINAL_RUN.includes(run.status)) {
          if (!bid) medir?.();
          this.dropStale(pid);
        }
        break;
      }
    }
    this.touch(pid);
  }

  /** Guarda modelo, custo, turnos e tokens dos agentes de cada execução (a medição sai quando a execução termina). */
  private trackAgent(pid: string, bid: string | undefined, a: AgentInfo) {
    if (!this.o.ajustes || !a?.runId) return;
    const live = this.live(pid);
    const key = `${bid ?? "chat"}:${a.runId}`;
    let m = live.medidas.get(key);
    if (!m) live.medidas.set(key, (m = new Map()));
    const def = bid ? this.defOf(this.bench(pid, bid)) : undefined;
    const papel = def?.agentes.find((x) => a.name.endsWith(`· ${x.id}`))?.papel ?? (a.id === "commander" ? "chefe" : a.papel) ?? "implementador";
    m.set(a.id, {
      model: a.model,
      papel,
      cost: a.usage?.costUsd ?? 0,
      provedor: a.usage?.providerUsd ?? 0,
      ...(a.usage?.costSource ? { fonte: a.usage.costSource } : {}),
      turns: a.turns ?? 1,
      input: a.usage?.input ?? 0,
      output: a.usage?.output ?? 0,
      cacheRead: a.usage?.cacheRead ?? 0,
      cacheWrite: a.usage?.cacheWrite ?? 0,
    });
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

  /**
   * Separa, quando a execução termina, o que só existe antes de o fim dela ser tratado (passo, gatilho, agentes, skills).
   * O resultado (veredito, entrega) só é conhecido depois: quem chama roda `fechar` no fim do `onBenchEnd`.
   */
  private prepararMedicao(pid: string, bid: string | undefined, run: RunInfo): () => void {
    const aj = this.o.ajustes;
    if (!aj) return () => {};
    const live = this.live(pid);
    const key = `${bid ?? "chat"}:${run.id}`;
    // o orquestrador aparece em toda execução, quase sempre sem chamar modelo nenhum
    const agEntries = [...(live.medidas.get(key)?.entries() ?? [])].filter(([id, v]) => id !== "commander" || v.cost > 0 || v.input + v.output > 0);
    const ags = agEntries.map(([, v]) => v);
    live.medidas.delete(key);
    const top = [...ags].sort((a, b) => b.cost - a.cost)[0];
    const h = bid ? live.benches.get(bid) : undefined;
    const tecnicas = aj.tecnicasDaExecucao(bid ? "bancada" : "chat", h?.skills ?? [], bid ? (h?.usadas ?? []) : undefined);
    const bench = bid ? this.o.projects.benches(pid).find((x) => x.id === bid) : undefined;
    const passo = bench?.fase?.passo ? { ...bench.fase.passo } : undefined;
    const nivelVerificacao = bench?.verificacao ?? this.o.projects.getProject(pid)?.verificacao ?? "equilibrada";
    const respondeu = !!bid && live.respondeu.delete(bid);
    const gatilho: GatilhoExecucao = !bid
      ? "chefe"
      : passo?.tipo === "verificar"
        ? "verificacao"
        : bench?.direto
          ? "direto"
          : respondeu
            ? "resposta"
            : passo?.retomadas
              ? "retomada"
              : passo?.rodada
                ? "ajuste"
                : "tarefa";
    return () => {
      const res = live.resultados.get(run.id);
      live.resultados.delete(run.id);
      const ver = run.verificacao?.veredito;
      const reprovado = ver === "fail" || !!res?.falta || (res?.parecer !== undefined && res.parecer !== "aprovado");
      const provedor = ags.reduce((s, a) => s + a.provedor, 0);
      aj.registrar({
        run: run.id,
        origem: bid ? "bancada" : "chat",
        projeto: pid,
        ...(bid ? { bancada: bid } : {}),
        ...(passo?.fase ? { fase: passo.fase } : {}),
        modelo: top?.model ?? "desconhecido",
        custo: run.totalUsd,
        ...this.origemDoCusto(run.totalUsd, provedor, top?.fonte),
        custoVerificacao: gatilho === "verificacao" ? run.totalUsd : 0,
        sucesso: run.status === "done" && !reprovado,
        turnos: ags.reduce((s, a) => s + a.turns, 0),
        status: run.status,
        // sem juiz e sem comando que prove, ninguém aprovou nada
        veredito: ver === "fail" ? "fail" : (res?.parecer ?? (ver === "pass" ? "pass" : "inconclusivo")),
        ...(run.stopKind ? { stopKind: run.stopKind } : {}),
        rodadasVerificador: gatilho === "verificacao" ? 1 : 0,
        // quem confere não grava nada por definição: não é execução perdida
        semAlteracoes: gatilho !== "verificacao" && !!res?.semAlteracoes,
        nivelVerificacao,
        gatilho,
        tecnicas,
        ts: this.now(),
        tokensInput: ags.reduce((s, a) => s + a.input, 0),
        tokensOutput: ags.reduce((s, a) => s + a.output, 0),
        cacheRead: ags.reduce((s, a) => s + a.cacheRead, 0),
        cacheWrite: ags.reduce((s, a) => s + a.cacheWrite, 0),
      });
      // ECON-01: tabela filha metricas_agentes
      for (const [agId, a] of agEntries) {
        aj.metricas.registrarAgente({
          runId: run.id,
          projeto: pid,
          ...(bid ? { bancada: bid } : {}),
          ...(passo?.fase ? { fase: passo.fase } : {}),
          agente: agId,
          papel: gatilho === "verificacao" ? "verificador" : a.papel,
          modelo: a.model,
          rodada: passo?.rodada ?? 0,
          gatilho,
          custo: a.cost,
          custoTabela: r6(Math.max(0, a.cost - a.provedor)),
          turnos: a.turns,
          tokensInput: a.input,
          tokensOutput: a.output,
          cacheRead: a.cacheRead,
          cacheWrite: a.cacheWrite,
          ts: this.now(),
        });
      }
    };
  }

  /** Uma resposta do chefe na conversa (sem tarefa): entra no custo do projeto, mas não conta como entrega nem como perda. */
  private medirConversa(pid: string, u: Usage, modelo: string) {
    const aj = this.o.ajustes;
    if (!aj || !(u.costUsd > 0 || u.input + u.output > 0)) return;
    const run = `conversa-${randomUUID()}`;
    const ts = this.now();
    const tokens = { tokensInput: u.input, tokensOutput: u.output, cacheRead: u.cacheRead ?? 0, cacheWrite: u.cacheWrite ?? 0 };
    const origem = this.origemDoCusto(u.costUsd, u.providerUsd ?? 0, u.costSource);
    aj.registrar({ run, origem: "chat", projeto: pid, modelo, custo: u.costUsd, ...origem, sucesso: true, turnos: 1, status: STATUS_CONVERSA, gatilho: "chefe", tecnicas: [], ts, ...tokens });
    aj.metricas.registrarAgente({ runId: run, projeto: pid, agente: "chefe", papel: "chefe", modelo, gatilho: "chefe", custo: u.costUsd, custoTabela: origem.custoTabela ?? 0, turnos: 1, ts, ...tokens });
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
    this.global.avisar(e, false);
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
    for (const pid of this.ouvidos()) if (this.o.projects.getProject(pid)) this.saveMessage(pid, aviso());
    this.global.salvar(aviso());
    return true;
  }

  private checarTetoDoProjeto(r: ProjectRow) {
    const cap = this.o.ajustes?.limites().projetoUsd;
    if (cap !== undefined && this.cost(r).total >= cap)
      throw new ProjectError(`o projeto chegou ao teto de gasto (${emDolares(cap)}): aumente ou tire o teto em Configurações > Modelos`, 409);
  }

  /** O menu inicial ("Por onde você quer começar?") fecha no primeiro uso do chat ou quando o projeto avança. */
  private closeMenus(pid: string) {
    for (const m of this.o.projects.messages(pid, 300)) {
      if (m.ask?.kind !== "menu" || m.ask.picked) continue;
      m.ask = { ...m.ask, picked: "—", pending: false };
      this.saveMessage(pid, m);
    }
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

  private setBenchPending(pid: string, bid: string, p: NonNullable<BenchRow["pending"]>) {
    const b = this.bench(pid, bid);
    b.pending = { ...p, work: b.agents.find((a) => a.state === "working" || a.state === "waiting")?.task ?? "Retomando o trabalho" };
    b.state = "waiting";
    b.agents = b.agents.map((a) => (a.state === "working" ? { ...a, state: "waiting", task: "Aguardando sua resposta" } : a));
    this.saveBench(pid, b);
  }

  private clearBenchPending(pid: string, bid: string, ref: string) {
    const b = this.bench(pid, bid);
    if (b.pending?.ref !== ref) return;
    delete b.pending;
    if (b.state === "waiting") b.state = "running";
    b.agents = b.agents.map((a) => (a.state === "waiting" ? { ...a, state: "working", task: "Retomando o trabalho" } : a));
    this.saveBench(pid, b);
  }

  // ---------------------------------------------------------------- diagramas apresentados pela IA

  /**
   * Resposta do chat (ou mensagem de uma bancada): tira os blocos ```diagrama, guarda os válidos e liga a mensagem a
   * eles (`diagram`/`diagrams`, o cartão "Ver diagrama" do front). Bloco inválido não vira diagrama: a mensagem ganha
   * uma nota com o motivo.
   */
  private attachDiagrams(pid: string, msg: ProjectMessage, bid: string | undefined, source: string) {
    const ex = extractDiagrams(msg.t);
    if (!ex.diagrams.length && !ex.errors.length) return;
    const refs: DiagramRef[] = [];
    const errors = [...ex.errors];
    for (const d of ex.diagrams) {
      const r = this.addDiagram(pid, d, bid, source);
      if ("error" in r) errors.push(r.error);
      else refs.push(r.ref);
    }
    let t = ex.text;
    if (!t && refs.length) t = `Apresentei ${refs.length > 1 ? "os diagramas" : "o diagrama"} ${listPt(refs.map((x) => `“${this.diagramTitle(pid, x)}”`))}.`;
    if (errors.length) t = `${t}${t ? "\n\n" : ""}_(diagrama recusado: ${errors.join("; ")})_`;
    msg.t = t;
    if (refs.length) msg.diagram = refs[0];
    if (refs.length > 1) msg.diagrams = refs;
  }

  /** Saída final de um agente de bancada: diagramas viram peças da bancada e uma mensagem no chat (com o cartão). */
  private benchOutputDiagrams(pid: string, bid: string, a: AgentInfo) {
    const live = this.live(pid);
    const key = `${a.runId}:${a.id}`;
    if (live.diagramsRead.has(key) || !a.output?.includes("```diagrama")) return;
    live.diagramsRead.add(key);
    const ex = extractDiagrams(a.output);
    const refs: DiagramRef[] = [];
    const errors = [...ex.errors];
    for (const d of ex.diagrams) {
      const r = this.addDiagram(pid, d, bid, a.id, true);
      if ("error" in r) errors.push(r.error);
      else refs.push(r.ref);
    }
    const name = this.bench(pid, bid).name;
    if (refs.length)
      this.saveMessage(pid, {
        id: randomUUID(),
        from: "ai",
        bench: bid,
        t: `${name} apresentou ${refs.length > 1 ? "os diagramas" : "o diagrama"} ${listPt(refs.map((x) => `“${this.diagramTitle(pid, x)}”`))}.`,
        ts: this.now(),
        diagram: refs[0],
        ...(refs.length > 1 ? { diagrams: refs } : {}),
      });
    if (errors.length) this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, t: `Diagrama de ${name} recusado: ${errors.join("; ")}.`, ts: this.now() });
  }

  /** `apresentar_artefato` do agente da bancada: registra artefatos/<id>/... e põe o cartão no chat (mensagem da bancada). */
  /** ver_imagem (referências e capturas) e, com a ponte do app de desktop, capturar_tela (src/projects/imagens.ts) */
  private ferramentasDeImagem(pid: string, bid: string) {
    const dir = () => this.dirOf(this.row(pid));
    const c = capturaDoAmbiente();
    return [
      ferramentaVerImagem(dir),
      ...(c
        ? [
            ferramentaCapturarTela(c, {
              dir,
              tamanhoPadrao: () => (this.row(pid).kind === "mobile" ? "celular" : "desktop"),
              htmlDoArtefato: (id) => {
                const a = this.artefatos.get(pid, id);
                if (!a || a.benchId !== bid) return null;
                try {
                  return this.artefatos.conteudo(pid, id).html;
                } catch {
                  return null;
                }
              },
            }),
          ]
        : []),
    ];
  }

  /** POST /api/projects/:id/asset: imagem anexada a um cartão da descoberta, gravada em referencias/ */
  salvarReferencia(id: string, body: Record<string, unknown>) {
    const r = this.row(id);
    const out = salvarReferencia(this.dirOf(r), body.nome, body.dados);
    this.touch(id);
    return { ok: true, ...out };
  }

  private ferramentaArtefato(pid: string, bid: string) {
    return this.artefatos.ferramenta(pid, bid, {
      nomeBancada: () => this.bench(pid, bid).name,
      salvarMensagem: (m) => this.saveMessage(pid, m),
      id: () => randomUUID(),
    });
  }

  // ---------------------------------------------------------------- descoberta em fases (src/projects/fases.ts)

  /** O que a fase exige (`exige`, DESC-08) e o plano ou as tarefas registradas ainda não têm. */
  private exigenciasEmAberto(pid: string, def: BancadaDef, b: BenchRow, f: FaseDef, entrega = ""): string[] {
    if (!f.exige) return [];
    const dir = this.dirOf(this.row(pid));
    const tarefasPorFase: Record<string, number> = {};
    for (const t of b.fase?.tarefas ?? []) tarefasPorFase[t.fase] = (tarefasPorFase[t.fase] ?? 0) + 1;
    // quem implementa não edita o plano: o que a fase exige dele vem no resumo da entrega
    const planoTexto = [lerPlanoSeguro(dir, planoDe(def)) ?? "", ...(f.tipo === "implementacao" ? [entrega] : [])].join("\n\n");
    const gate = validarGateFase({ exige: f.exige, planoTexto, tarefasPorFase, dirProjeto: dir });
    return gate.ok ? [] : gate.faltando.map((x) => x.replace(/\.$/, ""));
  }

  /** Snapshot de onde sai o diff da entrega em aberto (tarefa, fase ou bancada sem fases): não se move nas correções. */
  private baseDoDiff(pid: string, bid: string): string | undefined {
    const b = this.o.projects.benches(pid).find((x) => x.id === bid);
    const p = b?.fase?.passo;
    return (p ? b!.fase!.bases?.[p.tarefa ?? p.fase] : b?.base) ?? this.lives.get(pid)?.antes.get(bid);
  }

  /** Diff da entrega em aberto; undefined = não deu para comparar (sem git ou sem snapshot). */
  private async diffDaEntrega(pid: string, bid: string): Promise<string | undefined> {
    const base = this.baseDoDiff(pid, bid);
    if (!base) return undefined;
    const d = await (this.snap.diff ?? diffSnapshot)(this.dirOf(this.row(pid)), base).catch(() => ({ ok: false as const }));
    return d.ok ? (d.patch ?? "") : undefined;
  }

  /**
   * Quem implementa não muda o plano aprovado (é de lá que sai o critério com que o trabalho dele é conferido). Se mudou,
   * o texto aprovado volta, a versão dele fica em `.scratch/` e o chat avisa; na Econômica só avisa.
   */
  private guardarPlano(pid: string, bid: string, def: BancadaDef, dir: string) {
    const aprovado = this.lives.get(pid)?.planos.get(bid);
    if (aprovado === undefined) return;
    const rel = planoDe(def);
    const atual = lerPlanoSeguro(dir, rel);
    if (atual === aprovado) return;
    const b = this.bench(pid, bid);
    const restaura = politicaDe(b.verificacao ?? this.row(pid).verificacao ?? "equilibrada").guardaPlano === "restaura";
    const copia = `.scratch/plano-alterado-${bid}.md`;
    if (restaura) {
      mkdirSync(join(dir, ".scratch"), { recursive: true });
      if (atual) writeFileSync(join(dir, copia), atual, "utf8");
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), aprovado, "utf8");
    } else this.lives.get(pid)?.planos.set(bid, atual);
    this.saveMessage(pid, {
      id: randomUUID(),
      from: "ai",
      system: true,
      bench: bid,
      ts: this.now(),
      t: restaura
        ? `\`${rel}\` mudou enquanto ${b.name} implementava. Voltei ao texto aprovado${atual ? `; a versão alterada está em \`${copia}\`` : ""}. Se a mudança foi sua, peça o ajuste do plano pelo chat.`
        : `\`${rel}\` mudou enquanto ${b.name} implementava. Confira se os critérios continuam os que você aprovou.`,
    });
  }

  /**
   * O autor encerrou sem a ferramenta de conclusão: o que falta para a etapa valer como entregue, ou null. Numa tarefa,
   * exige arquivo alterado; numa fase, o que a fase exige no plano.
   */
  private async faltaNaEntrega(pid: string, bid: string): Promise<string | null> {
    const b = this.o.projects.benches(pid).find((x) => x.id === bid);
    const def = b && this.defOf(b);
    const p = b?.fase?.passo;
    const f = def && p ? faseDe(def, p.fase) : undefined;
    if (!b || !def || !p || !f || p.tipo !== "autor" || p.concluiu || p.perguntou) return null;
    const faltando = p.tarefa ? [] : this.exigenciasEmAberto(pid, def, b, f);
    if (faltando.length) return faltando.join("; ");
    if (f.tipo !== "implementacao") return null;
    if ((this.lives.get(pid)?.writes.get(bid) ?? 0) > 0 || (await this.diffDaEntrega(pid, bid))?.trim()) return null;
    return `nenhum arquivo foi alterado nesta ${p.tarefa ? "tarefa" : "etapa"}`;
  }

  /**
   * Portões grátis no fim da execução de quem grava código (EXEC-02 + VERI-03), valem para concluir_tarefa, concluir_fase
   * e fim em texto: primeiro o diff da entrega, depois os comandos (verificação da tarefa, tipos e testes do projeto).
   */
  private portoesDaEntrega(pid: string, bid: string, def: BancadaDef, dir: string, exec: (comando: string) => Promise<string>): Verifier[] {
    const b = this.bench(pid, bid);
    const passo = b.fase?.passo;
    const tarefa = passo?.tarefa ? b.fase?.tarefas?.find((t) => t.id === passo.tarefa) : undefined;
    // "Ainda não entregue": a conclusão só volta a valer quando o agente concluir de novo
    const reprovar = (feedback: string) => {
      const cur = this.bench(pid, bid);
      if (cur.fase?.passo?.concluiu) {
        delete cur.fase.passo.concluiu;
        this.saveBench(pid, cur);
      }
      return { ok: false, bloqueante: true, veredito: "fail" as const, costUsd: 0, feedback };
    };
    const doDiff: Verifier = {
      name: "portoes-diff-g0",
      cost: "free",
      verify: async () => {
        this.guardarPlano(pid, bid, def, dir);
        const patch = await this.diffDaEntrega(pid, bid);
        if (patch === undefined) return { ok: true, veredito: "inconclusive", costUsd: 0, feedback: "sem snapshot para comparar" };
        if (!patch.trim()) return { ok: true, veredito: "pass", costUsd: 0, feedback: "sem diff" };
        const seg = tocouSeguranca(patch);
        if (seg.bloqueia) return reprovar(`segredo detectado no diff (${seg.segredos.map((x) => x.arquivo).join(", ")})`);
        const integ = verificarIntegridadeDiff(patch, { configsPermitidas: tarefa ? tarefa.arquivos : (b.fase?.tarefas ?? []).filter((t) => t.fase === passo?.fase).flatMap((t) => t.arquivos ?? []) });
        if (integ.bloqueia) return reprovar(`integridade de testes/config violada: ${integ.duros.map((x) => x.mensagem).join("; ")}`);
        if (bid === "banco-de-dados") {
          const sqlLint = lintMigracoesDiff(patch);
          if (!sqlLint.ok) return reprovar(`migração SQL recusada: ${sqlLint.achados.map((x) => x.mensagem).join("; ")}`);
        }
        const slop = await verificadorSlop(patch).verify();
        return !slop.ok && slop.bloqueante !== false ? reprovar(slop.feedback) : { ok: true, veredito: "pass", costUsd: 0, feedback: "ok" };
      },
    };
    const deComandos: Verifier = {
      name: "testes do projeto",
      cost: "medium",
      verify: async () => {
        const implementa = !passo || faseDe(def, passo.fase)?.tipo === "implementacao";
        const { tipos, testes } = implementa ? detectarComandos(dir).comandos : {};
        const daTarefa = tarefa?.verificacao?.tipo === "comando" ? tarefa.verificacao.valor : undefined;
        const comandos = [...new Set([daTarefa, tipos, testes].map((c) => c?.trim()).filter((c): c is string => !!c))];
        let rodou = 0;
        for (const comando of comandos) {
          const saida = await exec(comando);
          const cls = classificarComando("bash", { command: comando }, saida, { forcarVerificacao: true });
          // recusado pela permissão do projeto ou interrompido pelo Parar: não prova nada, nem a favor nem contra
          if (cls.resultado === "recusado" || cls.resultado === "interrompido" || cls.resultado === "incerto" || /^erro: (?:bloqueado|negad|recusad|interrompido)/i.test(saida)) continue;
          const passou = passouVerificacao(cls);
          rodou++;
          this.evidencias.get(`${pid}:${bid}`)?.registrar({ tipo: "verificacao", comando, resultado: passou ? "pass" : "fail", ultimaLinha: cls.ultimaLinha, ehTeste: comando === testes });
          if (!passou) {
            const motivo = cls.resultado === "tempo" ? "não terminou no tempo (use execução única, sem modo watch)" : "falhou";
            return reprovar(`\`${comando}\` ${motivo}. Leia a saída, corrija a causa e conclua de novo.\n\n${saida.slice(-4000)}`);
          }
        }
        if (!rodou) return { ok: true, veredito: "inconclusive", costUsd: 0, feedback: "nenhum comando de verificação rodou" };
        return { ok: true, veredito: "pass", costUsd: 0, feedback: `${rodou} comando(s) passaram` };
      },
    };
    return [doDiff, deComandos];
  }

  /** Ganchos das ferramentas da fase (perguntar, registrar_suposicao, concluir_fase, definir_tarefas, infraestrutura, plataformas). */
  private cbDaFase(pid: string, bid: string) {
    return {
      perguntar: (a: PerguntaArgs) => this.perguntaDaFase(pid, bid, a),
      concluir: (resumo: string, handoff?: Omit<ConcluirFaseArgs, "resumo">) => {
        const b = this.bench(pid, bid);
        if (!b.fase?.passo) return "não há fase em andamento nesta bancada";
        const def = this.defOf(b);
        const f = def && faseDe(def, b.fase.passo.fase);
        const entrega = [resumo, ...(handoff?.entregue ?? []).map((x) => x.item)].join("\n");
        const faltando = def && f ? this.exigenciasEmAberto(pid, def, b, f, entrega) : [];
        if (faltando.length) return `a fase “${f!.nome}” ainda não pode ser concluída:\n- ${faltando.join("\n- ")}`;
        // VERI-17: aviso não bloqueante se resumo traz frases de enchimento
        const avTexto = analisarTextoAgente(resumo, "resumo");
        if (avTexto.length) {
          this.saveMessage(pid, {
            id: randomUUID(),
            from: "ai",
            system: true,
            bench: bid,
            ts: this.now(),
            t: `Aviso de qualidade de texto (${b.name}): ${avTexto.map((x) => x.mensagem).join("; ")}.`,
          });
        }
        b.fase.passo.concluiu = resumo;
        if (handoff) b.fase.passagem = handoff;
        else delete b.fase.passagem;
        this.saveBench(pid, b);
        return null;
      },
      concluirTarefa: async (a: ConcluirTarefaArgs) => {
        const b = this.bench(pid, bid);
        const def = this.defOf(b);
        const passo = b.fase?.passo;
        if (!def || !b.fase || !passo?.tarefa) return "não há tarefa de implementação em andamento nesta bancada";
        const tarefa = b.fase.tarefas?.find((t) => t.id === passo.tarefa);
        if (!tarefa) return `tarefa desconhecida: ${passo.tarefa}`;
        // EXEC-15: na rodada de correção com parecer estruturado, exige responder_parecer antes de concluir_tarefa
        if (passo.rodada > 0 && b.fase.parecerEstruturado) {
          const criticos = b.fase.parecerEstruturado.achados.filter(
            (x) => x.severidade === "grave" || x.severidade === "importante",
          );
          if (criticos.length > 0 && !(passo.respostasParecer && passo.respostasParecer.length >= criticos.length)) {
            return "antes de chamar concluir_tarefa numa rodada de correção, responda a cada achado grave/importante com responder_parecer (corrigido ou contestado com evidência)";
          }
        }
        const rProj = this.row(pid);
        const dir = this.dirOf(rProj);
        const nivel = b.verificacao ?? rProj.verificacao ?? "equilibrada";
        const antesSnap = this.baseDoDiff(pid, bid);
        let diffTexto = "";
        let arquivosAlterados: string[] = [];
        if (antesSnap) {
          const d = await (this.snap.diff ?? diffSnapshot)(dir, antesSnap).catch(() => ({ ok: false as const, patch: "" }));
          if (d.ok) {
            diffTexto = d.patch ?? "";
            arquivosAlterados = parseDiffUnificado(diffTexto).map((x) => x.caminho);
          }
        }
        if (tarefa.tipo !== "documento" && !diffTexto.trim() && (this.lives.get(pid)?.writes.get(bid) ?? 0) === 0) {
          return "nenhuma alteração detectada nos arquivos da tarefa (diff vazio); implemente a tarefa antes de chamar concluir_tarefa";
        }
        // VERI-09b: arquivos alterados fora do escopo declarado pela tarefa
        if (tarefa.arquivos?.length && arquivosAlterados.length) {
          const fora = verificarArquivosForaDoEscopo(arquivosAlterados, tarefa.arquivos);
          if (fora.extras.length && nivel === "forte") {
            return `arquivos alterados fora do escopo declarado pela tarefa: ${fora.extras.join(", ")} (permitidos: ${tarefa.arquivos.join(", ")})`;
          }
        }
        // VERI-17 + CONT-11: anti-slop de texto + termos proibidos do glossário
        if (diffTexto) {
          const glossario = this.decisoes
            .listar(pid, { status: "ativa", tipo: "termo" })
            .map((reg) => {
              const m = /evitar:\s*([^\n.;]+)/i.exec(reg.texto);
              const evitar = m ? m[1].split(/[,/]/).map((s) => s.trim()).filter(Boolean) : [];
              return { termo: reg.tema, evitar };
            })
            .filter((g) => g.evitar.length > 0);
          const txtRes = analisarTextoNoDiff(diffTexto, {
            faseDetalhes: passo.fase === "detalhes",
            glossario,
          });
          if (txtRes.duros.length) {
            return `texto de exemplo ou bloqueio encontrado no diff: ${txtRes.duros.map((x) => x.mensagem).join("; ")}`;
          }
        }
        // EXEC-08a: primeiro movimento por tipo de tarefa (Equilibrada/Forte)
        const livro = this.evidencias.get(`${pid}:${bid}`);
        if (tarefa.tipo && livro) {
          const pm = verificarPrimeiroMovimento({
            tipo: tarefa.tipo,
            nivel,
            evidencias: livro.resumir(),
            arquivosAlterados,
          });
          if (!pm.ok && pm.bloqueante) {
            return `primeiro movimento (${tarefa.tipo}) não cumprido: ${pm.motivos.join("; ")}`;
          }
        }
        // Salvar desvios como suposições visíveis
        for (const dv of a.desvios ?? []) {
          this.decisoes.registrar({
            projeto: pid,
            tema: dv.tema || "geral",
            texto: dv.descricao,
            tipo: "suposicao",
            origem: `agente:${bid}/${passo.agente}`,
            bancada: bid,
            fase: passo.fase,
            ...(dv.motivo ? { porque: dv.motivo } : {}),
            custoSeErrado: dv.custoSeErrado ?? "baixo",
            mudaProduto: false,
            at: this.now(),
          });
        }
        // a evidência e o `- [x]` no plano só entram quando a conferência passa (depoisDoPassoDaFase)
        passo.concluiu = a.resumo;
        delete b.fase.passagem; // o relatório de passagem da fase de plano não fala da implementação
        this.saveBench(pid, b);
        return null;
      },
      definirTarefas: (fase: string, tarefas: Omit<TarefaFase, "fase" | "feita">[]) => {
        const b = this.bench(pid, bid);
        const def = this.defOf(b);
        const f = def && faseDe(def, fase);
        if (!def || !b.fase) return "não há fase em andamento nesta bancada";
        if (!f || f.tipo !== "implementacao") return `fase de implementação desconhecida: ${fase} (use ${(def.fases ?? []).filter((x) => x.tipo === "implementacao").map((x) => x.id).join(", ")})`;
        const outras = (b.fase.tarefas ?? []).filter((t) => t.fase !== fase);
        const ids = new Set(outras.map((t) => t.id));
        b.fase.tarefas = [...outras, ...tarefas.map((t) => ({ ...t, id: ids.has(t.id) ? `${fase}-${t.id}` : t.id, fase, feita: false }))];
        b.steps = passosDaBancada(def, b.fase);
        this.saveBench(pid, b);
        return null;
      },
      registrarSuposicao: (s: SuposicaoArgs) => {
        const b = this.bench(pid, bid);
        this.decisoes.registrar({
          projeto: pid,
          tema: s.tema || "geral",
          texto: s.suposicao,
          tipo: "suposicao",
          origem: `agente:${bid}/${b.fase?.passo?.agente ?? "principal"}`,
          bancada: bid,
          ...(b.fase?.atual ? { fase: b.fase.atual } : {}),
          porque: s.motivo,
          custoSeErrado: s.custoSeErrado,
          mudaProduto: s.mudaProduto,
          ...(s.ondeVale ? { ondeVale: s.ondeVale } : {}),
          ...(s.alternativas?.length ? { alternativas: s.alternativas } : {}),
          at: this.now(),
        });
        this.sincronizarPlanoDaBancada(pid, bid);
        this.touch(pid);
        return null;
      },
      definirInfraestrutura: (info: InfraestruturaArgs) => {
        this.aplicarInfraestrutura(pid, bid, info);
        return null;
      },
      definirPlataformas: (p: PlataformasArgs) => {
        this.atualizarPlataformas(pid, {
          plataformas: p.plataformas,
          ...(p.designSystemCompartilhado !== undefined ? { designSystemCompartilhado: p.designSystemCompartilhado } : {}),
          ...(p.motivo ? { motivo: p.motivo } : {}),
        });
        return null;
      },
    };
  }

  /** DESC-16a: marca bancadas não necessárias como `nao_se_aplica` (preservando as escolhidas pelo usuário) e adiciona faltantes. */
  private aplicarInfraestrutura(pid: string, _bid: string, info: InfraestruturaArgs) {
    const necessarias = new Set(info.bancadasNecessarias.map((x) => slugify(x)));
    const benches = this.o.projects.benches(pid);
    const desativadas: string[] = [];
    const adicionadas: string[] = [];
    for (const b of benches) {
      if (b.id === "produto" || b.id === "front-end" || b.id === "interface") continue;
      if (necessarias.has(b.id) || necessarias.has(b.def ?? "")) {
        if (b.state === "nao_se_aplica") {
          b.state = "idle";
          delete b.motivoNaoSeAplica;
          this.saveBench(pid, b);
        }
        continue;
      }
      if (b.escolhidaPeloUsuario || b.state === "running" || b.state === "done") continue;
      b.state = "nao_se_aplica";
      b.motivoNaoSeAplica = `${info.nivel}: ${info.porQue}`;
      this.saveBench(pid, b);
      desativadas.push(b.name);
    }
    let pos = benches.length;
    for (const reqId of necessarias) {
      if (benches.some((b) => b.id === reqId || (b.def ?? b.id) === reqId)) continue;
      const def = this.def(reqId);
      if (!def) continue;
      const novo: BenchRow = {
        id: def.id,
        name: def.nome,
        short: def.nomeCurto,
        icon: def.icone,
        definida: true,
        versao: def.versao,
        state: "idle",
        steps: def.etapas.map((t) => ({ t, done: false })),
        agents: [],
        decisions: [],
        files: [],
        diagrams: [],
        snapshots: [],
      };
      this.o.projects.saveBench(pid, pos++, novo);
      adicionadas.push(novo.name);
    }
    this.decisoes.registrar({
      projeto: pid,
      tema: "infraestrutura",
      texto: `Infraestrutura ${info.nivel}: ${info.porQue}`,
      tipo: "decisao",
      origem: "usuario",
      at: this.now(),
    });
    const msgs: string[] = [];
    if (adicionadas.length) msgs.push(`Adicionei ${listPt(adicionadas)} porque a infraestrutura escolhida (${info.nivel}) precisa.`);
    if (desativadas.length) msgs.push(`${listPt(desativadas)} marcada(s) como não aplicável (${info.nivel}); você pode reativar no painel a qualquer momento.`);
    if (msgs.length) {
      this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, ts: this.now(), t: msgs.join(" ") });
    }
    this.touch(pid, true);
  }

  /** Sincroniza marcadores de Decisões, Suposições e Glossário no plano da bancada (CONT-03). */
  private sincronizarPlanoDaBancada(pid: string, bid: string) {
    try {
      const r = this.o.projects.getProject(pid);
      const b = this.o.projects.benches(pid).find((x) => x.id === bid);
      const def = b && this.defOf(b);
      if (!r || !def) return;
      const dir = this.dirOf(r);
      const planoPath = join(dir, planoDe(def));
      if (!existsSync(planoPath)) return;
      const cur = readFileSync(planoPath, "utf8");
      const regs = this.decisoes.listar(pid);
      const next = sincronizarSecoesNoPlano(cur, regs);
      if (next !== cur) writeFileSync(planoPath, next, "utf8");
    } catch {
      /* sincronização best-effort */
    }
  }

  /** `perguntar`: recusa tema já decidido (CONT-03), aplica fila única por projeto (DESC-22) e parada na implementação (DESC-18). */
  private perguntaDaFase(pid: string, bid: string, a: PerguntaArgs): string | null {
    const b = this.bench(pid, bid);
    if (!b.fase?.passo) return "não há fase em andamento nesta bancada";
    if (a.tema && a.tema !== "geral") {
      const jaDecidido = this.decisoes.ativaNoTema(pid, a.tema);
      if (jaDecidido && jaDecidido.tipo === "decisao") {
        return `o tema "${a.tema}" já foi decidido pelo usuário (${jaDecidido.id}: "${jaDecidido.texto}"). Use essa decisão sem perguntar de novo.`;
      }
    }
    const r = this.row(pid);
    // DESC-15: em projeto existente (pastaExterna), recusa pergunta cuja resposta já está no manifesto
    if (r.pastaExterna && bid === "produto") {
      try {
        const rec = reconhecerRepositorio(this.dirOf(r));
        const chk = respostaEstaNoManifesto(a.pergunta, rec);
        if (chk.estaNoManifesto) {
          return `a resposta já consta no manifesto do projeto (${chk.motivo ?? "manifesto local"}). Leia plano/projeto.md ou o manifesto em vez de perguntar ao usuário.`;
        }
      } catch {
        /* best-effort */
      }
    }
    // DESC-22: no máximo 1 pergunta aberta por projeto; outras entram em fila persistida (sobrevive ao reinício)
    const jaAberta = this.perguntaAberta(pid);
    if (jaAberta && jaAberta.ask?.bench !== bid) {
      const item: FilaPerguntaItem = {
        id: `q-${randomUUID()}`,
        benchId: bid,
        agente: b.fase.passo.agente,
        args: a,
        criadaEm: this.now(),
      };
      const fila = [...(r.filaPerguntas ?? []), item];
      r.filaPerguntas = fila;
      r.updatedAt = this.now();
      this.o.projects.updateProject(r);
      jaAberta.ask = { ...jaAberta.ask!, filaPosicao: { atual: 1, total: 1 + fila.length } };
      this.saveMessage(pid, jaAberta);
      const cur = this.bench(pid, bid);
      cur.fase!.passo!.perguntou = true;
      if (a.parada) cur.fase!.passo!.parada = a.parada;
      cur.state = "waiting";
      this.saveBench(pid, cur);
      this.touch(pid);
      return null;
    }

    const totalFila = 1 + (r.filaPerguntas?.length ?? 0);
    const mid = `q-${randomUUID()}`;
    const quem = nomeDoAgente(b.fase.passo.agente);
    this.saveMessage(pid, {
      id: mid,
      from: "ai",
      t: `${b.name} · ${quem} pergunta:`,
      ts: this.now(),
      bench: bid,
      ask: {
        q: a.pergunta, opts: a.opcoes, picked: null, kind: "question", ref: mid, pending: true, bench: bid,
        livre: a.livre,
        ...(a.multipla ? { multipla: true } : {}),
        ...(a.anexos ? { anexos: true } : {}),
        ...(a.recomendada ? { recomendada: a.recomendada } : {}),
        ...(a.muda ? { muda: a.muda } : {}),
        ...(a.porQueRecomendo ? { porQueRecomendo: a.porQueRecomendo } : {}),
        ...(a.tema ? { tema: a.tema } : {}),
        ...(a.tipo ? { tipoPergunta: a.tipo } : {}),
        ...(totalFila > 1 ? { filaPosicao: { atual: 1, total: totalFila } } : {}),
      },
    });
    const cur = this.bench(pid, bid);
    cur.fase!.passo!.perguntou = true;
    if (a.parada) cur.fase!.passo!.parada = a.parada;
    this.saveBench(pid, cur);
    this.setBenchPending(pid, bid, { q: a.pergunta, opts: a.opcoes, kind: "question", ref: mid });
    return null;
  }

  /** DESC-22: abre a próxima pergunta da fila persistida, priorizando a bancada que destrava mais consumidoras. */
  private abrirProximaPerguntaDaFila(pid: string): void {
    const r = this.o.projects.getProject(pid);
    if (!r?.filaPerguntas?.length) return;
    if (this.perguntaAberta(pid)) return;
    const benches = this.o.projects.benches(pid);
    const defs = this.defsMap(benches);
    const impacto = (benchId: string) => {
      const produzIds = new Set((defs.get(benchId)?.produz ?? []).map((p) => p.id));
      let n = 0;
      for (const [id, d] of defs) {
        if (id === benchId) continue;
        if ((d.consome ?? []).some((c) => produzIds.has(c.id))) n++;
      }
      return n;
    };
    const ordenada = [...r.filaPerguntas].sort((a, b) => impacto(b.benchId) - impacto(a.benchId) || a.criadaEm - b.criadaEm);
    const prox = ordenada.shift()!;
    r.filaPerguntas = ordenada;
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);

    const b = benches.find((x) => x.id === prox.benchId);
    if (!b) return this.abrirProximaPerguntaDaFila(pid);
    const total = 1 + ordenada.length;
    const quem = nomeDoAgente(prox.agente);
    const a = prox.args;
    this.saveMessage(pid, {
      id: prox.id,
      from: "ai",
      t: `${b.name} · ${quem} pergunta:`,
      ts: this.now(),
      bench: b.id,
      ask: {
        q: a.pergunta, opts: a.opcoes, picked: null, kind: "question", ref: prox.id, pending: true, bench: b.id,
        livre: a.livre,
        ...(a.multipla ? { multipla: true } : {}),
        ...(a.anexos ? { anexos: true } : {}),
        ...(a.recomendada ? { recomendada: a.recomendada } : {}),
        ...(a.muda ? { muda: a.muda } : {}),
        ...(a.porQueRecomendo ? { porQueRecomendo: a.porQueRecomendo } : {}),
        ...(a.tema ? { tema: a.tema } : {}),
        ...(a.tipo ? { tipoPergunta: a.tipo } : {}),
        ...(total > 1 ? { filaPosicao: { atual: 1, total } } : {}),
      },
    });
    this.setBenchPending(pid, b.id, { q: a.pergunta, opts: a.opcoes, kind: "question", ref: prox.id });
    this.touch(pid);
  }

  /**
   * Artefato apresentado pela bancada nesta fase (o mais recente), para ir junto do cartão de aprovação: quem aprova vê
   * a entrega ali, sem procurar o cartão no meio das ações. Para no cartão de uma fase anterior.
   */
  /** O cartão de aprovação de fase ainda sem resposta (o mais recente), numa bancada com fases. */
  private cartaoDeFaseAberto(pid: string, bid?: string): ProjectMessage | undefined {
    return this.cartaoAberto(pid, "phase", bid);
  }

  /** A pergunta da bancada (descoberta em fases) ainda sem resposta, a mais recente. Escolha de modelo não conta. */
  private perguntaAberta(pid: string, bid?: string): ProjectMessage | undefined {
    const m = this.cartaoAberto(pid, "question", bid);
    return m && !m.ask!.modeloPara ? m : undefined;
  }

  private cartaoAberto(pid: string, kind: "phase" | "question", bid?: string): ProjectMessage | undefined {
    const msgs = this.o.projects.messages(pid);
    for (let i = msgs.length - 1; i >= 0; i--) {
      const a = msgs[i].ask;
      if (!a || a.picked || a.kind !== kind || !a.bench || (bid && a.bench !== bid)) continue;
      const b = this.o.projects.benches(pid).find((x) => x.id === a.bench);
      if (b && this.defOf(b)?.fases?.length) return msgs[i];
    }
    return undefined;
  }

  private artefatoDaFase(pid: string, bid: string, fase: string) {
    const msgs = this.o.projects.messages(pid);
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      if (m.bench !== bid) continue;
      if (m.ask?.kind === "phase" && m.ask.fase && m.ask.fase !== fase) return undefined;
      if (m.artefato && !m.ask) return m.artefato;
    }
    return undefined;
  }

  /** No pedido de ajuste: o artefato da fase é o assunto; o ajuste sai como versão nova dele, no mesmo caminho. */
  private notaDoArtefato(pid: string, bid: string, fase: string): string {
    const a = this.artefatoDaFase(pid, bid, fase);
    return a ? ` O ajuste é sobre o artefato “${a.titulo}” (artefatos/${a.id}/index.html): edite esse arquivo e apresente de novo com o mesmo caminho, como versão nova.` : "";
  }

  /** Cartão da fase (entrega para aprovar, ou checkpoint no fim de uma fase de implementação). */
  private cartaoDaFase(
    pid: string,
    bid: string,
    def: BancadaDef,
    fase: string,
    resumo: string,
    parecer?: string,
    extra: { veredito?: VereditoParecer; avisos?: string[]; temReprovadas?: boolean } = {},
  ) {
    const f = faseDe(def, fase);
    if (!f) return;
    const mid = `fase-${randomUUID()}`;
    const b = this.bench(pid, bid);
    const parsed = parecer !== undefined ? lerParecer(parecer) : undefined;
    const veredito = extra.veredito ?? parsed?.veredito;
    const avisos = extra.avisos ?? parsed?.avisos ?? [];
    const temReprov = extra.temReprovadas ?? !!(b.fase?.tarefas?.some((t) => t.fase === f.id && estadoDaTarefa(t) === "reprovada"));
    const vereditoTxt =
      veredito === "aprovado"
        ? "aprovou"
        : veredito === "corrigir"
          ? "ainda aponta correções (rodadas esgotadas)"
          : veredito === "inconclusivo"
            ? "o verificador não deu parecer (inconclusivo)"
            : "";
    const avisosTxt = avisos.length ? `\n\n_Avisos do parecer: ${avisos.join("; ")}._` : "";
    const opts = opcoesDoCartao(f, temReprov);
    const artefato = this.artefatoDaFase(pid, bid, f.id);
    const dir = this.dirOf(this.row(pid));
    // DESC-09: amarra o cartão ao hash sha-256 do plano + artefato da fase
    const hashPlano = this.hashDoPlanoEFase(dir, def, artefato?.id);
    const textoPlano = lerPlanoSeguro(dir, planoDe(def)) ?? "";
    // DESC-06: até 7 critérios P0 em frases simples no cartão do Produto / plano
    const aceitesP0 = textoPlano ? resumoAceitesP0ParaCartao(lerAceites(textoPlano).criterios, 7).frases : [];
    const ehAprovarProduto = def.id === "produto" && f.id === "capacidades";
    const q = temReprov
      ? `A fase “${f.nome}” terminou com tarefas reprovadas. Como seguir?`
      : ehAprovarProduto
        ? "Aprovar o produto?"
        : `Aprovar a fase “${f.nome}”?`;
    const supCard = this.decisoes.suposicoesParaCartao(pid, bid, 5);
    const evLinha = this.evidencias.get(`${pid}:${bid}`)?.resumir().linhaResumo ?? b.ultimaEvidencia;
    const ask: Ask = {
      q,
      opts,
      picked: null,
      kind: "phase",
      ref: mid,
      pending: true,
      bench: bid,
      livre: true,
      fase: f.id,
      recomendada: opts[0],
      hashPlano,
      ...(aceitesP0.length ? { aceitesP0 } : {}),
      ...(b.fase?.parecerEstruturado ? { parecerEstruturado: b.fase.parecerEstruturado } : {}),
      ...(resumo ? { resumo: clip(resumo, 2000) } : {}),
      ...(parecer ? { parecer: clip(parecer, 4000) } : {}),
      ...(veredito ? { veredito } : {}),
      ...(avisos.length ? { avisos } : {}),
      ...(supCard.visiveis.length
        ? {
            suposicoes: supCard.visiveis.map((s) => ({
              id: s.id,
              tema: s.tema,
              texto: s.texto,
              ...(s.custoSeErrado ? { custoSeErrado: s.custoSeErrado } : {}),
              ...(s.mudaProduto ? { mudaProduto: true } : {}),
            })),
            totalSuposicoes: supCard.total,
          }
        : {}),
      ...(evLinha && f.tipo === "implementacao" ? { evidencia: evLinha } : {}),
    };
    const errCard = validarCartao(ask);
    if (errCard) throw new ProjectError(errCard, 500);
    this.saveMessage(pid, {
      id: mid,
      from: "ai",
      ...(artefato ? { artefato } : {}),
      t: `${b.name}: a fase **${f.nome}** ${temReprov ? "terminou com tarefas reprovadas." : "está pronta para a sua aprovação."}${resumo ? `\n\n${clip(resumo, 2000)}` : ""}${vereditoTxt ? `\n\n_Verificador de design: ${vereditoTxt}._` : ""}${avisosTxt}`,
      ts: this.now(),
      bench: bid,
      ask,
    });
    this.setBenchPending(pid, bid, { q, opts, kind: "phase", ref: mid });
  }

  /**
   * Prepara o passo de uma bancada com fases: o pedido (passo explícito, o que ficou interrompido ou o início da fase
   * atual), a regra de outro provedor do verificador e a fase sem trabalho (vira cartão). `null` = não roda agora.
   */
  /** Planos de versões antigas (`src/PLANO-<id>.md`…) vão para `plano/<id>.md`: a descoberta continua deles em vez de recomeçar. */
  private migrarPlanosAntigos(pid: string, dir: string) {
    for (const b of this.o.projects.benches(pid)) {
      const def = this.defOf(b);
      if (!def || !temFases(def)) continue; // sem fases, o plano continua em PLANO-<id>.md (planFileOf)
      try {
        const m = migrarPlanoLegado(dir, def.id);
        if (m.migrado) this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: b.id, ts: this.now(), t: `Encontrei o plano antigo de ${b.name} em ${m.de} e movi para ${m.para}.` });
      } catch {
        /* arquivo em uso: fica para o próximo início */
      }
    }
  }

  private prepararPasso(pid: string, bid: string, def: BancadaDef, pedido?: Passo): Passo | null {
    const b = this.bench(pid, bid);
    const e: EstadoFases = b.fase ?? estadoInicial(def);
    if (!e.atual && !pedido) {
      // tudo aprovado: um novo início é um pedido livre ao implementador, seguindo o plano
      const ultima = def.fases![def.fases!.length - 1];
      pedido = { tipo: "autor", fase: ultima.id, agente: def.agentes.find((x) => x.principal)!.id, rodada: 0 };
    }
    const aberto = e.passo && !e.passo.perguntou && !e.passo.concluiu ? { ...e.passo } : undefined;
    // o passo aberto parou antes de entregar (erro, limite, Parar): a próxima execução continua de onde ele parou
    if (aberto && !aberto.interrompido && b.lastRun && b.lastRun.status !== "done") aberto.interrompido = b.lastRun.reason || "parou antes de entregar";
    let passo = pedido ?? aberto ?? passoInicial(def, e);
    if (!passo) {
      // fase de implementação com todas as tarefas encerradas: o checkpoint da fase
      b.fase = e;
      this.saveBench(pid, b);
      this.cartaoDaFase(pid, bid, def, e.atual, resumoDasTarefas(e, e.atual), e.parecer, {
        ...(e.parecerVeredito ? { veredito: e.parecerVeredito } : {}),
        ...(e.parecerAvisos?.length ? { avisos: e.parecerAvisos } : {}),
      });
      return null;
    }
    passo = { ...passo };
    delete passo.perguntou;
    delete passo.concluiu;
    // verificador de outro provedor: o modelo dele não pode ser do mesmo fabricante dos agentes citados
    const ag = def.agentes.find((x) => x.id === passo!.agente);
    if (ag?.outroProvedorQue?.length) {
      b.fase = { ...e, passo };
      this.saveBench(pid, b);
      if (!this.checarOutroProvedor(pid, bid, def, ag)) return null;
    }
    const cur = this.bench(pid, bid);
    cur.fase = { ...(cur.fase ?? e), passo };
    this.saveBench(pid, cur);
    return passo;
  }

  /**
   * Regra do verificador de outro provedor (D9 + ECON-06 antecipado): prefere o modelo mais barato do tier-alvo
   * `medium` de outro fabricante (nunca `light`; `heavy` só se não houver `medium`). Se o usuário fixou modelo em
   * Configurações/agente, respeita. Nunca trava a bancada quando o catálogo não tem outro fabricante: roda no mesmo
   * fabricante com aviso (regra de 2f41a74).
   */
  private checarOutroProvedor(pid: string, bid: string, def: BancadaDef, ag: AgenteDef): boolean {
    const meu = fabricanteDe(this.modeloDoAgente(pid, bid, ag));
    const deles = new Set(ag.outroProvedorQue!.map((id) => def.agentes.find((x) => x.id === id)).filter((x): x is AgenteDef => !!x).map((x) => fabricanteDe(this.modeloDoAgente(pid, bid, x))));
    if (meu && !deles.has(meu)) return true;
    const b = this.bench(pid, bid);
    const catalogo = (this.o.ajustes?.modelosDoCatalogo() ?? []).map((m) => ({
      id: m.id,
      nivel: m.nivelSugerido,
      entrada: m.entrada ?? undefined,
      saida: m.saida ?? undefined,
    }));
    const escolha = escolherModeloVerificador({
      fixado: b.fase?.modelos?.[ag.id],
      tierAlvo: "medium",
      catalogo,
      excluirFabricantes: deles,
      fabricanteDe,
    });
    const quem = nomeDoAgente(ag.id);
    const usados = [...deles].join(", ");
    if (!escolha.modelo) {
      this.saveMessage(pid, {
        id: randomUUID(),
        from: "ai",
        system: true,
        bench: bid,
        ts: this.now(),
        t: `${b.name}: ${escolha.recusado ?? "nenhum modelo de verificação disponível"}; o ${quem} vai conferir com o modelo padrão.`,
      });
      return true;
    }
    b.fase = { ...(b.fase ?? { aprovadas: [] }), modelos: { ...(b.fase?.modelos ?? {}), [ag.id]: escolha.modelo } } as EstadoFases;
    this.saveBench(pid, b);
    this.saveMessage(pid, {
      id: randomUUID(),
      from: "ai",
      system: true,
      bench: bid,
      ts: this.now(),
      t: escolha.aviso
        ? `${b.name}: ${escolha.aviso} (${quem} em \`${escolha.modelo}\`).`
        : `${b.name}: o ${quem} confere o trabalho com outro olhar em \`${escolha.modelo}\` (fabricante diferente de ${usados}).`,
    });
    return true;
  }

  /** Pedido de um passo (autor ou verificador), com o plano, a fase, os guias, as plataformas e as decisões. */
  private pedidoDaFase(r: ProjectRow, def: BancadaDef, b: BenchRow, passo: Passo, extra: string, pacoteRevisao?: string): string {
    const dir = this.dirOf(r);
    const e = b.fase!;
    const f = faseDe(def, passo.fase)!;
    const ler = (rel: string) => {
      try {
        return readFileSync(join(def.pasta, rel), "utf8");
      } catch {
        return "";
      }
    };
    const ag = def.agentes.find((x) => x.id === passo.agente);
    const nivel = b.verificacao ?? r.verificacao;
    const pol = nivel ? politicaDe(nivel) : undefined;
    const guias: [string, string][] =
      passo.tipo === "verificar"
        ? [...new Set([...(f.guias ?? []), ...(def.id === "front-end" ? ["guias/design-verificacao.md"] : [])])].map((g): [string, string] => [g, ler(g)]).filter(([, t]) => !!t)
        : (f.guias ?? []).map((g): [string, string] => [g, ler(g)]).filter(([, t]) => !!t);
    const textoPlanoAtual = lerPlanoSeguro(dir, planoDe(def)) ?? "";
    const mRestr = /##\s+Restri[cç][oõ]es\s+globais[^\n]*\n([\s\S]*?)(?=\n##\s|$)/i.exec(textoPlanoAtual);
    const restricoesGlobais = mRestr?.[1]?.trim() || undefined;
    const produzidoAntes = (e.tarefas ?? [])
      .filter((t) => t.fase === passo.fase && t.id !== passo.tarefa && estadoDaTarefa(t) === "aprovada")
      .flatMap((t) => [...(t.produz ?? []), ...(t.arquivos ?? [])])
      .slice(0, 30);
    return pedidoDoPasso({
      projeto: r.name,
      tipoTxt: KIND_TXT[r.kind],
      tipo: r.kind,
      plataformas: r.plataformas ?? plataformasDoTipo(r.kind),
      ...(r.summary ? { resumo: r.summary } : {}),
      def,
      e,
      passo,
      decisoes: [...this.respostasValidas(r.id, undefined, r.decisions), ...this.respostasValidas(r.id, b.id, b.decisions)].slice(-40).map((d) => `- ${d.q}: ${d.a}`),
      extra,
      planoExiste: existsSync(join(dir, planoDe(def))),
      ...(def.modeloPlano ? { modelo: ler(def.modeloPlano).replace(/\{\{projeto\}\}/g, r.name) } : {}),
      guias,
      ...(restricoesGlobais ? { restricoesGlobais } : {}),
      ...(produzidoAntes.length ? { produzidoAntes } : {}),
      ...(passo.respostasParecer?.length ? { respostasParecer: passo.respostasParecer } : {}),
      ...(pol ? { maxRodadas: pol.rodadasCorrecao } : {}),
      ...(pacoteRevisao ? { pacoteRevisao } : {}),
      ...(passo.tipo === "verificar"
        ? { artefatos: this.artefatos.lista(r.id).filter((a) => a.benchId === b.id).map((a) => `${a.id} — “${a.titulo}” (versão ${a.versao})`), arquivos: b.files, captura: !!capturaDoAmbiente() }
        : {}),
      ...(ag?.gravarEm ? { gravarEm: ag.gravarEm } : {}),
      // o papel do revisor de código não ensina o parecer em texto: ele responde pela ferramenta
      ...(ag?.papel === "revisor" ? { usarRelatarParecer: true } : {}),
    });
  }

  /** Fim de um passo de bancada com fases: decide o próximo respeitando a política de verificação (VERI-07a). */
  private depoisDoPassoDaFase(pid: string, bid: string, def: BancadaDef, b: BenchRow, run: RunInfo): DepoisDoPasso {
    const live = this.live(pid);
    const passo = b.fase!.passo!;
    const saida = limparSaida(live.saidas.get(bid) ?? "");
    live.saidas.delete(bid);
    const rProj = this.o.projects.getProject(pid);
    const nivel = b.verificacao ?? rProj?.verificacao;
    const pol = nivel ? politicaDe(nivel, { tecnicasAtivas: this.tecnicasAtivas() }) : undefined;
    const ehVisual = def.id === "front-end";
    // VERI-07b + VERI-05:
    // - Visual (front-end): Econômica pula verificador; Equilibrada roda por fase; Forte roda por tarefa; legado sem nível roda sempre.
    // - Código (não visual): o revisor só entra com a técnica `revisor-codigo` ligada e nível Equilibrada ou Forte.
    // Por fase com tarefas: as tarefas passam só pelos portões e a fase inteira é conferida depois da última.
    const freq = ehVisual ? (pol?.verificadorDesign ?? "por_tarefa") : (pol?.revisorCodigo ?? "nenhum");
    const pularVerificador = freq === "nenhum" || (freq === "por_fase" && !!passo.tarefa);
    const faseAtual = faseDe(def, passo.fase);
    const revisorDeCodigo = !ehVisual && freq !== "nenhum" ? (def.agentes.find((a) => a.papel === "revisor") ?? def.agentes.find((a) => a.papel === "verificador")) : undefined;
    const revisorDaFase = freq !== "por_fase" || !faseAtual ? undefined : ehVisual ? (faseAtual.verificar ? verificadorDe(def, faseAtual) : undefined) : revisorDeCodigo;
    const maxRodadas = pol ? pol.rodadasCorrecao : undefined;
    const d = depoisDoPasso(def, b.fase!, passo, run.status, saida, {
      ...(maxRodadas !== undefined ? { maxRodadas } : {}),
      ...(pularVerificador ? { pularVerificador: true } : {}),
      ...(revisorDeCodigo ? { revisorDeCodigo } : {}),
      ...(revisorDaFase ? { revisorDaFase } : {}),
    });
    if (passo.tipo === "verificar" && run.status === "done") {
      const textoParecer = passo.parecerEstruturado ? formatarParecerEstruturado(passo.parecerEstruturado) : saida;
      const parsed = passo.parecerEstruturado
        ? {
            veredito: b.fase!.parecerVeredito ?? "aprovado",
            avisos: b.fase!.parecerAvisos ?? [],
          }
        : lerParecer(saida);
      live.resultados.set(run.id, { ...live.resultados.get(run.id), parecer: parsed.veredito });
      const ag = def.agentes.find((x) => x.id === passo.agente);
      const modelo = ag ? this.modeloDoAgente(pid, bid, ag) : "";
      const nomeVer = faseDe(def, passo.fase)?.nomeDoVerificador ?? (def.id === "front-end" ? "Verificador de design" : "Revisor");
      const resumoStatus =
        parsed.veredito === "aprovado"
          ? "aprovou"
          : parsed.veredito === "inconclusivo"
            ? "não deu parecer no formato exigido (inconclusivo)"
            : d.acao === "rodar"
              ? `pediu correções (rodada ${passo.rodada + 1})`
              : "ainda vê problemas, mas as rodadas de correção acabaram";
      const avisosTxt = parsed.avisos.length ? `\n\n_Avisos: ${parsed.avisos.join("; ")}._` : "";
      this.saveMessage(pid, {
        id: randomUUID(),
        from: "ai",
        bench: bid,
        ts: this.now(),
        t: `${nomeVer}${modelo ? ` (\`${modelo}\`)` : ""}: ${resumoStatus}.${avisosTxt}\n\n${clip(textoParecer, 1800)}`,
      });
    }
    const tarefa = passo.tarefa ? b.fase!.tarefas?.find((t) => t.id === passo.tarefa) : undefined;
    if (tarefa) {
      if (passo.tipo === "autor") tarefa.evidencia = this.evidencias.get(`${pid}:${bid}`)?.resumir().linhaResumo ?? "sem prova executável";
      // EXEC-07 + EXEC-11: o Armes marca `- [x]` no plano (nunca o implementador), e só a tarefa aprovada
      if (rProj && estadoDaTarefa(tarefa) === "aprovada") this.marcarTarefaNoPlano(this.dirOf(rProj), def, tarefa);
    }
    limparBases(b.fase!);
    b.steps = passosDaBancada(def, b.fase!);
    return d;
  }

  /** Começa o passo seguinte quando a sessão da bancada ficar livre (o fim da execução chega antes de ela soltar). */
  private encadear(pid: string, bid: string, passo: Passo | undefined, extra = "") {
    const live = this.live(pid);
    let tries = 0;
    live.proximo.add(bid);
    const go = () => {
      if (!live.proximo.has(bid)) return; // cancelado por stop()/excluir()/archive()
      const h = live.benches.get(bid);
      // espera a execução anterior acabar de vez: sessão livre e o fim dela (snapshot, estado) já gravado
      if ((h?.session.isBusy || live.terminando.has(bid)) && tries++ < 400) return void setTimeout(go, 25);
      if (!live.proximo.has(bid)) return;
      live.proximo.delete(bid);
      const peloChefe = !passo && this.o.projects.benches(pid).find((x) => x.id === bid)?.peloChefe;
      this.startBench(pid, bid, extra, { ...(passo ? { passo } : { continuacao: true }), ...(peloChefe ? { peloChefe: true } : {}) }).catch((err) => {
        const b = this.o.projects.benches(pid).find((x) => x.id === bid);
        if (b && b.state === "running") {
          b.state = "idle";
          this.saveBench(pid, b);
        }
        this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, t: `Não consegui seguir para o próximo passo: ${err instanceof Error ? err.message : String(err)}`, ts: this.now() });
      });
    };
    setTimeout(go, 0);
  }

  /**
   * Resposta a um cartão da descoberta (pergunta, fase ou escolha de modelo): registra a decisão e começa o passo
   * seguinte. `answer` = opções escolhidas (várias com `multipla`); `texto` = resposta livre.
   */
  private decidirDescoberta(pid: string, m: ProjectMessage, escolhas: string[], texto: string, anexos: string[]) {
    this.live(pid).avisos = 0;
    const ask = m.ask!;
    const bid = ask.bench!;
    const b = this.bench(pid, bid);
    const def = this.defOf(b);
    if (!def || !temFases(def) || !b.fase) throw new ProjectError("essa bancada não tem descoberta em fases", 409);
    // aprovar a última fase não começa nada pago; o resto começa, e sem saldo o cartão continua aberto
    const opcaoDaFase = escolhas[0] ?? OPC_AJUSTE;
    const ultima = ask.kind === "phase" && !ask.modeloPara && opcaoDaFase !== OPC_AJUSTE && opcaoDaFase !== OPC_PULAR && !proximaFase(def, { ...b.fase, aprovadas: [...b.fase.aprovadas, ask.fase ?? ""] });
    if (!ultima) this.checkCap(this.row(pid));
    const answer = escolhas.join("; ");
    const cur = this.o.projects.getMessage(pid, m.id) ?? m;
    cur.ask = { ...cur.ask!, picked: answer || (texto ? "Outra resposta" : "Imagens anexadas"), pending: false, ...(texto ? { texto } : {}), ...(anexos.length ? { anexados: anexos } : {}) };
    this.saveMessage(pid, cur);
    const a = [answer, texto, anexos.length ? `imagens: ${anexos.join(", ")}` : ""].filter(Boolean).join(" — ");
    // INC-36 + CONT-03: aprovações de fase vão para aprovacoes; respostas a perguntar vão para decisions e project_decisions
    if (ask.kind === "phase" || ask.modeloPara) {
      b.aprovacoes = [...(b.aprovacoes ?? []), { q: clip(ask.q, 300), a: clip(a, 2000), kind: ask.kind, at: this.now() }];
    } else {
      const d = { q: clip(ask.q, 300), a: clip(a, 2000), at: this.now() };
      b.decisions.push(d);
      this.registrarResposta(pid, bid, d, { ...(ask.tema ? { tema: ask.tema } : {}), ...(b.fase.atual ? { fase: b.fase.atual } : {}) });
      this.sincronizarPlanoDaBancada(pid, bid);
    }
    delete b.pending;
    b.state = "idle";
    const anexosTxt = anexos.length ? `\nImagens anexadas (olhe com ver_imagem): ${anexos.join(", ")}` : "";
    let passo: Passo | null = null;
    let extra = "";
    if (ask.modeloPara) {
      b.fase.modelos = { ...(b.fase.modelos ?? {}), [ask.modeloPara]: escolhas[0] };
      passo = b.fase.passo ?? null;
    } else if (ask.kind === "phase") {
      const f = faseDe(def, ask.fase ?? "");
      const opcao = escolhas[0] ?? OPC_AJUSTE;
      // DESC-09: se o plano ou artefato mudou desde que o cartão foi aberto, reapresenta o cartão em vez de aprovar versão antiga
      if (opcao !== OPC_AJUSTE && ask.hashPlano) {
        const dir = this.dirOf(this.row(pid));
        const artAtual = this.artefatoDaFase(pid, bid, ask.fase ?? "");
        const hashAtual = this.hashDoPlanoEFase(dir, def, artAtual?.id);
        if (hashAtual !== ask.hashPlano) {
          cur.ask = { ...cur.ask!, picked: "Plano alterado (reapresentado)", pending: false };
          this.saveMessage(pid, cur);
          b.state = "waiting";
          this.saveBench(pid, b);
          this.saveMessage(pid, {
            id: randomUUID(),
            from: "ai",
            system: true,
            bench: bid,
            ts: this.now(),
            t: "O plano mudou desde que foi mostrado. Revise a versão atual abaixo antes de aprovar.",
          });
          this.cartaoDaFase(pid, bid, def, ask.fase ?? "", ask.resumo ?? "", ask.parecer, {
            ...(ask.veredito && ask.veredito !== "fail" ? { veredito: ask.veredito } : {}),
            avisos: [...(ask.avisos ?? []), "O plano mudou desde que foi mostrado"],
          });
          this.touch(pid);
          return { ok: true, reapresentado: true, motivo: "o plano mudou desde que foi mostrado" };
        }
        this.escreverStatusNoPlano(dir, def, ask.fase ?? "", "aprovada", hashAtual);
      }
      const r = decidirFase(def, b.fase, ask.fase ?? "", opcao, texto);
      limparBases(b.fase);
      // CONT-14: "Pedir ajuste" registra observação correcao_usuario automaticamente (sem LLM)
      if (opcao === OPC_AJUSTE) {
        this.observacoes.registrar({
          projectId: pid,
          tipo: "correcao_usuario",
          chave: normalizarChaveSinal(`ajuste-${bid}-${ask.fase ?? "fase"}-${texto.slice(0, 60)}`),
          titulo: `Ajuste pedido em ${b.name} (${f?.nome ?? ask.fase ?? "fase"})`,
          fatos: texto || "Usuário pediu ajuste na entrega da fase.",
          bancada: bid,
          dirProjeto: this.dirOf(this.row(pid)),
        });
      }
      b.steps = passosDaBancada(def, b.fase);
      if (r.fim) {
        b.state = "done";
        b.agents = b.agents.map((x) => ({ ...x, state: "done", task: "Concluído" }));
        this.saveBench(pid, b);
        this.sincronizarPlanoDaBancada(pid, bid);
        const handoff = this.fecharEntrega(pid, this.row(pid), b, def, this.gastoDaBancada(pid, bid), !b.files.length);
        this.saveBench(pid, b);
        this.saveMessage(pid, { id: randomUUID(), from: "ai", bench: bid, t: `${b.name}: todas as fases aprovadas. O plano está em \`${planoDe(def)}\`.`, ts: this.now() });
        // VERI-07b: após aprovar o Produto, abrir o cartão de nível de verificação (sem LLM) se ainda não escolhido
        const projAtual = this.row(pid);
        if (def.id === "produto" && !projAtual.verificacao) {
          this.abrirCartaoNivel(pid, bid);
        }
        this.touch(pid);
        this.live(pid).avisos = 0;
        this.iniciarProximaNaFila(pid);
        queueMicrotask(() => this.avisarChefe(pid, bid, `Todas as fases foram aprovadas; o plano está em ${planoDe(def)}.`, { ...(handoff ? { handoff } : {}) }));
        return { ok: true, recorded: { bench: bid, q: ask.q, a } };
      }
      passo = r.passo;
      extra =
        opcao === OPC_AJUSTE
          ? `Ajuste pedido pelo usuário na fase “${f?.nome ?? ask.fase}”: ${texto || "(sem detalhes: pergunte o que ajustar)"}${anexosTxt}${this.notaDoArtefato(pid, bid, ask.fase ?? "")}`
          : `${opcao === OPC_AJUSTE ? "" : `O usuário respondeu “${opcao}” à fase “${f?.nome ?? ask.fase}”.`}${texto ? ` Comentário: ${texto}` : ""}${anexosTxt}`;
    } else {
      // DESC-18: parada `plano_impossivel` reabre a fase de planejamento da bancada (D2 / resumo)
      if (b.fase.passo?.parada === "plano_impossivel") {
        // o ajuste pontual não cabia: vira trabalho normal da bancada, a partir do estado que ela tinha
        if (b.direto?.antes.fase) b.fase = b.direto.antes.fase;
        delete b.direto;
        const fasePlan =
          def.fases?.find((x) => x.registraTarefas || x.id === "d2-contrato-tarefas" || x.id === "resumo") ??
          [...(def.fases ?? [])].reverse().find((x) => x.tipo === "descoberta");
        if (fasePlan) {
          b.fase.aprovadas = b.fase.aprovadas.filter((x) => x !== fasePlan.id);
          b.fase.atual = fasePlan.id;
          delete b.fase.checagemFeita;
          passo = { tipo: "autor", fase: fasePlan.id, agente: fasePlan.agente, rodada: 0 };
          extra = `O plano foi reaberto durante a implementação (plano impossível). Resposta do usuário à pergunta “${ask.q}”: ${a || "(sem resposta)"}${anexosTxt} Ajuste o plano e redefina as tarefas afetadas.`;
        } else {
          passo = b.fase.passo ? { ...b.fase.passo } : passoInicial(def, b.fase);
          extra = `Resposta do usuário à pergunta “${ask.q}”: ${a || "(sem resposta)"}${anexosTxt} Siga o raciocínio de onde parou.`;
        }
      } else {
        passo = b.fase.passo ? { ...b.fase.passo } : passoInicial(def, b.fase);
        extra = `Resposta do usuário à pergunta “${ask.q}”: ${a || "(sem resposta)"}${anexosTxt} Siga o raciocínio de onde parou: registre a decisão no plano e continue o trabalho a partir dela.`;
      }
    }
    this.saveBench(pid, b);
    this.saveMessage(pid, { id: randomUUID(), from: "ai", t: `Anotado: ${clip(a, 300)}.`, ts: this.now(), bench: bid });
    // DESC-22: se havia outras perguntas na fila do projeto, abre a próxima automaticamente
    if (ask.kind === "question") {
      if (passo && !ask.modeloPara) this.live(pid).respondeu.add(bid);
      this.abrirProximaPerguntaDaFila(pid);
    }
    if (passo) this.encadear(pid, bid, passo, extra);
    this.activate(this.row(pid));
    this.touch(pid);
    return { ok: true, recorded: { bench: bid, q: ask.q, a } };
  }

  private diagramTitle(pid: string, ref: DiagramRef) {
    return this.o.projects.benches(pid).find((b) => b.id === ref.benchId)?.diagrams.find((d) => d.id === ref.id)?.title ?? "Diagrama";
  }

  /**
   * Guarda um diagrama numa bancada e avisa no SSE (`diagram`). Bancada: a do bloco (`bench`), a da origem (agente da
   * bancada), a em foco no chat, a que está rodando ou a primeira. Mesmo tipo e título de um diagrama da IA que já
   * existe na bancada = atualização (mesmo id), para pedir de novo não encher a bancada de cópias.
   */
  private addDiagram(pid: string, d: DiagramInput, bid: string | undefined, source: string, fromBench = false): { ref: DiagramRef } | { error: string } {
    const benches = this.o.projects.benches(pid);
    if (!benches.length) return { error: "o projeto não tem bancadas" };
    let target: BenchRow | undefined;
    if (d.bench && !fromBench) {
      target = benches.find((b) => b.id === d.bench);
      if (!target) return { error: `bancada desconhecida: ${d.bench}` };
    }
    const focus = this.lives.get(pid)?.focus;
    target ??=
      (bid && benches.find((b) => b.id === bid)) ||
      (focus && benches.find((b) => b.id === focus)) ||
      benches.find((b) => b.state === "running" || b.state === "waiting") ||
      benches[0];
    const prev = target.diagrams.find((x) => x.ai && x.kind === d.kind && x.title === d.title);
    const diagram: StoredDiagram = { id: prev?.id ?? `d-${randomUUID().slice(0, 8)}`, title: d.title, kind: d.kind, data: d.data, ai: true, source, at: this.now() };
    if (prev) target.diagrams = target.diagrams.map((x) => (x.id === prev.id ? diagram : x));
    else target.diagrams = [...target.diagrams, diagram].slice(-DIAGRAM_LIMITS.perBench);
    this.saveBench(pid, target);
    this.emit(pid, { type: "diagram", projectId: pid, benchId: target.id, diagram });
    this.activate(this.row(pid));
    return { ref: { id: diagram.id, benchId: target.id, projectId: pid } };
  }

  private onBenchAgent(pid: string, bid: string, a: AgentInfo) {
    if (a.status === "done" || a.status === "error" || a.status === "stopped") this.live(pid).streams.delete(`agent:${a.id}`);
    if (a.status === "done" && a.output) this.benchOutputDiagrams(pid, bid, a);
    // descoberta em fases: o texto final do agente (parecer do verificador, resumo do autor) decide o próximo passo
    if (a.status === "done") this.live(pid).saidas.set(bid, a.output ?? "");
    const b = this.bench(pid, bid);
    const def = this.defOf(b);
    const found = def?.agentes.findIndex((x) => a.name.endsWith(`· ${x.id}`)) ?? -1;
    const idx = Math.max(0, found);
    const role = found >= 0 ? def?.agentes[found]?.papel : undefined;
    const state: BenchAgent["state"] =
      a.status === "running" ? "working" : a.status === "waiting" ? "waiting" : a.status === "done" ? "done" : a.status === "error" ? "error" : "idle";
    const task =
      a.status === "running"
        ? a.turns
          ? `Trabalhando (turno ${a.turns})`
          : "Trabalhando na bancada"
        : a.status === "waiting"
          ? "Aguardando sua resposta"
          : a.status === "done"
            ? "Concluído"
            : a.status === "error"
              ? clip(a.error ?? "Erro", 120)
              : "Parado";
    const ag: BenchAgent = { id: a.id, color: COLORS[idx % COLORS.length], state, task, ...(role ? { role } : {}) };
    const i = b.agents.findIndex((x) => x.id === a.id);
    if (i >= 0 && JSON.stringify(b.agents[i]) === JSON.stringify(ag)) return;
    // o agente "inicial" (antes do núcleo dar o id da execução) é trocado pelo real
    b.agents = b.agents.filter((x) => x.id !== `${bid}-inicial`);
    const j = b.agents.findIndex((x) => x.id === a.id);
    if (j >= 0) b.agents[j] = ag;
    else b.agents.push(ag);
    this.saveBench(pid, b);
  }

  /**
   * A bancada terminou: grava a evidência e o handoff (com `plano/entregas/<id>.md`), confere rotas, zona de exclusão e
   * contratos e guarda os sinais. Vale para bancadas com e sem fases. Muda `b`; quem chama salva.
   */
  private fecharEntrega(pid: string, r: ProjectRow, b: BenchRow, def: BancadaDef, custoUsd: number, semAlteracoes: boolean): HandoffRegistro | undefined {
    const bid = b.id;
    // EXEC-06 + CONT-04: grava evidência e handoff validado por código + plano/entregas/<bid>.md
    const livro = this.evidencias.get(`${pid}:${bid}`);
    const resEv = livro?.resumir();
    if (resEv) b.ultimaEvidencia = resEv.linhaResumo;
    const passagem = b.fase?.passagem;
    delete b.fase?.passagem;
    let handoffSalvo: HandoffRegistro | undefined;
    if (passagem || !semAlteracoes) {
      const verificacoesPos = livro
        ? livro
            .listar()
            .filter((e) => e.tipo === "verificacao")
            .map((e) => ({ comando: e.comando ?? "", resultado: e.resultado, ultimaLinha: e.ultimaLinha }))
        : [];
      const bruto: HandoffRegistro = {
        id: `ho-${randomUUID().slice(0, 8)}`,
        projeto: pid,
        bancada: bid,
        resumo: semAlteracoes ? "Concluída sem alterações." : `Entrega da bancada ${b.name}.`,
        entregue: passagem?.entregue ?? b.files.slice(-10).map((f) => ({ item: f, evidencia: { tipo: "arquivo" as const, ref: f } })),
        pendente: passagem?.pendente ?? [],
        naoFuncionou: passagem?.naoFuncionou ?? [],
        aprendido: passagem?.aprendido ?? [],
        arquivos: [...b.files],
        verificacoes: verificacoesPos,
        suposicoes: this.decisoes.listar(pid, { status: "ativa", tipo: "suposicao", bancada: bid }).map((s) => s.texto),
        artefatos: this.artefatos.lista(pid).filter((a) => a.benchId === bid).map((a) => a.id),
        custoUsd,
        status: "ativo",
        semRelatorio: !passagem,
        at: this.now(),
      };
      const val = validarHandoff(bruto, { arquivosDiff: b.files, verificacoesPosEdicao: verificacoesPos });
      handoffSalvo = val.handoffValidado;
      // em fases, quem confere a entrega são os portões e a aprovação de cada fase: item sem prova anexada vira nota, não trava
      if (b.fase) handoffSalvo.pendente = handoffSalvo.pendente.map((p) => (p.semEvidencia ? { ...p, bloqueante: false } : p));
      this.handoffs.salvar(handoffSalvo);
      b.ultimoHandoffId = handoffSalvo.id;
      try {
        const entDir = join(this.dirOf(r), "plano", "entregas");
        mkdirSync(entDir, { recursive: true });
        writeFileSync(join(entDir, `${bid}.md`), renderizarHandoffMarkdown(handoffSalvo), "utf8");
      } catch {
        /* best-effort */
      }
    }
    // VERI-14a: checagem cruzada leve de rotas do front x OpenAPI (aviso não bloqueante)
    if (bid === "front-end" || bid === "interface" || bid === "api") {
      try {
        const rotas = verificarRotasFrontApi(this.dirOf(r));
        if (rotas.aplicavel && rotas.divergencias.length) {
          const lista = rotas.divergencias.slice(0, 5).map((d) => `\`${d.caminho}\` (${d.arquivo}:${d.linha})`).join(", ");
          this.saveMessage(pid, {
            id: randomUUID(),
            from: "ai",
            system: true,
            bench: bid,
            ts: this.now(),
            t: `Aviso de contrato (front × API): ${rotas.divergencias.length} rota(s) chamadas no front não constam no OpenAPI: ${lista}.`,
          });
        }
      } catch {
        /* best-effort */
      }
    }
    // CONT-06: atualiza artefatos produzidos e notifica consumidoras afetadas
    this.atualizarContratosDaBancada(pid, bid, def);
    // CONT-10: verifica se algum arquivo alterado (inclusive via bash) viola zona de exclusão ativa
    const regrasExcl = extrairZonaExclusao(this.decisoes.listar(pid));
    if (regrasExcl.length && b.files.length) {
      const violacoes = b.files
        .map((arq) => ({ arq, regra: verificarZonaExclusao(arq, regrasExcl) }))
        .filter((x) => !!x.regra);
      if (violacoes.length) {
        this.saveMessage(pid, {
          id: randomUUID(),
          from: "ai",
          system: true,
          bench: bid,
          ts: this.now(),
          t: `Pendência bloqueante (zona de exclusão): ${violacoes.map((v) => `\`${v.arq}\` (${v.regra!.motivo})`).join("; ")}.`,
        });
      }
    }
    // CONT-14 + CONT-19: grava observações derivadas e roda verificações do mapa de código no fim da bancada
    this.registrarSinaisPosExecucao(pid, bid, def, b, handoffSalvo);
    return handoffSalvo;
  }

  /** Gasto de uma bancada em fases até aqui (todas as execuções dela). */
  private gastoDaBancada(pid: string, bid: string): number {
    return this.o.store.getSession(`projeto:${pid}:bancada:${bid}`)?.runsUsd ?? 0;
  }

  /** Põe em prática o próximo movimento da bancada em fases (fim de um passo ou "Aceitar assim" no cartão da conferência). */
  private aplicarMovimento(pid: string, b: BenchRow, def: BancadaDef, d: DepoisDoPasso, semAlteracoes = false) {
    const bid = b.id;
    if (d.acao === "avancar") {
      // DESC-01a / DESC-02a: fase com cartao: false posta resumo na conversa e avança sem bloquear o usuário
      delete b.pending;
      this.saveMessage(pid, {
        id: randomUUID(),
        from: "ai",
        bench: bid,
        ts: this.now(),
        t: `${b.name} · ${faseDe(def, d.fase)?.nome ?? d.fase}: ${clip(d.resumo, 1600)}`,
      });
      if (d.fim) {
        const semAltTotal = semAlteracoes && b.files.length === 0;
        if (semAltTotal) {
          b.semAlteracoes = true;
          if (b.lastRun) b.lastRun = { ...b.lastRun, reason: "concluída sem alterações" };
        }
        b.state = "done";
        b.agents = b.agents.map((a) => ({ ...a, state: "done", task: semAltTotal ? "Concluído sem alterações" : "Concluído" }));
        this.saveBench(pid, b);
        if (semAltTotal) {
          this.saveMessage(pid, {
            id: randomUUID(),
            from: "ai",
            system: true,
            bench: bid,
            t: `${b.name}: concluída sem alterações (nenhum arquivo foi gravado na pasta do projeto).`,
            ts: this.now(),
          });
        }
        this.sincronizarPlanoDaBancada(pid, bid);
        const handoff = this.fecharEntrega(pid, this.row(pid), b, def, this.gastoDaBancada(pid, bid), semAltTotal);
        this.saveBench(pid, b);
        this.touch(pid);
        this.iniciarProximaNaFila(pid);
        queueMicrotask(() => this.avisarChefe(pid, bid, semAltTotal ? "Ela terminou sem gravar arquivos." : `Todas as fases concluídas; o plano está em ${planoDe(def)}.`, { ...(handoff ? { handoff } : {}) }));
        return;
      }
      b.state = "running";
      b.agents = b.agents.map((a) => ({ ...a, state: "done", task: "Passando para a próxima fase" }));
      this.saveBench(pid, b);
      if (d.proximo) this.encadear(pid, bid, d.proximo);
      this.touch(pid);
      return;
    }
    const espera = d.acao === "esperar" || d.acao === "cartao";
    if (!espera) delete b.pending;
    b.state = d.acao === "parar" ? "idle" : d.acao === "rodar" ? "running" : "waiting";
    const task = d.acao === "parar" ? "Parado" : d.acao === "rodar" ? "Passando para o próximo passo" : "Aguardando sua resposta";
    b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" || a.state === "done" ? { ...a, state: d.acao === "rodar" ? "done" : espera ? "waiting" : "idle", task } : a));
    this.saveBench(pid, b);
    if (d.acao === "cartao") {
      this.cartaoDaFase(pid, bid, def, d.fase, d.resumo, d.parecer, {
        ...(d.veredito ? { veredito: d.veredito } : {}),
        ...(d.avisos?.length ? { avisos: d.avisos } : {}),
        ...(d.temReprovadas ? { temReprovadas: true } : {}),
      });
    }
    if (d.acao === "rodar") this.encadear(pid, bid, d.passo);
    if (d.acao === "parar" || d.acao === "esperar" || d.acao === "cartao") this.iniciarProximaNaFila(pid);
    this.touch(pid);
  }

  /** Arquivos do projeto diferentes do snapshot (sem as pastas internas do Armes). */
  private async arquivosMudados(dir: string, snapId: string): Promise<string[]> {
    const d = await (this.snap.diff ?? diffSnapshot)(dir, snapId).catch(() => undefined);
    return d?.ok ? d.files.map((f) => f.path).filter((f) => !/^\.(armes|scratch)\//.test(f)) : [];
  }

  private async onBenchEnd(pid: string, bid: string, run: RunInfo) {
    const r = this.o.projects.getProject(pid);
    if (!r) return;
    const live = this.live(pid);
    const antes = live.antes.get(bid);
    live.antes.delete(bid);
    const writes = live.writes.get(bid) ?? 0;
    const snap = await this.snap.create(this.dirOf(r), `depois: bancada ${bid} (${run.status})`);
    // terminou "done" sem gravar nada (nenhuma gravação e a pasta igual ao snapshot de antes): não é "código entregue"
    const igual = run.status === "done" && antes && snap.ok ? await this.snap.sameTree(this.dirOf(r), antes, snap.id) : undefined;
    const semAlteracoes = run.status === "done" && writes === 0 && igual !== false;
    live.resultados.set(run.id, { semAlteracoes });
    // gravou só pelo `bash`: os arquivos não passaram pelas ferramentas de escrita e entram na lista da bancada pelo diff
    const peloBash = writes === 0 && igual === false && antes ? await this.arquivosMudados(this.dirOf(r), antes) : [];
    const b = this.bench(pid, bid);
    for (const f of peloBash) if (!b.files.includes(f)) b.files.push(f);
    if (snap.ok) b.snapshots = [...b.snapshots, { id: snap.id, label: snap.label, at: this.now() }].slice(-20);
    b.lastRun = {
      id: run.id,
      status: run.status,
      ...(semAlteracoes ? { reason: "concluída sem alterações" } : run.stopReason ? { reason: run.stopReason } : {}),
      ...(run.stopKind ? { stopKind: run.stopKind } : {}),
      ...(run.verificacao ? { verificacao: run.verificacao } : {}),
      ...(run.endedAt ? { endedAt: run.endedAt } : {}),
    };
    const def = this.defOf(b);
    const abrirCartaoConferencia = (ver: NonNullable<RunInfo["verificacao"]>) => {
      const mid = `conf-${randomUUID()}`;
      const c = montarCartaoConferencia({ id: mid, benchId: bid, benchName: b.name, verificacao: ver });
      const errCard = validarCartao(c.ask);
      if (errCard) throw new ProjectError(errCard, 500);
      this.saveMessage(pid, { id: mid, from: "ai", bench: bid, ts: this.now(), t: c.texto, ask: c.ask });
      this.setBenchPending(pid, bid, { q: c.ask.q, opts: c.ask.opts, kind: c.ask.kind, ref: mid });
    };
    const abrirCartaoParada = (kind: NonNullable<RunInfo["stopKind"]>, motivo?: string) => {
      const mid = `parada-${randomUUID()}`;
      const c = montarCartaoParada({
        id: mid,
        benchId: bid,
        benchName: b.name,
        stopKind: kind,
        stopReason: run.stopReason,
        ...(motivo ? { motivo } : {}),
        custo: emDolares(run.totalUsd),
        arquivos: b.files,
      });
      const errCard = validarCartao(c.ask);
      if (errCard) throw new ProjectError(errCard, 500);
      this.saveMessage(pid, { id: mid, from: "ai", bench: bid, ts: this.now(), t: c.texto, ask: c.ask });
      this.setBenchPending(pid, bid, { q: c.ask.q, opts: c.ask.opts, kind: c.ask.kind, ref: mid });
    };

    // INC-04: check esgotado falhando nunca aprova, não marca etapas e não avisa o chefe antes da decisão do usuário
    if (run.status === "done" && run.verificacao?.veredito === "fail") {
      delete b.semAlteracoes;
      b.state = "waiting";
      b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" || a.state === "done" ? { ...a, state: "waiting", task: "Conferência não passou" } : a));
      this.saveBench(pid, b);
      abrirCartaoConferencia(run.verificacao);
      this.touch(pid);
      return;
    }

    if (def && temFases(def) && b.fase?.passo) {
      // descoberta em fases: o passo acabou; o próximo é outro passo, o cartão da fase, a resposta do usuário ou parar
      delete b.semAlteracoes;
      // a pergunta já foi respondida antes deste fim terminar: o próximo passo está na fila (encadear); nada de voltar a esperar
      if (live.proximo.has(bid) && b.fase.passo.perguntou && run.status === "done") {
        b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" ? { ...a, state: "done", task: "Passando para o próximo passo" } : a));
        this.saveBench(pid, b);
        this.touch(pid);
        return;
      }
      const passo = b.fase.passo;
      if (run.status === "done") { delete passo.interrompido; delete passo.retomadas; }   // entregou: a nota de continuação não vale mais
      if (run.status !== "done" && !passo.perguntou) {
        delete passo.concluiu; // concluiu, mas parou antes de a conferência passar: não é entrega
        // parou antes de entregar: a próxima execução deste passo continua de onde esta parou (os arquivos ficaram)
        passo.interrompido = run.stopReason || "parou antes de entregar";
        const kind = run.stopKind ?? (run.status === "interrupted" ? "user" : "error");
        if (podeRetomarAutomaticamente(kind, passo.retomadas ?? 0, MAX_RETOMADAS)) {
          passo.retomadas = (passo.retomadas ?? 0) + 1;
          live.saidas.delete(bid);
          b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" ? { ...a, state: "done", task: "Continuando de onde parou" } : a));
          this.saveBench(pid, b);
          const msgRetomada =
            kind === "maxTurns"
              ? `O agente ${passo.agente} da bancada chegou ao limite de turnos antes de entregar. Continuando de onde parou: o que já foi feito fica.`
              : `O agente ${passo.agente} da bancada parou antes de entregar (${run.stopReason ?? kind}). Continuando de onde parou: o que já foi feito fica.`;
          this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, ts: this.now(), t: msgRetomada });
          this.encadear(pid, bid, { ...passo });
          this.touch(pid);
          return;
        }
        // INC-21: parada sem retomada automática (ex.: usd, repeat, erro, 2º limite) abre cartão de parada (salvo Parar do usuário)
        if (kind !== "user") {
          live.saidas.delete(bid);
          b.state = "waiting";
          b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" || a.state === "done" ? { ...a, state: "waiting", task: "Parado: aguardando decisão" } : a));
          this.saveBench(pid, b);
          abrirCartaoParada(kind);
          this.touch(pid);
          return;
        }
      }
      const falta = run.status === "done" ? await this.faltaNaEntrega(pid, bid) : null;
      if (falta) {
        live.resultados.set(run.id, { semAlteracoes, falta: true });
        // terminou dizendo que acabou, mas sem entregar: nunca vira tarefa ou fase aprovada
        passo.interrompido = `terminou sem entregar (${falta})`;
        live.saidas.delete(bid);
        b.state = "waiting";
        b.agents = b.agents.map((a) => ({ ...a, state: "waiting", task: "Parado: aguardando decisão" }));
        this.saveBench(pid, b);
        abrirCartaoParada("error", `O agente encerrou sem entregar esta etapa: ${falta}.`);
        this.touch(pid);
        return;
      }
      if (b.direto && !passo.perguntou) {
        live.saidas.delete(bid);
        this.saveBench(pid, b);
        await this.fecharDireto(pid, bid);
        return;
      }
      this.aplicarMovimento(pid, b, def, this.depoisDoPassoDaFase(pid, bid, def, b, run), semAlteracoes);
      return;
    }
    delete b.pending;
    if (semAlteracoes) b.semAlteracoes = true;
    else delete b.semAlteracoes;
    if (run.status === "done") {
      live.retomadas.delete(bid);
      delete b.base;
      b.state = "done";
      b.steps = b.steps.map((s) => ({ ...s, done: true }));
      const handoffSalvo = def ? this.fecharEntrega(pid, r, b, def, run.totalUsd, semAlteracoes) : undefined;
      // CHEF-17: grava estado paralelo do snapshot para restauração coerente
      if (snap.ok) this.salvarEstadoSnapshot(pid, snap.id);
      this.iniciarProximaNaFila(pid);
      const detalheAviso = semAlteracoes
        ? "Ela terminou sem gravar arquivos."
        : !run.verificacao || run.verificacao.veredito === "inconclusive"
          ? "Sem prova executável de verificação."
          : "";
      queueMicrotask(() => this.avisarChefe(pid, bid, detalheAviso, { ...(handoffSalvo ? { handoff: handoffSalvo } : {}) }));
    } else {
      const kind = run.stopKind ?? (run.status === "interrupted" ? "user" : "error");
      const ret = live.retomadas.get(bid) ?? 0;
      // CONT-16: recomeço em fronteira de contexto só ocorre quando há handoff válido
      const podeRetomar =
        kind === "contexto"
          ? podeRecomecarNaFronteira({
              stopKind: kind,
              temHandoffValido: !!this.handoffs.ultimo(pid, bid),
              recomecosJaFeitos: ret,
              maxRecomecos: MAX_RETOMADAS,
            })
          : podeRetomarAutomaticamente(kind, ret, MAX_RETOMADAS);
      if (podeRetomar) {
        live.retomadas.set(bid, ret + 1);
        b.state = "running";
        b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" ? { ...a, state: "done", task: "Continuando de onde parou" } : a));
        this.saveBench(pid, b);
        this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, ts: this.now(), t: `${b.name} parou antes de concluir (${run.stopReason ?? kind}). Continuando de onde parou: o que já foi gravado fica.` });
        this.encadear(pid, bid, undefined, PEDIDO_CONTINUAR);
        this.touch(pid);
        return;
      }
      live.retomadas.delete(bid);
      if (kind !== "user") {
        b.state = "waiting";
        b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" ? { ...a, state: "waiting", task: "Parado: aguardando decisão" } : a));
        this.saveBench(pid, b);
        abrirCartaoParada(kind);
        this.touch(pid);
        return;
      }
      b.state = "idle";
    }
    const fim = run.status === "done" ? (semAlteracoes ? "Concluído sem alterações" : "Concluído") : "Parado";
    b.agents = b.agents.map((a) => (a.state === "working" || a.state === "waiting" ? { ...a, state: run.status === "done" ? "done" : "idle", task: fim } : a.state === "done" && semAlteracoes ? { ...a, task: fim } : a));
    this.saveBench(pid, b);
    if (b.direto) return void (await this.fecharDireto(pid, bid));
    if (semAlteracoes)
      this.saveMessage(pid, {
        id: randomUUID(),
        from: "ai",
        system: true,
        bench: bid,
        t: `${b.name} terminou sem gravar nenhum arquivo (concluída sem alterações). Confira se o papel do agente tem ferramentas de escrita ligadas (Configurações > Ferramentas) e se o pedido pedia mudanças.`,
        ts: this.now(),
      });
    this.touch(pid);
  }

  /** Sessões marcadas para troca (chave nova) que ficaram livres são descartadas; a próxima chamada cria outra. */
  private dropStale(pid: string) {
    const live = this.lives.get(pid);
    if (!live) return;
    queueMicrotask(() => {
      if (live.chat?.stale && !live.chat.session.isBusy) {
        live.chat.off();
        live.chat = undefined;
      }
      for (const [bid, h] of live.benches)
        if (h.stale && !h.session.isBusy) {
          h.off();
          live.benches.delete(bid);
        }
    });
  }

  // ---------------------------------------------------------------- ações

  /** Mensagem no chat do projeto: o chefe do projeto responde ou abre o workflow na pasta do projeto. */
  send(pid: string, text: unknown, bench?: unknown, tier?: unknown, anexos?: unknown, modelo?: unknown, esforco?: unknown, nivel: Pick<EscolhasDaMensagem, "nivel" | "soNesta" | "ultracode"> = {}) {
    this.checkCap(this.active(pid));
    const ax = this.anexosDaMensagem(pid, anexos);
    if (typeof text !== "string" || !text.trim()) throw new ProjectError("informe o texto da mensagem (text)");
    if (tier !== undefined && tier !== null && tier !== "light" && tier !== "medium" && tier !== "heavy") throw new ProjectError("tier precisa ser light, medium ou heavy");
    if (text.length > MAX_MESSAGE) throw new ProjectError(`mensagem longa demais (máximo ${MAX_MESSAGE} caracteres)`, 413);
    // restauração em andamento reescreve a pasta inteira: o chat (que pode gravar) espera
    if (this.lives.get(pid)?.restoring) throw new ProjectError("restaurando um snapshot do projeto: tente de novo em instantes", 409);
    this.closeMenus(pid);
    if (this.row(pid).modo === "conversa") return this.conversas.enviar(pid, text, { modelo, esforco, ...nivel }, ax);
    if (bench !== undefined && bench !== null) {
      // bancada aberta na tela (getContext().benchId do chat do projeto): vai no contexto do chefe e recebe os diagramas do chat
      if (typeof bench !== "string") throw new ProjectError("bench precisa ser o id da bancada");
      this.bench(pid, bench);
      this.live(pid).focus = bench;
    }
    this.live(pid).avisos = 0;
    const r = this.chat(pid).send(text, (tier ?? undefined) as "light" | "medium" | "heavy" | undefined, ax);
    return { ok: true, ...(r.queued ? { queued: true, position: r.position } : {}) };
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
        // grande demais para o modelo: o caminho segue no texto e a bancada ainda pode abrir
        if (!(err instanceof ProjectFileError) || (err as ProjectFileError).status !== 413) throw new ProjectError(`não consegui ler ${c}: ${(err as Error).message}`);
      }
    }
    return { caminhos, images };
  }

  /**
   * Resposta a uma pergunta (`opts` + Confirmar). Com `messageId` (ou só `bench`, ou a última pergunta aberta):
   * aprovação do plano → Aprovar/Rejeitar no núcleo; permissão → Permitir/Negar; menu → envia o pedido escolhido.
   * Sem pergunta aberta, `bench` + `q` + `answer` só registra a decisão na bancada.
   */
  decide(pid: string, body: { messageId?: unknown; bench?: unknown; answer?: unknown; q?: unknown; texto?: unknown; anexos?: unknown; marcados?: unknown }, exigeModelo?: () => void) {
    const r = this.active(pid);
    // descoberta em fases: várias opções (lista), resposta livre (texto) e imagens anexadas (caminhos em referencias/)
    const escolhas = (Array.isArray(body.answer) ? body.answer : [body.answer]).filter((x) => typeof x === "string" && x.trim()).map((x) => (x as string).trim());
    const texto = typeof body.texto === "string" ? body.texto.trim() : "";
    if (body.texto !== undefined && typeof body.texto !== "string") throw new ProjectError("texto precisa ser texto");
    if (texto.length > LIMITE_TEXTO_LIVRE) throw new ProjectError(`resposta longa demais (máximo ${LIMITE_TEXTO_LIVRE} caracteres)`);
    if (body.anexos !== undefined && (!Array.isArray(body.anexos) || body.anexos.some((x) => typeof x !== "string"))) throw new ProjectError("anexos precisa ser uma lista de caminhos");
    const anexos = ((body.anexos as string[] | undefined) ?? []).map((x) => x.replace(/\\/g, "/").trim()).filter(Boolean);
    if (anexos.some((x) => !/^referencias\/[^/]+$/.test(x) || x.includes(".."))) throw new ProjectError("anexos precisam estar em referencias/ (envie as imagens antes)");
    if (r.modo === "conversa") return this.conversas.decidirConversa(pid, body.messageId, escolhas, texto, body.marcados, exigeModelo);
    if (body.messageId !== undefined && typeof body.messageId === "string") {
      const q = this.o.projects.getMessage(pid, body.messageId);
      if (q?.ask && !q.ask.picked && (q.ask.kind === "question" || q.ask.kind === "phase") && q.ask.bench && this.defOf(this.bench(pid, q.ask.bench))?.fases?.length) {
        if (!escolhas.length && !(texto && q.ask.livre) && !(anexos.length && q.ask.anexos)) throw new ProjectError(q.ask.livre ? "escolha uma opção ou escreva a resposta" : "escolha uma opção");
        if (escolhas.length > 1 && !q.ask.multipla) throw new ProjectError("essa pergunta aceita uma opção só");
        const fora = escolhas.filter((x) => !q.ask!.opts.includes(x));
        if (fora.length) throw new ProjectError(`resposta fora das opções: ${q.ask.opts.join(", ")}`);
        if (texto && !q.ask.livre) throw new ProjectError("essa pergunta não aceita resposta livre");
        if (anexos.length && !q.ask.anexos) throw new ProjectError("essa pergunta não aceita imagens");
        return this.decidirDescoberta(pid, q, escolhas, texto, anexos);
      }
    }
    const answer = typeof body.answer === "string" ? body.answer.trim() : "";
    if (!answer) throw new ProjectError("informe a resposta escolhida (answer)");
    if (answer.length > 500) throw new ProjectError("resposta longa demais (máximo 500 caracteres)");
    if (body.bench !== undefined && typeof body.bench !== "string") throw new ProjectError("bench precisa ser o id da bancada");
    if (body.messageId !== undefined && typeof body.messageId !== "string") throw new ProjectError("messageId precisa ser texto");
    const bid = body.bench as string | undefined;
    if (bid) this.bench(pid, bid);

    let m: ProjectMessage | undefined;
    if (body.messageId) {
      m = this.o.projects.getMessage(pid, body.messageId as string);
      if (!m?.ask) throw new ProjectError("pergunta não encontrada", 404);
      if (m.ask.picked) throw new ProjectError("essa pergunta já foi respondida", 409);
    } else {
      const open = this.o.projects.messages(pid).filter((x) => x.ask && !x.ask.picked && (!bid || x.ask.bench === bid));
      m = bid ? open.find((x) => x.ask!.pending) ?? (body.q === undefined ? open[open.length - 1] : undefined) : open[open.length - 1];
    }

    if (!m) {
      // decisão livre numa bancada (sem pergunta aberta)
      if (!bid || typeof body.q !== "string" || !body.q.trim()) throw new ProjectError("não há pergunta aberta: informe bench, q e answer para registrar uma decisão", 409);
      const b = this.bench(pid, bid);
      const d = { q: clip(body.q.trim(), 300), a: answer, at: this.now() };
      b.decisions.push(d);
      this.saveBench(pid, b);
      this.registrarResposta(pid, bid, d);
      this.activate(r);
      this.touch(pid);
      return { ok: true, recorded: { bench: bid, q: body.q.trim(), a: answer } };
    }

    const ask = m.ask!;
    if ((ask.kind === "question" || ask.kind === "phase") && ask.bench && this.defOf(this.bench(pid, ask.bench))?.fases?.length) {
      if (!ask.opts.includes(answer)) throw new ProjectError(`resposta fora das opções: ${ask.opts.join(", ")}`);
      return this.decidirDescoberta(pid, m, [answer], texto, anexos);
    }
    if (!ask.opts.includes(answer)) throw new ProjectError(`resposta fora das opções: ${ask.opts.join(", ")}`);
    if (ask.kind === "proposal") return this.config.decidirCartao(pid, ask.ref ?? "", answer, { explicita: !!body.messageId });
    const live = this.live(pid);
    // CHEF-21: tabela de despacho de cartões pós-execução (válida com ou sem fases)
    if (ask.kind === "parada" || ask.kind === "conferencia" || ask.kind === "portao" || ask.kind === "verificacao") {
      return this.decidirCartaoPosExecucao(pid, m, answer, texto);
    }
    // o que a resposta faz começar é pago: sem saldo, o cartão continua aberto
    if (ask.kind === "menu") this.checkCap(r);
    // aprovar, retomar ou refazer o plano chama modelo; rejeitar e só avisar que vai escrever o ajuste, não
    if (ask.kind === "approval" && (answer === OPC_APROVAR_PLANO || answer === OPC_RETOMAR || (answer === OPC_PEDIR_AJUSTE_PLANO && texto))) this.checarMes();
    if (ask.kind === "approval") {
      const s = ask.bench ? live.benches.get(ask.bench)?.session : live.chat?.session;
      if (answer === OPC_PEDIR_AJUSTE_PLANO) {
        if (texto) {
          if (!s?.decide({ kind: "revise", feedback: texto })) throw new ProjectError("essa aprovação não está mais aberta", 409);
        } else {
          if (!s?.pedirAjusteAprovacao()) throw new ProjectError("essa aprovação não está mais aberta", 409);
          const cur = this.o.projects.getMessage(pid, m.id) ?? m;
          cur.ask = { ...cur.ask!, picked: answer, pending: false };
          this.saveMessage(pid, cur);
          this.saveMessage(pid, {
            id: randomUUID(),
            from: "ai",
            system: true,
            ts: this.now(),
            ...(ask.bench ? { bench: ask.bench } : {}),
            t: "Escreva no chat o que você quer ajustar no plano; a próxima mensagem vai direto para refazer o plano.",
          });
          this.touch(pid);
          return { ok: true, recorded: { ...(ask.bench ? { bench: ask.bench } : {}), q: ask.q, a: answer }, aguardandoAjuste: true };
        }
      } else {
        if (!s?.decide(answer === OPC_APROVAR_PLANO || answer === OPC_RETOMAR ? { kind: "approve" } : { kind: "reject" })) throw new ProjectError("essa aprovação não está mais aberta", 409);
      }
    } else if (ask.kind === "permission") {
      const s = ask.bench ? live.benches.get(ask.bench)?.session : live.chat?.session;
      if (!ask.ref || !s?.answerPermission(ask.ref, answer === "Permitir")) throw new ProjectError("esse pedido de permissão não está mais aberto", 409);
    }
    // o evento do núcleo pode ter fechado a pergunta: relê antes de marcar
    const cur = this.o.projects.getMessage(pid, m.id) ?? m;
    cur.ask = { ...cur.ask!, picked: answer, pending: false };
    this.saveMessage(pid, cur);

    if (ask.kind === "menu") {
      const run = ask.runs?.[ask.opts.indexOf(answer)] ?? answer;
      return this.send(pid, run);
    }
    const where = ask.bench ?? bid;
    // INC-36: aprovações de plano e permissões vão para `aprovacoes`, não poluem `decisions`
    if (ask.kind === "approval" || ask.kind === "permission") {
      const reg = { q: ask.q, a: answer, kind: ask.kind, ...(where ? { bench: where } : {}), at: this.now() };
      if (where) {
        const b = this.bench(pid, where);
        b.aprovacoes = [...(b.aprovacoes ?? []), { q: reg.q, a: reg.a, kind: reg.kind, at: reg.at }];
        this.saveBench(pid, b);
      } else {
        r.aprovacoes = [...(r.aprovacoes ?? []), reg];
        this.o.projects.updateProject(r);
      }
    } else {
      const decision = { q: ask.q, a: answer, at: this.now() };
      if (where) {
        const b = this.bench(pid, where);
        b.decisions.push(decision);
        this.saveBench(pid, b);
      } else {
        r.decisions.push(decision);
        this.o.projects.updateProject(r);
      }
      this.registrarResposta(pid, where, decision, ask.tema ? { tema: ask.tema } : {});
    }
    const name = where ? this.bench(pid, where).name : r.name;
    this.saveMessage(pid, { id: randomUUID(), from: "ai", t: `Anotado: ${answer}. Guardei a decisão em ${name}.`, ts: this.now(), ...(where ? { bench: where } : {}) });
    this.activate(r);
    this.touch(pid);
    return { ok: true, recorded: { ...(where ? { bench: where } : {}), q: ask.q, a: answer } };
  }

  /**
   * Despacho unificado de cartões pós-execução (CHEF-21: `parada`, `conferencia`, `portao`, `verificacao`),
   * válido para bancadas com ou sem fases e sobrevive ao reinício do app.
   */
  private decidirCartaoPosExecucao(pid: string, m: ProjectMessage, answer: string, texto: string) {
    const ask = m.ask!;
    const bid = ask.bench;
    if ([OPC_CONTINUAR, OPC_PEDIR_CORRECAO, OPC_RESOLVER_BANCADA].includes(answer) || (ask.caminho === "contrato" && answer === ask.recomendada)) this.checkCap(this.row(pid));
    const cur = this.o.projects.getMessage(pid, m.id) ?? m;
    cur.ask = { ...cur.ask!, picked: answer, pending: false, ...(texto ? { texto } : {}) };
    this.saveMessage(pid, cur);
    const r = this.row(pid);
    const b = bid ? this.bench(pid, bid) : undefined;
    if (b) {
      delete b.pending;
      b.aprovacoes = [...(b.aprovacoes ?? []), { q: clip(ask.q, 300), a: clip(answer, 300), kind: ask.kind, at: this.now() }];
    } else {
      r.aprovacoes = [...(r.aprovacoes ?? []), { q: clip(ask.q, 300), a: clip(answer, 300), kind: ask.kind, at: this.now() }];
      this.o.projects.updateProject(r);
    }

    if (ask.kind === "parada" && b) {
      if (answer === OPC_CONTINUAR) {
        b.state = "idle";
        this.saveBench(pid, b);
        const def = this.defOf(b);
        if (def && temFases(def) && b.fase?.passo) {
          this.encadear(pid, b.id, { ...b.fase.passo, retomadas: 0 }, texto || "");
        } else {
          this.encadear(pid, b.id, undefined, texto || PEDIDO_CONTINUAR);
        }
      } else {
        b.state = "idle";
        b.agents = b.agents.map((a) => ({ ...a, state: "idle", task: "Parado" }));
        this.saveBench(pid, b);
        if (b.direto) void this.fecharDireto(pid, b.id);
      }
    } else if (ask.kind === "conferencia" && b) {
      if (answer === OPC_PEDIR_CORRECAO) {
        b.state = "idle";
        this.saveBench(pid, b);
        const detalhe = ask.detalhe ? `\n\nSaída do erro:\n${clip(ask.detalhe, 1500)}` : "";
        const pedido = `A conferência automática (\`${ask.comando ?? "verificação"}\`) falhou. Corrija a causa e confirme que passa.${texto ? `\nNota do usuário: ${texto}` : ""}${detalhe}`;
        const def = this.defOf(b);
        if (def && temFases(def) && b.fase?.passo) {
          this.encadear(pid, b.id, { ...b.fase.passo, rodada: 0 }, pedido);
        } else {
          this.encadear(pid, b.id, undefined, pedido);
        }
      } else {
        // OPC_ACEITAR_ASSIM: vale só para o que o cartão mostrou; as outras tarefas e fases continuam por fazer
        const def = this.defOf(b);
        if (b.direto) {
          this.saveBench(pid, b);
          void this.fecharDireto(pid, b.id);
        } else if (def && temFases(def) && b.fase?.passo) {
          const d = aceitarPasso(def, b.fase, b.fase.passo);
          limparBases(b.fase);
          b.steps = passosDaBancada(def, b.fase);
          this.aplicarMovimento(pid, b, def, d);
        } else {
          delete b.base;
          b.state = "done";
          b.steps = b.steps.map((s) => ({ ...s, done: true }));
          b.agents = b.agents.map((a) => ({ ...a, state: "done", task: "Aceito com pendência" }));
          this.saveBench(pid, b);
          queueMicrotask(() => this.avisarChefe(pid, b.id, "O usuário aceitou a entrega mesmo com a conferência automática falhando."));
        }
      }
    } else if (ask.kind === "verificacao") {
      const mapaNivel: Record<string, NivelVerificacao> = {
        econômica: "economica",
        economica: "economica",
        equilibrada: "equilibrada",
        forte: "forte",
      };
      const nv = mapaNivel[answer.toLowerCase()] ?? "equilibrada";
      this.setVerificacao(pid, nv);
      if (b && b.state === "waiting") {
        b.state = "idle";
        this.saveBench(pid, b);
      }
      this.saveMessage(pid, { id: randomUUID(), from: "ai", ts: this.now(), t: `Nível de verificação definido como **${politicaDe(nv).rotulo}**. Você pode trocar no painel do projeto a qualquer momento.` });
    } else if (ask.kind === "portao") {
      if (ask.ref === "confiar-pasta") {
        this.responderConfiancaPasta(pid, answer);
      } else if (ask.caminho === "contrato") {
        const produtor = ask.alvo ? this.o.projects.benches(pid).find((x) => x.id === ask.alvo) : undefined;
        if (answer === ask.recomendada && produtor?.state === "idle") this.encadear(pid, produtor.id, undefined);
      } else if (ask.entrega) {
        // CHEF-19: cartão único de Entrega
        const querEntregar = answer === OPC_GERAR_VERSAO || answer === OPC_PUBLICAR;
        const mudou =
          assinaturaDaArvore(this.dirOf(r)) !== ask.assinatura ||
          this.o.projects.benches(pid).some((x) => x.state !== "done" && x.state !== "nao_se_aplica");
        if (querEntregar && mudou) {
          // o que foi conferido não é mais o que está na pasta: confere de novo em vez de marcar como entregue
          const falar = (t: string) => this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, ts: this.now(), t });
          falar("O projeto mudou depois desta conferência. Vou conferir de novo antes de entregar.");
          this.avaliarEntrega(pid, { abrirCartao: true }).catch((e) => falar(`Não consegui conferir a entrega: ${e instanceof Error ? e.message : String(e)}`));
        } else if (querEntregar) {
          r.entregueEm = this.now();
          const cEnt = this.avaliarCicloAtual(r, this.o.projects.benches(pid));
          r.ciclo = { etapa: cEnt.etapa, faltas: cEnt.falta };
          r.updatedAt = this.now();
          this.o.projects.updateProject(r);
          this.decisoes.registrar({
            projeto: pid,
            tema: "criterio-pronto",
            texto: answer === OPC_PUBLICAR ? "Entrega finalizada para publicação." : "Versão de entrega gerada após conferência completa.",
            tipo: "decisao",
            origem: "usuario",
            at: this.now(),
          });
          this.saveMessage(pid, {
            id: randomUUID(),
            from: "ai",
            ts: this.now(),
            t:
              answer === OPC_PUBLICAR
                ? `${r.name} marcado como **entregue** e pronto para publicação. Use o painel Git ou a bancada Publicação para concluir o envio.`
                : `${r.name} marcado como **entregue**. Você pode criar o commit/tag da versão pelo painel Git do projeto.`,
          });
        } else if (answer === OPC_RESOLVER_ENTREGA) {
          this.saveMessage(pid, {
            id: randomUUID(),
            from: "ai",
            system: true,
            ts: this.now(),
            t: `Pendências da entrega mantidas abertas para resolução${texto ? `: ${texto}` : ""}.`,
          });
        } else if (answer === OPC_MANTER_COMO_ESTA) {
          this.saveMessage(pid, {
            id: randomUUID(),
            from: "ai",
            ts: this.now(),
            t: "Mantido como está. Nada foi apagado nem alterado.",
          });
        }
      } else if (ask.caminho === "direto") {
        if (b) this.saveBench(pid, b);
        if (answer === OPC_DESFAZER) void this.desfazerDireto(pid, m.id);
      } else if (b) {
        if (answer === OPC_RESOLVER_BANCADA) {
          b.state = "idle";
          this.saveBench(pid, b);
          const pedido = `Resolva as pendências apontadas antes de seguir: ${ask.detalhe ?? "confira o último handoff"}.${texto ? `\nNota do usuário: ${texto}` : ""}`;
          this.encadear(pid, b.id, undefined, pedido);
        } else {
          // OPC_SEGUIR_ASSIM
          b.state = "done";
          this.saveBench(pid, b);
          queueMicrotask(() => this.avisarChefe(pid, b.id, "O usuário escolheu seguir mesmo com pendências.", { forcar: true }));
        }
      }
    } else if (b) {
      b.state = "idle";
      this.saveBench(pid, b);
    }

    this.activate(this.row(pid));
    this.touch(pid);
    return { ok: true, recorded: { ...(bid ? { bench: bid } : {}), q: ask.q, a: answer } };
  }

  /**
   * Inicia uma bancada: snapshot da pasta (antes), sessão da bancada com o agente principal (prompt da definição +
   * índice das skills, `writePaths` = `gravarEm`, ferramentas do papel) e o pedido montado com o projeto, as
   * etapas e as decisões. O snapshot "depois" e o estado final chegam quando a execução termina.
   */
  async startBench(pid: string, bid: string, task?: unknown, opts: { passo?: Passo; peloChefe?: boolean; continuacao?: boolean } = {}) {
    const r = this.active(pid);
    const b0 = this.bench(pid, bid);
    if (task !== undefined && (typeof task !== "string" || task.length > MAX_MESSAGE)) throw new ProjectError(`task precisa ser texto de até ${MAX_MESSAGE} caracteres`);
    if (!b0.definida) throw new ProjectError(`a bancada ${b0.name} ainda não tem definição na biblioteca (bancadas/)`, 409);
    const def = this.defOf(b0);
    if (!def) throw new ProjectError(`a definição da bancada ${b0.name} não está mais na biblioteca`, 409);
    const fases = temFases(def);
    const encadeado = (!!opts.passo || !!opts.continuacao) && b0.state === "running" && !this.lives.get(pid)?.benches.get(bid)?.session.isBusy;
    if (fases && b0.state === "waiting" && !opts.passo) throw new ProjectError(`${b0.name} está esperando a sua resposta no cartão do chat`, 409);
    if ((b0.state === "running" || b0.state === "waiting") && !encadeado) throw new ProjectError("essa bancada já está rodando", 409);
    if (this.lives.get(pid)?.restoring) throw new ProjectError("restaurando um snapshot do projeto: tente de novo em instantes", 409);
    this.checkCap(r);
    const dir = this.dirOf(r);
    if (!existsSync(dir)) throw new ProjectError("pasta do projeto ausente: ela foi apagada ou movida", 409);
    this.migrarPlanosAntigos(pid, dir);
    const principal = def.agentes.find((a) => a.principal)!;
    // descoberta em fases: o passo da vez (pode não rodar agora: cartão da fase ou escolha do modelo do verificador)
    let passo: Passo | null = null;
    if (fases) {
      passo = this.prepararPasso(pid, bid, def, opts.passo);
      if (!passo) {
        this.touch(pid);
        return { ok: true, bench: benchView(this.bench(pid, bid)), waiting: true };
      }
    }
    const b = this.bench(pid, bid);
    // CONT-06 + CHEF-09: verifica se a fase alvo depende de contrato ainda não produzido (ex.: Front-end em `elementos` espera `openapi-spec`)
    const benchesAntes = this.o.projects.benches(pid);
    const prontasCheck = proximasProntas(benchesAntes, this.defsMap(benchesAntes), this.contratos.listar(pid));
    const espContrato = prontasCheck.esperandoContrato[bid];
    if (espContrato && !opts.passo?.tarefa) {
      const pedidoEspera = typeof task === "string" ? task.trim() : "";
      b.esperandoContrato = { ...espContrato, iniciar: true, ...(pedidoEspera ? { pedido: pedidoEspera } : {}) };
      // veio de outro passo (estado "trabalhando"): ninguém está rodando enquanto espera
      b.state = "idle";
      b.agents = b.agents.map((a) => ({ ...a, state: "idle", task: espContrato.rotulo }));
      if (opts.peloChefe) b.peloChefe = true;
      this.saveBench(pid, b);
      this.avisarEsperaDeContrato(pid, b, benchesAntes.find((x) => x.id === espContrato.produtor));
      this.iniciarProximaNaFila(pid);
      this.touch(pid);
      return { ok: true, bench: benchView(b), waiting: true, esperandoContrato: espContrato };
    }
    if (b.esperandoContrato) {
      delete b.esperandoContrato;
      this.saveBench(pid, b);
    }
    // Registra consumo dos contratos já disponíveis usados por esta bancada
    for (const cons of def.consome ?? []) {
      if (this.contratos.obter(pid, cons.id)) {
        this.contratos.registrarConsumo(pid, cons.id, bid);
      }
    }
    // CHEF-11: no máximo uma bancada escrevendo código por vez no projeto; a segunda entra na fila visível
    // (vale também para o passo seguinte de uma bancada em andamento: o plano foi aprovado enquanto outra construía)
    if (this.ehPassoDeCodigo(def, passo)) {
      const outra = benchesAntes.find((x) => x.id !== bid && this.ocupaOCodigo(x));
      if (outra) {
        const pedidoFila = typeof task === "string" ? task.trim() : "";
        b.state = "waiting";
        b.agents = b.agents.map((a) => ({ ...a, state: "waiting", task: `Na fila: espera ${outra.name}` }));
        b.naFila = {
          motivo: `Começa quando ${outra.name} terminar`,
          aposBancada: outra.id,
          ...(pedidoFila ? { pedido: pedidoFila } : {}),
        };
        if (opts.peloChefe) b.peloChefe = true;
        this.saveBench(pid, b);
        this.saveMessage(pid, {
          id: randomUUID(),
          from: "ai",
          system: true,
          bench: bid,
          ts: this.now(),
          t: `${b.name} entrou na fila de código: começa sozinha quando ${outra.name} terminar.`,
        });
        this.touch(pid);
        return { ok: true, queued: true, bench: benchView(b) };
      }
    }
    delete b.naFila;

    // marca antes de esperar o snapshot: dois pedidos seguidos não começam duas execuções
    const prev = { state: b.state, agents: b.agents, steps: b.steps };
    b.state = "running";
    b.agents = [{ id: `${bid}-inicial`, color: COLORS[0], state: "working", task: passo ? `Começando: ${faseDe(def, passo.fase)?.nome ?? passo.fase}${passo.tipo === "verificar" ? " (verificação)" : ""}` : "Começando" }];
    // execução nova: o progresso recomeça (na descoberta em fases o progresso é o das fases)
    b.steps = fases ? passosDaBancada(def, b.fase!) : def.etapas.map((t) => ({ t, done: false }));
    b.versao = def.versao;
    // quem iniciou: o chefe (segue sozinho no fim) ou o usuário (Iniciar); os passos encadeados mantêm o que estava
    if (!opts.passo) {
      if (opts.peloChefe) b.peloChefe = true;
      else delete b.peloChefe;
    }
    delete b.semAlteracoes;
    delete b.restaurado;
    this.saveBench(pid, b);
    this.activate(r);
    this.closeMenus(pid);
    this.touch(pid);
    // "iniciando": o Parar (e o arquivar) durante o snapshot cancela o início
    const live = this.live(pid);
    const ticket = { cancelled: false };
    live.starting.set(bid, ticket);
    const undo = (msg: string, status = 409): never => {
      const cur = this.o.projects.benches(pid).find((x) => x.id === bid);
      if (cur) {
        cur.state = prev.state;
        cur.agents = prev.agents;
        cur.steps = prev.steps;
        this.saveBench(pid, cur);
      }
      this.touch(pid);
      throw new ProjectError(msg, status);
    };

    let snap: Awaited<ReturnType<typeof createSnapshot>>;
    try {
      ensureGitignore(dir);
      snap = await this.snap.create(dir, `antes: bancada ${bid}`);
    } catch {
      live.starting.delete(bid);
      return undo("pasta do projeto ausente: ela foi apagada ou movida");
    } finally {
      if (live.starting.get(bid) === ticket) live.starting.delete(bid);
    }
    // o mundo pode ter mudado durante o snapshot: Parar, arquivar ou restaurar
    const now = this.o.projects.getProject(pid);
    if (ticket.cancelled || !now || now.archived) return undo(now?.archived ? "projeto arquivado durante o início: a bancada não começou" : "parado antes de começar: a bancada não começou");
    if (live.restoring) return undo("restaurando um snapshot do projeto: tente de novo em instantes");
    if (!existsSync(dir)) return undo("pasta do projeto ausente: ela foi apagada ou movida");
    const extra = typeof task === "string" ? task.trim() : "";
    let pacoteTexto: string | undefined;
    if (passo?.tipo === "verificar") {
      const refSnap = this.baseDoDiff(pid, bid) ?? b.snapshots[b.snapshots.length - 1]?.id;
      if (refSnap) {
        const pkt = await pacoteDeRevisao(dir, refSnap, undefined, { diffFn: this.snap.diff ?? diffSnapshot }).catch(() => ({ ok: false as const, motivo: "sem-git" as const }));
        if (pkt.ok && pkt.arquivos.length > 0) {
          const cab = `Arquivos alterados (${pkt.arquivos.length}): ${pkt.arquivos.map((f) => `${f.status} ${f.path}`).slice(0, 40).join(", ")}`;
          const corte = pkt.cortado
            ? `\nDiff truncado no limite de 40 mil caracteres; omitidos: ${pkt.arquivosOmitidos.join(", ")}.${pkt.caminhoExcedente ? ` Completo em \`${pkt.caminhoExcedente}\`.` : ""}`
            : "";
          pacoteTexto = `${cab}${corte}\n\n${pkt.diffSeguro}`;
          const conteudoPorArquivo: Record<string, string> = {};
          for (const arq of pkt.arquivos) {
            try {
              const abs = join(dir, arq.path);
              if (existsSync(abs)) conteudoPorArquivo[arq.path] = readFileSync(abs, "utf8");
            } catch {
              /* ok */
            }
          }
          this.pacotesAtivos.set(`${pid}:${bid}`, {
            arquivosNoPacote: pkt.arquivos.map((x) => x.path),
            conteudoPorArquivo,
            diff: pkt.diffSeguro,
          });
        }
      }
    }
    const text = passo ? this.pedidoDaFase(r, def, this.bench(pid, bid), passo, extra, pacoteTexto) : benchTask({ ...r, decisions: this.respostasValidas(pid, undefined, r.decisions) }, def, { ...b, decisions: this.respostasValidas(pid, bid, b.decisions) }, extra);
    let ok = false;
    try {
      ok = this.benchSession(pid, bid, def, passo?.agente, pacoteTexto ? { maxTurns: 8 } : undefined).startTask(text);
    } catch (e) {
      ok = false;
      this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: bid, t: `Não consegui iniciar ${b.name}: ${e instanceof Error ? e.message : String(e)}`, ts: this.now() });
    }
    const cur = this.bench(pid, bid);
    if (snap.ok) cur.snapshots = [...cur.snapshots, { id: snap.id, label: snap.label, at: this.now() }].slice(-20);
    if (snap.ok) {
      if (!passo) cur.base ??= snap.id;
      else if (passo.tipo === "autor" && cur.fase) cur.fase.bases = { [passo.fase]: snap.id, ...(passo.tarefa ? { [passo.tarefa]: snap.id } : {}), ...cur.fase.bases };
      live.antes.set(bid, snap.id);
      const fp = passo && faseDe(def, passo.fase);
      const planoEhDele = !!def.agentes.find((a) => a.id === passo?.agente)?.gravarEm?.some((g) => g.startsWith("plano/"));
      if (passo?.tipo === "autor" && fp?.tipo === "implementacao" && !fp.registraTarefas && !planoEhDele && existsSync(join(dir, planoDe(def)))) live.planos.set(bid, lerPlanoSeguro(dir, planoDe(def)));
      else live.planos.delete(bid);
      this.salvarEstadoSnapshot(pid, snap.id);
    }
    else live.antes.delete(bid);
    if (!ok) {
      cur.state = prev.state;
      cur.agents = [];
      cur.steps = prev.steps;
      this.saveBench(pid, cur);
      this.touch(pid);
      throw new ProjectError("não consegui iniciar a bancada (a sessão dela está ocupada)", 409);
    }
    this.saveBench(pid, cur);
    return { ok: true, bench: benchView(cur), agent: passo?.agente ?? principal.id, ...(snap.ok ? { snapshot: snap.id } : { snapshotError: "snapshot indisponível (git ausente?)" }) };
  }

  /**
   * Restaura a pasta do projeto para um snapshot da bancada (`src/workbench/git-snapshot.ts`). O snapshot é da pasta
   * inteira, então nada do projeto pode estar rodando (chat ou qualquer bancada): 409. Antes de restaurar tira um
   * snapshot "antes de restaurar" (dá para desfazer a restauração com ele).
   */
  async restoreBench(pid: string, bid: string, snapshotId: unknown) {
    const r = this.active(pid);
    const b = this.bench(pid, bid);
    if (typeof snapshotId !== "string" || !snapshotId.trim()) throw new ProjectError("informe o snapshot (snapshotId)");
    const snap = b.snapshots.find((s) => s.id === snapshotId.trim());
    if (!snap) throw new ProjectError("snapshot não encontrado nesta bancada", 404);
    const rodando = (x: BenchRow) => x.state === "running" || (x.state === "waiting" && !this.esperaCartao(pid, x));
    if (rodando(b)) throw new ProjectError("essa bancada está rodando: pare antes de restaurar", 409);
    const live = this.lives.get(pid);
    const busy = this.o.projects.benches(pid).some(rodando) || live?.chat?.session.isBusy || this.conversas.ocupada(pid);
    if (busy) throw new ProjectError("há trabalho rodando no projeto: pare antes de restaurar (o snapshot vale para a pasta inteira)", 409);
    if (live?.restoring) throw new ProjectError("já existe uma restauração em andamento", 409);
    const l = this.live(pid);
    l.restoring = true;
    try {
      const dir = this.dirOf(r);
      // servidor do projeto ainda de pé seguraria arquivos que a restauração reescreve
      await this.conversas.fechar(pid);
      const backup = await this.snap.create(dir, `antes de restaurar: ${snap.label}`);
      const res = await this.snap.restore(dir, snap.id);
      if (!res.ok) throw new ProjectError("não consegui restaurar o snapshot", 500);
      ensureGitignore(dir);
      // CHEF-17: restaura o estado coerente das bancadas e handoffs gravado em .armes/estado/<snapId>.json (mantendo decisões do usuário)
      const afetadas: string[] = [];
      const estadoSnap = this.lerEstadoSnapshot(pid, snap.id);
      for (const x of this.o.projects.benches(pid)) {
        const files = x.files.filter((f) => existsSync(join(dir, f)));
        const salvo = estadoSnap?.benches?.[x.id];
        let mudou = x.id === bid || files.length !== x.files.length;
        x.files = files;
        if (salvo) {
          x.fase = salvo.fase;
          x.steps = salvo.steps;
          this.fecharCartoesDa(pid, x);
          if (salvo.state !== "running" && salvo.state !== "waiting") x.state = salvo.state;
          mudou = true;
          afetadas.push(x.name);
        }
        if (mudou && x.id !== bid) this.saveBench(pid, x);
      }
      if (estadoSnap?.at) {
        this.handoffs.marcarRevertidosApos(pid, estadoSnap.at);
      }
      const cur = this.bench(pid, bid);
      this.fecharCartoesDa(pid, cur);
      const salvoCur = estadoSnap?.benches?.[bid];
      if (backup.ok) cur.snapshots = [...cur.snapshots, { id: backup.id, label: backup.label, at: this.now() }].slice(-20);
      cur.files = cur.files.filter((f) => existsSync(join(dir, f)));
      if (cur.state === "done" || cur.state === "idle") cur.state = salvoCur?.state === "done" ? "done" : "idle";
      if (salvoCur) {
        cur.fase = salvoCur.fase;
        cur.steps = salvoCur.steps;
      } else {
        cur.steps = cur.steps.map((s) => ({ ...s, done: false }));
      }
      cur.agents = [];
      delete cur.semAlteracoes;
      cur.restaurado = { id: snap.id, label: snap.label, at: this.now() };
      this.saveBench(pid, cur);
      const notaAfetadas = afetadas.length > 1 ? ` Bancadas sincronizadas: ${listPt(afetadas)}.` : "";
      this.saveMessage(pid, {
        id: randomUUID(),
        from: "ai",
        system: true,
        bench: bid,
        t: `Restaurei a pasta do projeto para “${snap.label}” (${res.restored} arquivos; ${res.removed} removidos).${notaAfetadas}${backup.ok ? " O estado anterior ficou guardado em “" + backup.label + "”." : ""}`,
        ts: this.now(),
      });
      this.touch(pid, true);
      return { ok: true, restored: res.restored, removed: res.removed, ...(backup.ok ? { backup: backup.id } : {}), bench: benchView(cur) };
    } finally {
      l.restoring = false;
    }
  }

  /** A pasta voltou no tempo: os cartões abertos da bancada falavam de um trabalho que não está mais lá. Muda `b`; quem chama salva. */
  private fecharCartoesDa(pid: string, b: BenchRow) {
    for (const m of this.o.projects.messages(pid)) {
      if (m.ask?.bench !== b.id || m.ask.picked) continue;
      m.ask = { ...m.ask, picked: "—", pending: false };
      this.saveMessage(pid, m);
    }
    delete b.pending;
    if (b.state === "waiting") b.state = "idle";
  }

  /** Cartão que não depende de nada rodando: responder a ele depois do Parar continua funcionando. */
  private sobreviveAoParar(pid: string, a: Ask): boolean {
    if (!ehCartaoPosExecucao(a.kind)) return false;
    // "question" de bancada sem fases é feita no meio da execução, que o Parar encerra
    if (a.kind !== "question") return true;
    const b = a.bench ? this.o.projects.benches(pid).find((x) => x.id === a.bench) : undefined;
    return !!b && !!this.defOf(b)?.fases?.length;
  }

  /** A bancada está parada só esperando a resposta de um cartão (nada dela está rodando). */
  private esperaCartao(pid: string, b: BenchRow): boolean {
    if (b.state !== "waiting" || this.lives.get(pid)?.benches.get(b.id)?.session.isBusy) return false;
    return this.o.projects.messages(pid).some((m) => m.ask?.bench === b.id && !m.ask.picked && this.sobreviveAoParar(pid, m.ask));
  }

  /** Parar tudo do projeto: chat e bancadas (o núcleo aborta chamadas, mata o bash, fecha cartões pendentes e libera bancadas esperando). */
  stop(pid: string) {
    this.row(pid);
    const live = this.lives.get(pid);
    let discarded = 0;
    for (const t of live?.starting.values() ?? []) t.cancelled = true; // bancada ainda no snapshot de antes: não começa
    live?.proximo.clear(); // cancela encadeamentos de próxima fase pendentes
    discarded += this.conversas.parar(pid);
    for (const h of [live?.chat, ...(live ? live.benches.values() : [])]) if (h) discarded += h.session.stop().discarded;
    let changed = false;
    for (const b of this.o.projects.benches(pid)) {
      const sessBusy = live?.benches.get(b.id)?.session.isBusy;
      // cartão de uma entrega pronta (aprovar a fase, pergunta, conferência…) não é trabalho em andamento: continua aberto
      if (!b.naFila && this.esperaCartao(pid, b)) continue;
      if ((b.state === "waiting" || b.naFila) && !sessBusy) {
        b.state = "idle";
        delete b.pending;
        delete b.naFila;
        if (b.direto) this.voltarDoDireto(b);
        b.agents = b.agents.map((a) => (a.state === "waiting" || a.state === "working" ? { ...a, state: "idle", task: "Parado" } : a));
        this.saveBench(pid, b);
        changed = true;
      }
    }
    for (const m of this.o.projects.messages(pid, 300)) {
      if (m.ask && !m.ask.picked && m.ask.pending && m.ask.kind !== "menu" && !this.sobreviveAoParar(pid, m.ask)) {
        m.ask = { ...m.ask, picked: "—", pending: false };
        this.saveMessage(pid, m);
        changed = true;
      }
    }
    if (changed) this.touch(pid);
    return { ok: true, discarded };
  }

  /** Custo total e por projeto (gasto real das sessões) mais o da sessão principal (fora dos projetos). */
  usage() {
    const projects = this.o.projects.listProjects().map((r) => ({ id: r.id, name: r.name, archived: r.archived, ...this.cost(r) }));
    const nucleo = r6(
      this.o.store
        .listSessions()
        .filter((s) => !s.id.startsWith(PROJECT_SESSION_PREFIX))
        .reduce((s, x) => s + x.runsUsd + x.chatUsd, 0),
    );
    const g = this.o.store.getSession(GLOBAL_SESSION_ID);
    const global = r6(g ? g.runsUsd + g.chatUsd : 0);
    return { total: r6(projects.reduce((s, p) => s + p.total, 0) + nucleo + global), nucleo, global, projects };
  }

  // ---------------------------------------------------------------- chefe do projeto: resumo de estado

  /**
   * Resumo de estado do projeto, mantido pelo núcleo e montado na hora a partir do que já está guardado (bancadas,
   * etapas, decisões, perguntas abertas, custo real, última execução de cada bancada). Não chama modelo. Vai no
   * contexto do chefe e é o que o chat global consulta (GET /api/projects/:id/resumo).
   */
  resumo(pid: string): ResumoEstado {
    const r = this.row(pid);
    const benches = this.o.projects.benches(pid);
    const status = this.status(r, benches);
    const msgs = this.o.projects.messages(pid, 300);
    const pendencias: ResumoEstado["pendencias"] = msgs
      .filter((m) => m.ask && !m.ask.picked)
      .map((m) => ({ q: m.ask!.q, opts: m.ask!.opts, tipo: m.ask!.kind, ...(m.ask!.bench ? { bancada: m.ask!.bench } : {}) }));
    for (const b of benches) if (b.pending && !pendencias.some((p) => p.bancada === b.id && p.q === b.pending!.q)) pendencias.push({ q: b.pending.q, opts: b.pending.opts, tipo: b.pending.kind, bancada: b.id });
    const decisoes = [...this.respostasValidas(pid, undefined, r.decisions).map((d) => ({ ...d })), ...benches.flatMap((b) => this.respostasValidas(pid, b.id, b.decisions).map((d) => ({ ...d, bancada: b.id })))].sort((a, b) => a.at - b.at).slice(-8);
    const ultimasExecucoes = benches
      .filter((b) => b.lastRun)
      .map((b) => ({ bancada: b.name, status: b.lastRun!.status, ...(b.lastRun!.reason ? { motivo: b.lastRun!.reason } : {}), ...(b.lastRun!.endedAt ? { fim: b.lastRun!.endedAt } : {}) }))
      .sort((a, b) => (b.fim ?? 0) - (a.fim ?? 0))
      .slice(0, 5);
    const plataformas = r.plataformas ?? plataformasDoTipo(r.kind);
    const autoInfo = this.autonomiaInfo.get(pid);
    const supNaoRev = this.decisoes.listar(pid, { status: "ativa", tipo: "suposicao", apenasNaoRevisadas: true }).length;
    const base: Omit<ResumoEstado, "texto"> = {
      projeto: {
        id: r.id,
        nome: r.name,
        tipo: r.kind,
        plataformas,
        designSystemCompartilhado: r.designSystemCompartilhado ?? temDesignSystemCompartilhado(plataformas),
        verificacao: r.verificacao ?? "equilibrada",
        status,
        arquivado: r.archived,
        resumo: r.summary,
      },
      chefe: { nome: nomeDoChefe(r.name), ...(r.chefe?.instrucoes ? { instrucoes: r.chefe.instrucoes } : {}) },
      etapas: this.steps(r, benches, status),
      bancadas: benches.map((b) => {
        const ho = this.handoffs.ultimo(pid, b.id);
        return {
          id: b.id,
          nome: b.name,
          estado: b.state,
          rotuloEstado: rotuloEstadoBancada(b),
          progresso: progress(b),
          definida: b.definida,
          agentesTrabalhando: b.agents.filter((a) => a.state === "working").length,
          ...(b.pending ? { pendente: b.pending.q } : {}),
          ...(ho ? { ultimaEntrega: clip(ho.resumo, 200), pendenciasBloqueantes: ho.pendente.filter((p) => p.bloqueante).length } : {}),
          ...(b.lastRun ? { ultimaExecucao: { status: b.lastRun.status, ...(b.lastRun.reason ? { motivo: b.lastRun.reason } : {}), ...(b.lastRun.endedAt ? { fim: b.lastRun.endedAt } : {}) } } : {}),
        };
      }),
      decisoes,
      suposicoesNaoRevisadas: supNaoRev,
      pendencias,
      custo: this.cost(r, benches),
      ultimasExecucoes,
      autonomia: {
        pausado: this.autonomiaPausada.has(pid),
        ...(autoInfo?.sigoPara ? { sigoPara: autoInfo.sigoPara } : {}),
        ...(autoInfo?.motivo ? { motivo: autoInfo.motivo } : {}),
      },
      ocupado: !!(this.conversas.ocupada(pid) || this.lives.get(pid)?.chat?.session.isBusy),
      atualizadoEm: this.now(),
    };
    let texto = textoDoResumo(base);
    // chat simples: não há bancadas; a linha delas vira o estado do chat (parado ou trabalhando, tarefas)
    if (r.modo === "conversa") {
      const c = this.conversas.resumoDaConversa(pid);
      const linha = `Chat: ${c.ocupada ? "o chefe está trabalhando agora" : "parado, esperando um pedido"}${c.tarefas ? `; ${c.feitas} de ${c.tarefas} tarefas feitas` : ""}${c.especialistas ? `; ${c.especialistas} especialista(s) trabalhando` : ""}.`;
      texto = texto
        .split("\n")
        .map((l, i) => (i === 0 && !c.ocupada && !r.archived ? l.replace(/: em andamento\./, ".") : l.startsWith("Bancadas:") ? linha : l))
        .join("\n");
    }
    return { ...base, texto };
  }

  private tecnicasAtivas(): Set<string> {
    const a = this.o.ajustes;
    return new Set(a ? a.registry.list().filter((t) => a.ativa(t)).map((t) => t.id) : []);
  }

  /** Abre o cartão de escolha de nível de verificação (VERI-07b: contagem real do plano, sem LLM). */
  abrirCartaoNivel(pid: string, benchId?: string) {
    const r = this.row(pid);
    const mid = `verif-${randomUUID()}`;
    const recomendacao = recomendarNivel({ kind: r.kind, plataformas: r.plataformas, resumo: r.summary });
    const benches = this.o.projects.benches(pid).filter((b) => b.state !== "nao_se_aplica");
    const planoResumo = benches.map((b) => {
      const def = this.defOf(b);
      return {
        visual: (b.def ?? b.id) === "front-end",
        fases: (def?.fases ?? []).map((f) => ({
          tipo: f.tipo,
          verificar: !!f.verificar,
          tarefasCount: (b.fase?.tarefas ?? []).filter((t) => t.fase === f.id).length || 1,
        })),
      };
    });
    const tecnicasAtivas = this.tecnicasAtivas();
    const passadasPagas: Partial<Record<NivelVerificacao, number>> = {
      economica: contarPassadasPagas(planoResumo, "economica", { tecnicasAtivas }),
      equilibrada: contarPassadasPagas(planoResumo, "equilibrada", { tecnicasAtivas }),
      forte: contarPassadasPagas(planoResumo, "forte", { tecnicasAtivas }),
    };
    const c = montarCartaoNivel({ id: mid, ...(benchId ? { benchId } : {}), recomendacao, passadasPagas, tecnicasAtivas });
    this.saveMessage(pid, { id: mid, from: "ai", ...(benchId ? { bench: benchId } : {}), ts: this.now(), t: c.texto, ask: c.ask });
    this.touch(pid);
    return mid;
  }

  // ---------------------------------------------------------------- Onda 2: ciclo, contratos, integração, revisão final, entrega e pendências globais

  private partesDoProjeto(aplicaveis: readonly BenchRow[]) {
    const tem = (...ids: string[]) => aplicaveis.some((b) => ids.includes(b.id) || ids.includes(b.def ?? ""));
    return { temApi: tem("api"), temBanco: tem("banco-de-dados"), temFront: tem("front-end", "interface") };
  }

  private defsMap(benches: readonly BenchRow[]): Map<string, BancadaDef> {
    const m = new Map<string, BancadaDef>();
    for (const b of benches) {
      const d = this.defOf(b);
      if (d) m.set(b.id, d);
    }
    return m;
  }

  private avaliarCicloAtual(r: ProjectRow, benches = this.o.projects.benches(r.id)) {
    return avaliarCiclo({
      benches,
      integracaoOk: !!r.integracaoOk,
      revisaoFinalOk: !!r.revisaoFinalOk,
      entregueEm: r.entregueEm,
    });
  }

  /** CHEF-04 + CHEF-09: etapa atual do ciclo, o que falta e bancadas prontas vs esperando contrato. */
  ciclo(pid: string) {
    const r = this.row(pid);
    const benches = this.o.projects.benches(pid);
    const estado = this.avaliarCicloAtual(r, benches);
    const prontas = proximasProntas(benches, this.defsMap(benches), this.contratos.listar(pid));
    r.ciclo = { etapa: estado.etapa, faltas: estado.falta };
    this.o.projects.updateProject(r);
    return {
      ...estado,
      faltas: estado.falta,
      prontas: prontas.prontas,
      esperandoContrato: prontas.esperandoContrato,
      integracaoOk: !!r.integracaoOk,
      revisaoFinalOk: !!r.revisaoFinalOk,
      ...(r.entregueEm ? { entregueEm: r.entregueEm } : {}),
    };
  }

  /** CONT-06 + VERI-14b: contratos versionados + checagens cruzadas determinísticas entre bancadas (US$ 0). */
  contratosDoProjeto(pid: string) {
    const r = this.row(pid);
    const benches = this.o.projects.benches(pid);
    const dir = this.dirOf(r);
    const aplicaveis = benches.filter((b) => b.state !== "nao_se_aplica");
    const temApi = aplicaveis.some((b) => b.id === "api" || b.def === "api");
    const temBanco = aplicaveis.some((b) => b.id === "banco-de-dados" || b.def === "banco-de-dados");
    const temFront = aplicaveis.some((b) => b.id === "front-end" || b.id === "interface" || b.def === "front-end");
    const arquivosEsperados = aplicaveis.flatMap((b) =>
      (b.fase?.tarefas ?? [])
        .filter((t) => estadoDaTarefa(t) === "aprovada" && t.arquivos?.length)
        .flatMap((t) => t.arquivos!.filter((a) => !a.includes("*")).map((caminho) => ({ bancada: b.id, caminho }))),
    );
    const cruzado = verificarContratosCruzados(dir, { temApi, temBanco, temFront, arquivosEsperados });
    const prontas = proximasProntas(benches, this.defsMap(benches), this.contratos.listar(pid));
    return {
      artefatos: this.contratos.listar(pid),
      cruzado,
      esperandoContrato: prontas.esperandoContrato,
    };
  }

  /** Roda os comandos do próprio projeto (build, testes) a pedido do usuário; pasta sem confiança não roda nada. */
  private executorDoProjeto(r: ProjectRow): ExecutorProjeto | undefined {
    if (r.pastaConfiavel === false) return undefined;
    const ws = new Workspace(this.dirOf(r), { policy: AUTONOMOUS_POLICY });
    return async (command) => {
      const t0 = Date.now();
      const saida = await ws.execAsync("bash", { command, timeout_ms: MAX_BASH_TIMEOUT_MS });
      const exit = /\[exit (\d+)\]\s*$/.exec(saida)?.[1];
      return { exit: exit === undefined ? null : Number(exit), saida, ms: Date.now() - t0 };
    };
  }

  /** CHEF-18: etapa real de Integração determinística na árvore atual (US$ 0). */
  async rodarIntegracao(pid: string, opts: { rodarComandos?: boolean } = {}) {
    const r = this.active(pid);
    const benches = this.o.projects.benches(pid);
    const dir = this.dirOf(r);
    const aplicaveis = benches.filter((b) => b.state !== "nao_se_aplica");
    const res = await executarIntegracao(dir, {
      temApi: aplicaveis.some((b) => b.id === "api" || b.def === "api"),
      temBanco: aplicaveis.some((b) => b.id === "banco-de-dados" || b.def === "banco-de-dados"),
      temFront: aplicaveis.some((b) => b.id === "front-end" || b.id === "interface" || b.def === "front-end"),
      rodarComandos: opts.rodarComandos,
      executar: this.executorDoProjeto(r),
    });
    r.integracaoOk = res.ok;
    if (!res.ok) delete r.revisaoFinalOk;
    r.ciclo = (() => {
      const c = this.avaliarCicloAtual(r, benches);
      return { etapa: c.etapa, faltas: c.falta };
    })();
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    this.saveMessage(pid, {
      id: randomUUID(),
      from: "ai",
      system: true,
      ts: this.now(),
      t: `Integração: ${res.resumo}${res.divergencias.length ? `\n${res.divergencias.slice(0, 6).map((d) => `- [${d.bancadaDona}] ${d.mensagem}`).join("\n")}` : ""}`,
    });
    this.touch(pid, true);
    return { ok: res.ok, integracao: res, ciclo: r.ciclo };
  }

  /** CHEF-18: etapa real de Revisão Final determinística na árvore toda (US$ 0). */
  async rodarRevisaoFinal(pid: string, opts: { diffCompleto?: string; rodarComandos?: boolean } = {}) {
    const r = this.active(pid);
    const benches = this.o.projects.benches(pid);
    const dir = this.dirOf(r);
    const handoffsAtivos = this.handoffs.listar(pid, { apenasAtivos: true });
    const decs = this.decisoes.listar(pid);
    const res = await executarRevisaoFinal(dir, {
      diffCompleto: opts.diffCompleto,
      handoffsAtivos,
      decisoes: decs,
      rodarComandos: opts.rodarComandos,
      executar: this.executorDoProjeto(r),
    });
    r.revisaoFinalOk = res.ok;
    r.ciclo = (() => {
      const c = this.avaliarCicloAtual(r, benches);
      return { etapa: c.etapa, faltas: c.falta };
    })();
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    this.saveMessage(pid, {
      id: randomUUID(),
      from: "ai",
      system: true,
      ts: this.now(),
      t: `Revisão final: ${res.resumo}`,
    });
    this.touch(pid, true);
    return { ok: res.ok, revisaoFinal: res, ciclo: r.ciclo };
  }

  /** CHEF-19: avalia o Gate de Entrega na árvore atual e opcionalmente abre o cartão único de Entrega. */
  avaliarEntrega(pid: string, opts: { abrirCartao?: boolean; rodarComandos?: boolean } = {}) {
    // build e testes podem demorar: um segundo clique espera a mesma conferência
    const emCurso = this.conferindoEntrega.get(pid);
    if (emCurso) return emCurso;
    const p = this.conferirEntrega(pid, opts).finally(() => this.conferindoEntrega.delete(pid));
    this.conferindoEntrega.set(pid, p);
    return p;
  }

  private async conferirEntrega(pid: string, opts: { abrirCartao?: boolean; rodarComandos?: boolean }) {
    const r = this.active(pid);
    const dir = this.dirOf(r);
    const handoffsAtivos = this.handoffs.listar(pid, { apenasAtivos: true });
    const decs = this.decisoes.listar(pid);
    const planoProd = lerPlanoSeguro(dir, "plano/produto.md");
    const criterios = planoProd ? lerAceites(planoProd).criterios : [];
    const g0 = await conferirComandos(dir, { rodarComandos: opts.rodarComandos, executar: this.executorDoProjeto(r) });
    const benches = this.o.projects.benches(pid).filter((b) => b.state !== "nao_se_aplica");
    const integ = await executarIntegracao(dir, { ...this.partesDoProjeto(benches), g0 });
    const rev = await executarRevisaoFinal(dir, { handoffsAtivos, decisoes: decs, g0 });
    const assinatura = assinaturaDaArvore(dir);
    const atual = this.active(pid); // os comandos demoram: o projeto pode ter mudado de estado
    atual.integracaoOk = integ.ok;
    atual.revisaoFinalOk = integ.ok && rev.ok;
    this.o.projects.updateProject(atual);
    const gate = avaliarGateEntrega({
      bancadasAbertas: benches.filter((b) => b.state !== "done").map((b) => b.name),
      divergencias: [...integ.divergencias.map((d) => d.mensagem), ...(integ.smokeOk ? [] : [integ.smokeNota])],
      achadosDuros: rev.achadosDuros,
      dirProjeto: dir,
      handoffsAtivos,
      criterios,
      decisoes: decs,
      g0,
    });
    let cardId: string | undefined;
    if (opts.abrirCartao) {
      // CHEF-19: no máximo um cartão de entrega aberto por vez; o aberto só serve se o resultado é o mesmo
      const mid = `entrega-${randomUUID()}`;
      const c = montarCartaoEntrega({ id: mid, projetoNome: r.name, gate });
      const existente = this.o.projects.messages(pid).find((m) => m.ask && !m.ask.picked && m.ask.entrega);
      if (existente && existente.ask!.assinatura === assinatura && existente.ask!.q === c.ask.q && existente.ask!.resumo === c.ask.resumo) {
        cardId = existente.id;
      } else {
        if (existente) this.saveMessage(pid, { ...existente, ask: { ...existente.ask!, picked: "—", pending: false } });
        c.ask.entrega = true;
        c.ask.assinatura = assinatura;
        this.saveMessage(pid, { id: mid, from: "ai", ts: this.now(), t: c.texto, ask: c.ask });
        cardId = mid;
        this.touch(pid, true);
      }
    }
    return { ok: gate.pronto, gate, ...(cardId ? { cardId } : {}) };
  }

  /** CHEF-20: consulta determinística de tudo que espera pelo usuário em todos os projetos ativos (0 LLM). */
  pendenciasGlobais(): PendenciaGlobal[] {
    const out: PendenciaGlobal[] = [];
    for (const r of this.o.projects.listProjects()) {
      if (r.archived) continue;
      const benches = this.o.projects.benches(r.id);
      const etapaCiclo = ROTULO_CICLO[this.avaliarCicloAtual(r, benches).etapa] ?? "Em andamento";
      const msgs = this.o.projects.messages(r.id, 300);
      for (const m of msgs) {
        const a = m.ask;
        if (!a || a.picked || a.kind === "menu") continue;
        out.push({
          projetoId: r.id,
          projetoNome: r.name,
          etapaCiclo,
          tipo: a.kind === "parada" || a.kind === "conferencia" ? "parada" : "cartao",
          ...(a.bench ? { bancada: a.bench } : {}),
          titulo: a.q,
          detalhe: a.muda ?? a.detalhe ?? (a.opts.length ? `Opções: ${a.opts.join(" / ")}` : ""),
          ref: m.id,
          ts: m.ts,
        });
      }
      for (const b of benches) {
        if (b.esperandoContrato) {
          out.push({
            projetoId: r.id,
            projetoNome: r.name,
            etapaCiclo,
            tipo: "contrato",
            bancada: b.id,
            titulo: b.esperandoContrato.rotulo,
            detalhe: `Contrato ${b.esperandoContrato.contratoId} ainda não foi produzido por ${b.esperandoContrato.produtor}.`,
            ts: r.updatedAt,
          });
        }
      }
      const sups = this.decisoes
        .listar(r.id, { status: "ativa", tipo: "suposicao", apenasNaoRevisadas: true })
        .filter((d) => d.custoSeErrado === "alto");
      for (const s of sups) {
        out.push({
          projetoId: r.id,
          projetoNome: r.name,
          etapaCiclo,
          tipo: "suposicao_alto_custo",
          ...(s.bancada ? { bancada: s.bancada } : {}),
          titulo: `Suposição de alto custo (${s.tema})`,
          detalhe: s.texto,
          ref: s.id,
          ts: s.at,
        });
      }
    }
    return out.sort((a, b) => b.ts - a.ts);
  }

  // ---------------------------------------------------------------- Onda 3: abrir pasta, F0, observações, mapa, lições e stocktake

  private tecnicaAtiva(id: string): boolean {
    const aj = this.o.ajustes;
    if (!aj) return false;
    const t = aj.registry.list().find((x) => x.id === id);
    return !!t && aj.ativa(t);
  }

  /**
   * CHEF-22 + DESC-15: abre uma pasta existente com código sem criar README.md nem tocar em `.git`.
   * Nasce em modo somente leitura (`pastaConfiavel: false`) com cartão de confirmação de confiança.
   */
  async openFolder(input: {
    dir?: unknown;
    name?: unknown;
    benches?: unknown;
    permissionMode?: unknown;
    verificacao?: unknown;
    incluirProduto?: unknown;
    modo?: unknown;
  }) {
    if (input.modo !== undefined && input.modo !== "bancadas" && input.modo !== "conversa") throw new ProjectError("modo inválido: use conversa ou bancadas");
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
    let verificacao: NivelVerificacao | undefined;
    if (input.verificacao !== undefined && input.verificacao !== null) {
      if (!(NIVEIS_VERIFICACAO as readonly string[]).includes(String(input.verificacao))) {
        throw new ProjectError(`verificacao inválida: use ${NIVEIS_VERIFICACAO.join(", ")}`);
      }
      verificacao = input.verificacao as NivelVerificacao;
    }

    let escolhidas: string[] | undefined;
    if (input.benches !== undefined) {
      if (!Array.isArray(input.benches) || !input.benches.every((x) => typeof x === "string")) {
        throw new ProjectError("benches precisa ser uma lista de ids da biblioteca");
      }
      escolhidas = [...new Set((input.benches as string[]).map((x) => x.trim()).filter(Boolean))];
      for (const bid of escolhidas) {
        if (!this.def(bid)) throw new ProjectError(`a bancada ${bid} não está na biblioteca`, 404);
      }
    }

    // chat simples é o padrão da tela; bancadas só se pedidas (modo ou lista de bancadas)
    const modo: "bancadas" | "conversa" = (input.modo as "bancadas" | "conversa" | undefined) ?? (escolhidas ? "bancadas" : "conversa");

    // CHEF-22: adiciona apenas .armes/ e .scratch/ que faltam no .gitignore, sem criar README.md nem mexer em .git
    const tinhaGitignore = existsSync(join(inspecao.dir, ".gitignore"));
    const tinhaArmes = existsSync(join(inspecao.dir, ".armes"));
    const gi = garantirGitignoreExistente(inspecao.dir);
    // DESC-15: parte determinística do reconhecimento F0 (0 LLM, somente leitura)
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
      ...(verificacao ? { verificacao } : {}),
      pastaExterna: inspecao.dir,
      pastaConfiavel: false,
      reconhecidoEm: t,
      status: "draft",
      summary: resumoAuto,
      createdAt: t,
      updatedAt: t,
      archived: false,
      permissionMode,
      decisions: [],
      filesChars: 0,
      toolsChars: 0,
      ...(modo === "conversa" ? { modo } : {}),
    };
    this.o.projects.insertProject(row);

    const incluirProduto = input.incluirProduto !== false;
    // chat simples: sem bancadas (o principal faz e chama especialistas)
    const doTipo: [string, string, string][] = modo === "conversa" ? [] : escolhidas
      ? ordenarPeloFluxo(kind, escolhidas).map((bid) => {
          const d = this.def(bid)!;
          return [d.nome, d.icone, d.id] as [string, string, string];
        })
      : bancadasParaPlataformas(plataformas, { incluirProduto });
    const benches = doTipo.map(([bname, icon, defId]): BenchRow => {
      const id = slugify(bname);
      const def = this.def(defId);
      const own = defId === id;
      return {
        id,
        ...(own ? {} : { def: defId }),
        name: own ? (def?.nome ?? bname) : bname,
        short: own ? (def?.nomeCurto ?? bname) : bname,
        icon: def?.icone ?? icon,
        definida: !!def,
        ...(def ? { versao: def.versao } : {}),
        ...(escolhidas ? { escolhidaPeloUsuario: true } : {}),
        state: "idle",
        steps: (def ? def.etapas : ["Planejar", "Executar", "Verificar"]).map((st) => ({ t: st, done: false })),
        agents: [],
        decisions: [],
        files: [],
        diagrams: [],
        snapshots: [],
      };
    });
    benches.forEach((b, i) => this.o.projects.saveBench(row.id, i, b));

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
    if (gravado) notas.push(`${gravado} As pastas internas do Armes ficam fora do seu Git.`);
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
      t: `Abri a pasta existente **${name}** em modo somente leitura. Revise o reconhecimento inicial e confirme se confia nesta pasta antes de liberar edições ou comandos.`,
      ask: askTrust,
    });

    this.observacoes.registrar({
      projectId: row.id,
      tipo: "discovery",
      chave: "abertura-pasta-existente",
      titulo: `Pasta existente aberta (${name})`,
      fatos: `${inspecao.totalArquivos} arquivo(s); manifestos: ${rec.manifestos.join(", ") || "nenhum"}; linguagens: ${rec.linguagens.slice(0, 4).map((l) => l.nome).join(", ") || "n/a"}.`,
      dirProjeto: inspecao.dir,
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

  /** CHEF-22: resposta ao cartão de confiança da pasta aberta (bancadas e chat simples). */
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

  /** CHEF-22: confirma confiança na pasta externa, libera o permissionMode real e grava plano/projeto.md se ausente. */
  confiarPasta(pid: string) {
    const r = this.active(pid);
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

    // DESC-15: grava plano/projeto.md determinístico (< 100 linhas) se ainda não existe
    let planoCriado = false;
    try {
      const planoProj = join(dir, "plano", "projeto.md");
      if (!existsSync(planoProj)) {
        const rec = reconhecerRepositorio(dir);
        mkdirSync(join(dir, "plano"), { recursive: true });
        writeFileSync(planoProj, renderizarReconhecimentoMarkdown(rec, r.name), "utf8");
        planoCriado = true;
      }
    } catch {
      /* best-effort */
    }

    // Recria sessões ociosas para adotarem o permissionMode real do projeto
    const live = this.lives.get(pid);
    if (live) {
      if (live.chat) live.chat.stale = true;
      for (const h of live.benches.values()) h.stale = true;
      this.dropStale(pid);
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

  /** DESC-15: reconhecimento determinístico do repositório do projeto (0 LLM). */
  reconhecimento(pid: string) {
    const r = this.row(pid);
    const dir = this.dirOf(r);
    const resumoMapa = this.tecnicaAtiva("mapa-resumo") ? resumoMapaProjeto(dir, 1500) : undefined;
    const rec = reconhecerRepositorio(dir, resumoMapa ? { resumoMapa } : undefined);
    const markdown = renderizarReconhecimentoMarkdown(rec, r.name);
    return { ok: true, reconhecimento: rec, markdown };
  }

  /** CONT-14: lista observações derivadas do projeto (exclui `sensivel` por padrão). */
  listarObservacoes(pid: string, opts?: ListarObservacoesOptions) {
    this.row(pid);
    return this.observacoes.listar(pid, opts);
  }

  /** CONT-17 + CONT-18: consulta estrutural ao mapa de código TypeScript do projeto (somente leitura, 0 LLM). */
  consultarMapa(pid: string, q: { acao?: string; alvo?: string; arquivo?: string; profundidade?: number }) {
    const r = this.row(pid);
    const dir = this.dirOf(r);
    const acao = (q.acao ?? "esboco").trim();
    const mapa = criarMapaCodigo(dir);
    if (acao === "resumo") {
      return { ok: true, acao, resumo: resumoMapaProjeto(dir, 1500) };
    }
    if (acao === "esboco") {
      const itens = mapa.esboco(q.arquivo || q.alvo || undefined, { limite: 80 });
      return { ok: true, acao, itens };
    }
    if (acao === "def") {
      const alvo = (q.alvo ?? "").trim();
      const itens = alvo ? mapa.def(alvo, q.arquivo || undefined) : [];
      return { ok: true, acao, alvo, itens, texto: itens.length ? itens.map((i) => i.terso).join("\n") : "desconhecido" };
    }
    if (acao === "quem_usa") {
      const alvo = (q.alvo ?? "").trim();
      const itens = alvo ? mapa.quemUsa(alvo, q.arquivo || undefined) : [];
      return { ok: true, acao, alvo, itens, texto: itens.length ? itens.map((i) => i.terso).join("\n") : "desconhecido" };
    }
    if (acao === "afetados") {
      const alvos = (q.alvo ?? "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      const prof = typeof q.profundidade === "number" && q.profundidade >= 1 && q.profundidade <= 5 ? q.profundidade : 2;
      const res = alvos.length ? mapa.afetados(alvos, prof) : { sementes: [], profundidadeMax: prof, itens: [], arquivos: [] };
      return { ok: true, acao, ...res };
    }
    throw new ProjectError(`acao inválida para mapa: ${acao} (use esboco, def, quem_usa, afetados ou resumo)`);
  }

  /** ECON-16: lista propostas de lições aprendidas (tela de Técnicas). */
  listarLicoes(filtro?: { status?: StatusLicao }) {
    return this.licoes.listar(filtro);
  }

  /** ECON-16: agrega sinais estruturados de todos os projetos ativos e sincroniza propostas (>= 3 ocorrências). */
  sincronizarLicoes(limiar = 3) {
    const sinais: SinalLicao[] = [];
    for (const r of this.o.projects.listProjects()) {
      if (r.archived) continue;
      const obs = this.observacoes.listar(r.id, { limite: 200 });
      for (const o of obs) {
        if (o.tipo !== "correcao_usuario" && o.tipo !== "armadilha" && o.tipo !== "tentativa_falha") continue;
        const fonte = o.tipo === "correcao_usuario" ? "ajuste_usuario" : o.tipo === "armadilha" ? "parecer" : "observacao";
        for (let i = 0; i < Math.max(1, o.recorrencia); i++) {
          sinais.push({
            fonte,
            chave: o.chave,
            resumo: `${o.titulo}: ${o.fatos}`.slice(0, 300),
            ...(o.bancada ? { bancada: o.bancada } : {}),
            projetoId: r.id,
            ts: o.updatedAt,
          });
        }
      }
    }
    return this.licoes.sincronizarSinais(sinais, limiar);
  }

  /** ECON-16: aprovação ou rejeição humana de lição (exclusivo da tela de Técnicas). */
  decidirLicao(id: string, decisao: DecisaoLicao, motivo?: string) {
    try {
      return this.licoes.decidir(id, decisao, motivo);
    } catch (e) {
      throw new ProjectError(e instanceof Error ? e.message : "não foi possível decidir a lição", 400);
    }
  }

  /** ECON-21: inventário periódico determinístico de todas as técnicas (somente leitura, 0 LLM). */
  stocktakeTecnicas() {
    const aj = this.o.ajustes;
    if (!aj) {
      return gerarStocktakeTecnicas({
        tecnicas: [],
        metricasDe: () => ({ amostras: 0, taxaSucesso: null }),
        agora: this.now(),
      });
    }
    return gerarStocktakeTecnicas({
      tecnicas: aj.registry.list(),
      metricasDe: metricasStocktakeDeStore(aj.metricas),
      agora: this.now(),
    });
  }

  /** CONT-14 + CONT-19: grava observações derivadas (sem LLM) e roda verificações do mapa de código no fim da bancada. */
  private registrarSinaisPosExecucao(pid: string, bid: string, def: BancadaDef, b: BenchRow, handoff?: HandoffRegistro) {
    const r = this.o.projects.getProject(pid);
    if (!r) return;
    const dir = this.dirOf(r);
    try {
      // CONT-14: sequência falhou -> editou -> passou vira 1 única observação `tentativa_falha`
      const livro = this.evidencias.get(`${pid}:${bid}`);
      if (livro) {
        const tent = this.observacoes.extrairTentativaFalha(
          pid,
          livro.listar().map((ev) => ({
            seq: ev.seq,
            tipo: ev.tipo === "edicao" ? "editou" : ev.resultado === "pass" ? "passou" : ev.resultado === "fail" ? "falhou" : ev.tipo,
            ...(ev.comando ? { comando: ev.comando } : {}),
            ...(ev.caminho ? { caminho: ev.caminho } : {}),
            ...(ev.resultado ? { resultado: ev.resultado } : {}),
            ...(ev.ultimaLinha ? { ultimaLinha: ev.ultimaLinha } : {}),
            ts: ev.ts,
          })),
          { bancada: bid, dirProjeto: dir },
        );
        void tent;
      }
      if (handoff) {
        for (const nf of handoff.naoFuncionou ?? []) {
          this.observacoes.registrar({
            projectId: pid,
            tipo: "tentativa_falha",
            chave: normalizarChaveSinal(`nf-${bid}-${nf.abordagem}`),
            titulo: `Não funcionou em ${b.name}: ${nf.abordagem}`,
            fatos: nf.motivo || nf.abordagem,
            arquivos: handoff.arquivos,
            bancada: bid,
            dirProjeto: dir,
          });
        }
        for (const ap of handoff.aprendido ?? []) {
          this.observacoes.registrar({
            projectId: pid,
            tipo: "discovery",
            chave: normalizarChaveSinal(`apr-${bid}-${ap}`),
            titulo: `Aprendido em ${b.name}`,
            fatos: ap,
            arquivos: handoff.arquivos,
            bancada: bid,
            dirProjeto: dir,
          });
        }
      }
      const pe = b.fase?.parecerEstruturado;
      if (pe?.achados?.length) {
        for (const ach of pe.achados.filter((x) => x.severidade === "grave" || x.severidade === "importante").slice(0, 5)) {
          this.observacoes.registrar({
            projectId: pid,
            tipo: "armadilha",
            chave: normalizarChaveSinal(`rev-${bid}-${ach.categoria}-${ach.falha.slice(0, 60)}`),
            titulo: `Achado de revisão em ${b.name} (${ach.onde})`,
            fatos: `${ach.falha} → ${ach.correcao}`,
            arquivos: [ach.onde.split(":")[0]],
            bancada: bid,
            dirProjeto: dir,
          });
        }
      }
    } catch {
      /* observações nunca quebram o fluxo da bancada */
    }

    // CONT-19: verificações estáticas do mapa de código TS e escalada entre bancadas (aviso direto não bloqueante)
    if (def.tipoEntrega !== "documento" && b.files.length > 0) {
      try {
        const benches = this.o.projects.benches(pid);
        const princ = def.agentes.find((a) => a.principal);
        const mapaRes = verificarMapaNoDiff({
          dirProjeto: dir,
          arquivosAlterados: b.files,
          bancadaAtual: bid,
          gravarEmAtual: princ?.gravarEm ?? [],
          bancadas: benches
            .filter((x) => x.id !== bid)
            .map((x) => {
              const xd = this.defOf(x);
              const xp = xd?.agentes.find((a) => a.principal);
              return { id: x.id, gravarEm: xp?.gravarEm ?? [] };
            }),
        });
        if (mapaRes.achados.length) {
          const itens = mapaRes.achados.slice(0, 5).map((a) => `- ${a.detalhe}`).join("\n");
          this.saveMessage(pid, {
            id: randomUUID(),
            from: "ai",
            system: true,
            bench: bid,
            ts: this.now(),
            t: `Aviso do mapa de código (${b.name}):\n${itens}`,
          });
        }
        for (const afId of mapaRes.bancadasDesatualizadas) {
          const af = benches.find((x) => x.id === afId);
          if (!af) continue;
          af.desatualizadaPor = [...new Set([...(af.desatualizadaPor ?? []), `mapa:${bid}`])];
          this.saveBench(pid, af);
        }
      } catch {
        /* best-effort */
      }
    }
  }

  /** DESC-09: sha-256 do plano e do artefato atual da fase para amarrar aprovação ao conteúdo exibido. */
  private hashDoPlanoEFase(dir: string, def: BancadaDef, artefatoId?: string): string {
    const partes: string[] = [];
    const plano = lerPlanoSeguro(dir, planoDe(def)) ?? "";
    partes.push(`plano:${plano}`);
    if (artefatoId) {
      const art = lerPlanoSeguro(dir, join("artefatos", artefatoId, "index.html")) ?? "";
      partes.push(`artefato:${artefatoId}:${art}`);
    }
    return sha256Texto(partes.join("\n---\n"));
  }

  /** DESC-09: escreve status da fase no plano entre marcadores `<!-- armes:status:inicio/fim -->` pelo código do Armes. */
  private escreverStatusNoPlano(dir: string, def: BancadaDef, faseId: string, status: "rascunho" | "aprovada", hash: string) {
    try {
      const planoPath = join(dir, planoDe(def));
      if (!existsSync(planoPath)) return;
      const cur = readFileSync(planoPath, "utf8");
      const linha = `- \`${faseId}\`: **${status}** (hash \`${hash.slice(0, 12)}\`)`;
      const ini = "<!-- armes:status:inicio -->";
      const fim = "<!-- armes:status:fim -->";
      let next: string;
      if (cur.includes(ini) && cur.includes(fim)) {
        const re = /<!-- armes:status:inicio -->([\s\S]*?)<!-- armes:status:fim -->/;
        const match = re.exec(cur);
        const existentes = (match?.[1] ?? "")
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith(`- \`${faseId}\`:`));
        existentes.push(linha);
        next = cur.replace(re, `${ini}\n${existentes.join("\n")}\n${fim}`);
      } else {
        next = `${cur.trimEnd()}\n\n## Estado das aprovações\n${ini}\n${linha}\n${fim}\n`;
      }
      if (next !== cur) writeFileSync(planoPath, next, "utf8");
    } catch {
      /* best-effort */
    }
  }

  /** EXEC-07 + EXEC-11: marca `- [x]` da tarefa no plano pelo código do Armes (nunca pelo implementador). */
  private marcarTarefaNoPlano(dir: string, def: BancadaDef, tarefa: TarefaFase) {
    try {
      const planoPath = join(dir, planoDe(def));
      if (!existsSync(planoPath)) return;
      const cur = readFileSync(planoPath, "utf8");
      const esc = tarefa.titulo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`^(\\s*-\\s*)\\[ \\](\\s*.*${esc}.*)$`, "im");
      let next = cur;
      if (re.test(cur)) {
        next = cur.replace(re, "$1[x]$2");
      } else if (!cur.includes(`- [x] ${tarefa.titulo}`)) {
        next = `${cur.trimEnd()}\n- [x] ${tarefa.titulo}${tarefa.evidencia ? ` (${tarefa.evidencia})` : ""}\n`;
      }
      if (next !== cur) writeFileSync(planoPath, next, "utf8");
    } catch {
      /* best-effort */
    }
  }

  /** CONT-06: registra artefatos produzidos pela bancada e sinaliza consumidoras desatualizadas quando hash muda. */
  private atualizarContratosDaBancada(pid: string, bid: string, def: BancadaDef) {
    const r = this.o.projects.getProject(pid);
    if (!r || !def.produz?.length) return;
    const dir = this.dirOf(r);
    const benches = this.o.projects.benches(pid);
    for (const prod of def.produz) {
      const abs = join(dir, prod.caminho);
      if (!existsSync(abs)) continue;
      let conteudo = "";
      try {
        const st = statSync(abs);
        if (st.isDirectory()) {
          const arqs = readdirSync(abs).sort();
          conteudo = arqs
            .slice(0, 40)
            .map((f) => `${f}:${readFileSync(join(abs, f), "utf8").slice(0, 8000)}`)
            .join("\n");
        } else {
          conteudo = readFileSync(abs, "utf8");
        }
      } catch {
        continue;
      }
      const res = this.contratos.registrarProducao(pid, bid, prod, sha256Texto(conteudo));
      if (res.mudou && res.afetadas.length) {
        const prodNome = benches.find((x) => x.id === bid)?.name ?? bid;
        for (const afId of res.afetadas) {
          const af = benches.find((x) => x.id === afId);
          if (!af) continue;
          af.desatualizadaPor = [...new Set([...(af.desatualizadaPor ?? []), prod.id])];
          this.saveBench(pid, af);
          this.saveMessage(pid, {
            id: randomUUID(),
            from: "ai",
            system: true,
            bench: afId,
            ts: this.now(),
            t: `A ${prodNome} mudou depois que ${af.name} usou o contrato \`${prod.id}\`; vou ajustar ${af.name} para acompanhar a nova versão (v${res.registro.versao}).`,
          });
        }
      }
    }
    this.reavaliarEsperasDeContrato(pid);
  }

  /** CONT-06 + CHEF-09: sincroniza `esperandoContrato` em cada bancada a partir de `proximasProntas`. */
  private reavaliarEsperasDeContrato(pid: string) {
    const benches = this.o.projects.benches(pid);
    const prontas = proximasProntas(benches, this.defsMap(benches), this.contratos.listar(pid));
    for (const b of benches) {
      const esp = prontas.esperandoContrato[b.id];
      const antes = b.esperandoContrato;
      if (antes?.contratoId === esp?.contratoId && antes?.produtor === esp?.produtor) continue;
      if (esp) b.esperandoContrato = { ...esp, ...(antes?.iniciar ? { iniciar: true } : {}), ...(antes?.pedido ? { pedido: antes.pedido } : {}) };
      else delete b.esperandoContrato;
      this.saveBench(pid, b);
      if (esp || !antes?.iniciar || b.state !== "idle" || this.autonomiaPausada.has(pid)) continue;
      // já tinham pedido para começar: o que faltava chegou
      this.fecharCartoesDeContrato(pid, b.id);
      this.encadear(pid, b.id, undefined, antes.pedido ?? "");
    }
  }

  /** Diz por que a bancada não começou; se quem falta nem começou, abre o cartão que o inicia. */
  private avisarEsperaDeContrato(pid: string, b: BenchRow, produtor?: BenchRow) {
    const base = { id: randomUUID(), from: "ai" as const, bench: b.id, ts: this.now() };
    if (!produtor || produtor.state !== "idle" || !produtor.definida) {
      const nome = produtor?.name ?? b.esperandoContrato!.produtor;
      this.saveMessage(pid, { ...base, system: true, t: `${b.name} começa sozinha quando ${nome} terminar: ela depende do que ${nome} vai definir.` });
      return;
    }
    this.fecharCartoesDeContrato(pid, b.id);
    const { texto, ask } = montarCartaoContrato({ id: `contrato-${base.id}`, benchId: b.id, benchName: b.name, produtorId: produtor.id, produtorNome: produtor.name });
    this.saveMessage(pid, { ...base, t: texto, ask });
  }

  private fecharCartoesDeContrato(pid: string, bid: string) {
    for (const m of this.o.projects.messages(pid)) {
      if (m.ask?.caminho === "contrato" && m.ask.bench === bid && !m.ask.picked) this.saveMessage(pid, { ...m, ask: { ...m.ask, picked: "—" } });
    }
  }

  /** CHEF-11: indica se a bancada (ou o passo alvo) escreve código de aplicação. */
  private ehPassoDeCodigo(def: BancadaDef, passo?: Passo | null): boolean {
    if (def.tipoEntrega === "documento" || def.id === "produto") return false;
    if (!temFases(def)) return true;
    if (!passo) return false;
    if (passo.tipo !== "autor") return false;
    const f = faseDe(def, passo.fase);
    return f?.tipo === "implementacao";
  }

  /** CHEF-11: inicia a próxima bancada na fila de escrita de código quando a atual termina ou para. */
  /** Bancada rodando numa fase de código: escrevendo ou sendo conferida (o verificador compara a pasta, que não pode mudar por outra). */
  private ocupaOCodigo(b: BenchRow): boolean {
    if (b.state !== "running") return false;
    const def = this.defOf(b);
    const passo = b.fase?.passo;
    return !!def && this.ehPassoDeCodigo(def, passo ? { ...passo, tipo: "autor" } : passo);
  }

  private iniciarProximaNaFila(pid: string) {
    const r = this.o.projects.getProject(pid);
    if (!r || r.archived) return;
    const benches = this.o.projects.benches(pid);
    if (benches.some((b) => this.ocupaOCodigo(b))) return;
    const prox = benches.find((b) => b.naFila);
    if (!prox) return;
    const pedido = prox.naFila?.pedido;
    delete prox.naFila;
    if (prox.state === "waiting") prox.state = "idle";
    this.saveBench(pid, prox);
    this.saveMessage(pid, {
      id: randomUUID(),
      from: "ai",
      system: true,
      bench: prox.id,
      ts: this.now(),
      t: `Fila liberada: iniciando ${prox.name} agora.`,
    });
    this.encadear(pid, prox.id, undefined, pedido);
  }

  /** Grava metadados de estado das bancadas junto do snapshot em `.armes/estado/<snapId>.json` (CHEF-17). */
  private salvarEstadoSnapshot(pid: string, snapId: string) {
    try {
      const r = this.o.projects.getProject(pid);
      if (!r) return;
      const estadoDir = join(this.dirOf(r), ".armes", "estado");
      mkdirSync(estadoDir, { recursive: true });
      const benches: Record<string, { state: BenchRow["state"]; steps: BenchRow["steps"]; fase?: EstadoFases }> = {};
      for (const b of this.o.projects.benches(pid)) {
        benches[b.id] = { state: b.state, steps: b.steps, ...(b.fase ? { fase: b.fase } : {}) };
      }
      writeFileSync(join(estadoDir, `${snapId}.json`), JSON.stringify({ at: this.now(), benches }), "utf8");
    } catch {
      /* best-effort */
    }
  }

  private lerEstadoSnapshot(pid: string, snapId: string): { at: number; benches: Record<string, { state: BenchRow["state"]; steps: BenchRow["steps"]; fase?: EstadoFases }> } | undefined {
    try {
      const r = this.o.projects.getProject(pid);
      if (!r) return undefined;
      const f = join(this.dirOf(r), ".armes", "estado", `${snapId}.json`);
      if (!existsSync(f)) return undefined;
      return JSON.parse(readFileSync(f, "utf8"));
    } catch {
      return undefined;
    }
  }

  /** Cartão curto de cada projeto para o chat global (estado, bancadas, pendências, custo). */
  cartao(): CartaoProjeto[] {
    return this.o.projects.listProjects().map((r) => {
      const benches = this.o.projects.benches(r.id);
      const abertas = this.o.projects.messages(r.id, 300).filter((m) => m.ask && !m.ask.picked).length;
      return {
        id: r.id,
        nome: r.name,
        status: this.status(r, benches),
        arquivado: r.archived,
        chefe: nomeDoChefe(r.name),
        bancadas: benches.length,
        rodando: benches.filter((b) => b.state === "running").length,
        pendencias: Math.max(abertas, benches.filter((b) => b.state === "waiting").length),
        custo: this.cost(r, benches).total,
        ...(r.modo === "conversa" ? { conversa: this.conversas.resumoDaConversa(r.id) } : {}),
      };
    });
  }

  // ---------------------------------------------------------------- anexar bancada da biblioteca

  /**
   * Anexa uma bancada da biblioteca a um projeto existente (POST /api/projects/:id/benches { id }). A definição precisa
   * existir e servir ao tipo do projeto (`tipos` da definição); a instância usa o id da definição e começa parada.
   */
  addBench(pid: string, body: { id?: unknown }) {
    const r = this.active(pid);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id) throw new ProjectError("informe o id da bancada da biblioteca (id)");
    const def = this.def(id);
    if (!def) throw new ProjectError(`a bancada ${id} não está na biblioteca`, 404);
    if (!def.tipos.includes(r.kind)) throw new ProjectError(`a bancada ${def.nome} não serve a projetos do tipo ${r.kind} (serve a: ${def.tipos.join(", ") || "nenhum tipo"})`, 422);
    const benches = this.o.projects.benches(pid);
    if (benches.some((b) => b.id === id || (b.def ?? b.id) === id)) throw new ProjectError(`o projeto já tem a bancada ${def.nome}`, 409);
    const b: BenchRow = {
      id,
      name: def.nome,
      short: def.nomeCurto,
      icon: def.icone,
      definida: true,
      versao: def.versao,
      state: "idle",
      steps: def.etapas.map((t) => ({ t, done: false })),
      agents: [],
      decisions: [],
      files: [],
      diagrams: [],
      snapshots: [],
    };
    this.o.projects.saveBench(pid, benches.length, b);
    this.emit(pid, { type: "bench", bench: benchView(b) });
    this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, bench: id, t: `Bancada ${def.nome} adicionada ao projeto.`, ts: this.now() });
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    this.touch(pid, true);
    return { ok: true, bench: benchView(b), project: this.view(pid) };
  }

  /**
   * Tira uma bancada do projeto (DELETE /api/projects/:id/benches/:bid). Só com a bancada parada: rodando ou esperando
   * resposta, 409. Os arquivos que ela gravou ficam na pasta do projeto; a definição na biblioteca não muda.
   */
  removeBench(pid: string, bid: string) {
    const r = this.active(pid);
    const b = this.o.projects.benches(pid).find((x) => x.id === bid);
    if (!b) throw new ProjectError("bancada não encontrada neste projeto", 404);
    if (b.state === "running" || b.state === "waiting") throw new ProjectError(`a bancada ${b.name} está ${b.state === "running" ? "rodando" : "esperando resposta"}: pare ou responda antes de tirar`, 409);
    this.o.projects.deleteBench(pid, bid);
    this.lives.get(pid)?.benches.delete(bid);
    this.saveMessage(pid, { id: randomUUID(), from: "ai", system: true, t: `Bancada ${b.name} tirada do projeto. Os arquivos que ela gravou continuam na pasta.`, ts: this.now() });
    r.updatedAt = this.now();
    this.o.projects.updateProject(r);
    this.touch(pid, true);
    return { ok: true, removed: bid, project: this.view(pid) };
  }

  /**
   * Para tudo (ao fechar o servidor). Em seguida quem chama fecha os bancos: ninguém pode gravar depois disto. `raiz`: a sessão
   * principal, que é do servidor e grava no mesmo banco.
   */
  async close(raiz?: Session): Promise<void> {
    const sessoes = [...this.lives].flatMap(([pid, live]): [string, Handle][] => [
      ...(live.chat ? [[chatSessionId(pid), live.chat] as [string, Handle]] : []),
      ...[...live.benches].map(([bid, h]): [string, Handle] => [benchSessionId(pid, bid), h]),
    ]);
    for (const [, h] of sessoes) h.off();
    this.lives.clear();
    this.listeners.clear();
    this.pararDeOuvirOMes?.();
    clearTimeout(this.usoMesDepois);
    if (raiz) sessoes.push([raiz.sessionId, { session: raiz, off: () => {} }]);
    const conversas = this.o.projects.listProjects().filter((p) => this.conversas.ocupada(p.id)).map((p) => this.conversas.conversa(p.id));
    await Promise.allSettled([this.pararSessoes(sessoes), this.global.suspender(PRAZO_AO_FECHAR_MS), ...conversas.map((c) => c.suspender(PRAZO_AO_FECHAR_MS))]);
    await this.conversas.fechar();
  }

  /** O chat antigo e as bancadas no meio de uma chamada. Quem espera uma aprovação não gasta nem grava, e fica como está. */
  private async pararSessoes(sessoes: [string, Handle][]) {
    const { store } = this.o;
    const abertas = store.openRuns().map((run) => ({ run, checkpoint: store.loadCheckpoint<{ seq: number }>(run.id) }));
    const rodando = sessoes.filter(([sid, h]) => h.session.isBusy && !abertas.some(({ run }) => run.session === sid && run.status === "waiting_approval"));
    for (const [, h] of rodando) h.session.stop();
    const fim = Date.now() + PRAZO_AO_FECHAR_MS;
    while (rodando.some(([, h]) => h.session.isBusy) && Date.now() < fim) await new Promise((ok) => setTimeout(ok, 20));
    // `stop` encerra a execução como parada pela pessoa; aberta de novo, de onde estava, a próxima abertura do app oferece retomar
    for (const { run, checkpoint } of abertas) {
      const parou = store.getRun(run.id);
      if (parou?.status !== "interrupted" || !rodando.some(([sid]) => sid === run.session)) continue;
      if (checkpoint) store.saveCheckpoint(run.id, checkpoint);
      store.saveRun({ ...parou, status: "running", stopReason: undefined, stopKind: undefined, endedAt: undefined });
    }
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

function progress(b: BenchRow) {
  return { done: b.steps.filter((s) => s.done).length, total: b.steps.length };
}

/** Bancada no formato do front (`progress` derivado das etapas; decisões sem a hora). */
export function benchView(b: BenchRow) {
  return {
    id: b.id,
    name: b.name,
    short: b.short,
    icon: b.icon,
    definida: b.definida,
    ...(b.versao ? { versao: b.versao } : {}),
    state: b.state,
    rotuloEstado: rotuloEstadoBancada(b),
    ...(b.verificacao ? { verificacao: b.verificacao } : {}),
    ...(b.motivoNaoSeAplica ? { motivoNaoSeAplica: b.motivoNaoSeAplica } : {}),
    ...(b.ultimaEvidencia ? { ultimaEvidencia: b.ultimaEvidencia } : {}),
    ...(b.ultimoHandoffId ? { ultimoHandoffId: b.ultimoHandoffId } : {}),
    ...(b.esperandoContrato ? { esperandoContrato: b.esperandoContrato } : {}),
    ...(b.naFila ? { naFila: b.naFila } : {}),
    ...(b.desatualizadaPor?.length ? { desatualizadaPor: b.desatualizadaPor } : {}),
    progress: progress(b),
    steps: b.steps,
    agents: b.agents,
    decisions: b.decisions.map(({ q, a }) => ({ q, a })),
    ...(b.aprovacoes?.length ? { aprovacoes: b.aprovacoes } : {}),
    files: b.files,
    diagrams: b.diagrams,
    ...(b.pending ? { pending: b.pending } : {}),
    snapshots: b.snapshots,
    ...(b.lastRun ? { lastRun: b.lastRun } : {}),
    ...(b.semAlteracoes ? { semAlteracoes: true } : {}),
    ...(b.restaurado ? { restaurado: b.restaurado } : {}),
    ...(b.fase
      ? {
          fase: {
            atual: b.fase.atual,
            nome: b.fase.atualNome ?? "",
            aprovadas: b.fase.aprovadas,
            ...(b.fase.puladas?.length ? { puladas: b.fase.puladas } : {}),
            ...(b.fase.passo ? { passo: { tipo: b.fase.passo.tipo, agente: b.fase.passo.agente, rodada: b.fase.passo.rodada, ...(b.fase.passo.tarefa ? { tarefa: b.fase.tarefas?.find((t) => t.id === b.fase!.passo!.tarefa)?.titulo ?? b.fase.passo.tarefa } : {}) } } : {}),
            ...(b.fase.modelos ? { modelos: b.fase.modelos } : {}),
          },
        }
      : {}),
  };
}

/** `.armes/` e `.scratch/` no .gitignore do projeto (INC-58: snapshots e rascunhos não vão para o git). */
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
  if (!linhas.some((l) => /^\/?\.armes\/?$/.test(l))) faltam.push(".armes/");
  if (!linhas.some((l) => /^\/?\.scratch\/?$/.test(l))) faltam.push(".scratch/");
  // a senha do projeto não vai para o repositório; o modelo sem senha vai. Quem já escreveu uma regra para o .env fica com a dela
  if (!linhas.some((l) => /^!?(\/|\*\*\/)?(\*?\.env|\*\.env)\b/.test(l))) faltam.push(".env*", "!.env.example", "!.env.exemplo", "!.env.sample", "!.env.template");
  if (!faltam.length) return;
  writeFileSync(f, `${cur}${cur && !cur.endsWith("\n") ? "\n" : ""}${faltam.join("\n")}\n`);
}

/**
 * Heurística de bancada de documento (INC-32): agentes sem ferramentas de código/execução (ou bancadas puramente
 * documentais como esquematico/placa/publicacao) não recebem o empurrão de "rode os testes" do verifyBeforeStop.
 */
function ehBancadaDeDocumento(def: BancadaDef, a: AgenteDef): boolean {
  if (temFases(def) && a.papel !== "implementador") return true;
  const tools = toolsOf(a.ferramentas);
  if (!tools.includes("bash")) return true;
  if (def.id === "esquematico" || def.id === "placa" || def.id === "publicacao") return true;
  const paths = a.gravarEm ?? [];
  if (paths.length && paths.every((p) => /^(docs|plano|artefatos|hardware|pcb|esquematico|publicacao|store|assets)\//i.test(p) || /\.md$/i.test(p))) return true;
  return false;
}

/**
 * Workflow de uma bancada: um nó com ferramentas, o agente principal, `writePaths` = `gravarEm`. `ajuste` vem da
 * configuração do usuário (src/ajustes): as ferramentas que sobram para o papel e as skills efetivas do agente.
 */
export function benchWorkflow(
  def: BancadaDef,
  ajuste?: AjusteBancada | { ferramentas?: ToolName[]; prompt?: PromptOpts },
  agenteId?: string,
  opts?: { maxTurns?: number },
): WorkflowDef {
  const a = (agenteId && def.agentes.find((x) => x.id === agenteId)) || def.agentes.find((x) => x.principal)!;
  // descoberta em fases (designer/infra/verificador) e bancadas de documento não programam: sem empurrão de testes (INC-32)
  const semTeste = ehBancadaDeDocumento(def, a);
  const aj = (ajuste ?? {}) as AjusteBancada;
  const regra = aj.regra ? `\n\nAntes de encerrar (verificador da bancada): ${aj.regra}` : "";
  // o system do nó passa pelo motor de modelos ({{...}}): chaves duplas da definição viram texto
  const base = toolsOf(a.ferramentas);
  const tools = !ajuste?.ferramentas || ajuste.ferramentas.length === base.length ? a.ferramentas : ajuste.ferramentas.length ? ajuste.ferramentas : undefined;
  const grava = tools !== undefined && toolsOf(tools).some((t) => t === "write_file" || t === "edit_file");
  // artefatos HTML (src/projects/artefatos.ts): quem grava pode escrever em artefatos/** e chamar apresentar_artefato
  const system = `${promptDoAgente(def, a.id, ajuste?.prompt)}${regra}\n\n${DIAGRAM_HELP}${grava ? `\n\n${ARTEFATO_HELP_FERRAMENTA}` : ""}`.replace(/\{\{/g, "{ {").replace(/\}\}/g, "} }");
  return normalizeGraph({
    name: `bancada-${def.id}`,
    description: `Bancada ${def.nome} (agente principal: ${a.id})`,
    state: { saida: { type: "text", label: `Saída da bancada ${def.nome}` } },
    nodes: [
      {
        id: "executar",
        type: "task",
        label: def.nomeCurto,
        agent: `${def.nomeCurto} · ${a.id}`,
        tier: a.tier,
        papel: "executor",
        system,
        prompt: "{{task}}",
        writes: "saida",
        ...(tools !== undefined ? { tools } : {}),
        ...(a.gravarEm && grava ? { writePaths: a.gravarEm.includes("artefatos/**") ? a.gravarEm : [...a.gravarEm, "artefatos/**"] } : {}),
        ...(tools !== undefined && aj.check ? { check: aj.check } : {}),
        ...(aj.perfil || semTeste ? { perfil: { ...(aj.perfil ?? {}), ...(semTeste ? { verifyBeforeStop: 0 } : {}) } } : {}),
        ...(aj.descricoes ? { descricoes: aj.descricoes } : {}),
        ...(temFases(def)
          ? { maxTurns: opts?.maxTurns ?? (a.papel === "verificador" ? TURNOS_VERIFICADOR : TURNOS_AUTOR) }
          : opts?.maxTurns
            ? { maxTurns: opts.maxTurns }
            : {}),
      },
    ],
  });
}

/** Arquivo onde a bancada registra plano e andamento: dentro do primeiro `gravarEm` de pasta (ex.: `src/**` → `src/PLANO-api.md`). */
export function planFileOf(def: BancadaDef): string {
  const a = def.agentes.find((x) => x.principal)!;
  const dir = a.gravarEm?.find((p) => /\/\*\*$/.test(p) && !p.slice(0, -3).includes("*"))?.slice(0, -3);
  return `${dir ? `${dir}/` : ""}PLANO-${def.id}.md`;
}

/** Pedido montado para a bancada: arquivo de plano, projeto, etapas, decisões e o pedido do usuário. */
export function benchTask(r: ProjectRow, def: BancadaDef, b: BenchRow, extra: string): string {
  const a = def.agentes.find((x) => x.principal)!;
  const dec = [...(r.decisions ?? []), ...(b.decisions ?? [])].map((d) => `- ${d.q}: ${d.a}`);
  const diags = b.diagrams?.length ? b.diagrams.map((d) => `- ${d.title} (${d.kind})`) : [];
  return [
    `Registre o plano e o andamento em \`${planFileOf(def)}\`.`,
    `Bancada ${b.name ?? def.nome} do projeto “${r.name}” (${KIND_TXT[r.kind]}).`,
    r.summary ? `Resumo do projeto: ${r.summary}` : "",
    `Etapas da bancada:\n${def.etapas.map((e, i) => `${i + 1}. ${e}`).join("\n")}`,
    diags.length ? `Diagramas já definidos nesta bancada:\n${diags.join("\n")}` : "",
    dec.length ? `Decisões já tomadas:\n${dec.join("\n")}` : "",
    `Pedido: ${extra || "execute as etapas da bancada, na ordem."}`,
    a.gravarEm ? `Grave só nos caminhos permitidos: ${a.gravarEm.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const semAcentos = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Opções do cartão que a resposta do usuário (repassada pelo chefe) escolhe: a `resposta` exata, se veio; senão, as
 * opções citadas no texto como palavra inteira ("pouco, pode seguir" → "Pouco"). Uma só, a não ser em pergunta múltipla.
 */
export function opcoesDaResposta(opts: string[], multipla: boolean, resposta?: string, pedido?: string): string[] {
  if (resposta) {
    const r = resposta.split(/\s*;\s*/).map((x) => opts.find((o) => semAcentos(o) === semAcentos(x))).filter((x): x is string => !!x);
    if (r.length) return multipla ? [...new Set(r)] : [r[0]];
  }
  const t = semAcentos(pedido ?? "");
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const hits = opts.filter((o) => new RegExp(`(^|[^\\p{L}\\p{N}])${esc(semAcentos(o))}($|[^\\p{L}\\p{N}])`, "u").test(t));
  return multipla ? hits : hits.length === 1 ? hits : [];
}
