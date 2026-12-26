import type { DatabaseSync } from "node:sqlite";
import type { Context, ImageContent, Message, Tool, ToolCall } from "@earendil-works/pi-ai";
import type { ToolOutput, TurnDriver } from "../agent/loop.js";
import type { AuditLog } from "../agent/permissions.js";
import type { Workspace } from "../agent/tools.js";
import type { ContaDoMes, PrecoPorMilhao } from "../core/conta-mes.js";
import type { ExtraTool } from "../core/extra-tool.js";
import type { Falha } from "../core/falhas.js";
import type { PapelAgente, PermissionMode, Tier } from "../core/types.js";
import type { CostSource } from "../providers/types.js";
import type { roteiroPrincipal } from "./demo.js";
import type { ComandoRodado, EstadoEntrega } from "./entrega.js";
import type { Especialista } from "./especialistas.js";
import type { RegistroConversa } from "./registro.js";

/**
 * Contratos entre os módulos de `src/conversa/` (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seção 2). Só tipos e valores
 * pequenos: este arquivo não importa nenhuma classe daqui. Várias tarefas compilam contra ele ao mesmo tempo, então
 * ninguém muda um campo sozinho.
 */

// ---------------------------------------------------------------- níveis

export const NIVEIS = ["baixo", "medio", "alto", "extra", "maximo"] as const;
export type Nivel = (typeof NIVEIS)[number];

/** o que um especialista faz; cada nível libera alguns grupos para o Chefe chamar sozinho */
export const GRUPOS = ["ler", "construir", "revisar", "planejar"] as const;
export type GrupoEspecialista = (typeof GRUPOS)[number];

export interface RegrasDoNivel {
  id: Nivel;
  nome: string;                 // "Médio"
  paraQue: string;              // uma linha, vai para a tela
  quemFaz: string;
  quemConfere: string;
  delegacoes: number;
  simultaneos: number;
  turnos: number;
  minutos: number;              // tempo ativo
  correcoes: number;
  grupos: readonly GrupoEspecialista[];
  /** nenhuma; um revisor; um revisor com dois focos; dois revisores sem ver um ao outro */
  revisao: "nenhuma" | "um" | "dois-focos" | "dois-revisores";
  contrato: boolean;
  usoReal: boolean;
  plano: boolean;
  ultracode: boolean;
}

/** o que a tela recebe em `project.niveis` */
export interface NivelNaTela extends RegrasDoNivel {
  disponivel: boolean;
  /** por que está bloqueado */
  motivo?: string;
}

// ---------------------------------------------------------------- modelo e motorista

/** Pedido de um motorista de turnos (o anfitrião decide entre demo e modelo real). */
export interface SpecDriver {
  /** nome que aparece no registro (principal ou id do especialista) */
  agente: string;
  papel: PapelAgente | "chefe";
  tier: Tier;
  /** modelo explícito (`fornecedor/modelo`), quando o especialista fixa um ou o usuário escolhe um no chat */
  modelo?: string;
  /** esforço de raciocínio (só vale em modelos que raciocinam) */
  esforco?: Esforco;
  ferramentas: string[];
  /** roteiro do modo demo */
  roteiro: (ctx: Context) => ReturnType<typeof roteiroPrincipal>;
  /** modo demo: este motorista falha (testes do modelo de reserva) */
  demoFalha?: boolean;
  afinidade?: string;
  /** reserva do limite mensal a que este agente pertence (ContaDoMes) */
  reservaMes?: string;
}

export const ESFORCOS = ["minimal", "low", "medium", "high"] as const;
export type Esforco = (typeof ESFORCOS)[number];

/** Modelo e esforço que o usuário escolheu na caixa de texto para o principal (vale da mensagem em diante). */
export interface EscolhaModelo {
  modelo?: string;
  esforco?: Esforco;
}

export interface ModeloEEsforco { modelo: string; esforco: Esforco }
/** quem o app não soube resolver; a tela pede ao usuário, nunca troca em silêncio */
export interface ModeloFaltando { papel: "chefe" | "segundo-revisor"; motivo: string }

// ---------------------------------------------------------------- delegação e ferramentas

/** o que o app viu o agente fazer; é contra isto que a evidência é conferida */
export interface FeitoPeloAgente {
  rodados: ComandoRodado[];
  lidos: { path: string; de: number; ate: number }[];
  capturas: { id: string; url: string; tamanho: string }[];
  /** quantos `rodados` vieram antes da última gravação: esses não provam a mudança */
  rodadosAntesDaUltimaGravacao: number;
}

export interface OpcoesDelegacao {
  /** chamada do app: não gasta delegação nem passa por podeChamar */
  automatico?: boolean;
  /** começa no modelo de reserva (o conselho de hoje) */
  reserva?: boolean;
  /** troca o modelo do arquivo (segundo revisor, reforço) */
  modelo?: ModeloEEsforco;
  /** ferramenta que encerra no lugar de `entregar` (relatar_revisao, decisão do conferente) */
  encerrarCom?: Tool;
  /** reserva do mês já feita para ele (a do revisor, seção 5.6): usa esta em vez de abrir outra */
  reservaMes?: string;
  /** é uma parte do plano do Máximo: quem conta as tentativas e as falhas dela é o condutor */
  doPlano?: boolean;
}

export interface ResultadoDelegacao {
  id: string;                    // nó do registro
  agente: string;
  texto: string;                 // o que volta ao Chefe
  estado: EstadoEntrega;
  modelo: string;
  custoUsd: number;
  turnos: number;
  arquivos: string[];
  feito: FeitoPeloAgente;
  /** argumentos crus de `encerrarCom`; quem chamou valida */
  relato?: Record<string, unknown>;
  parou?: "usuario" | "turnos" | "tempo" | "mes";
}

/** conjunto montado para um agente. `tools` é a mesma lista que o laço usa: acrescentar nela liga uma ferramenta no meio */
export interface ConjuntoDeFerramentas {
  tools: Tool[];
  /** undefined = o nome não é deste conjunto */
  exec(c: ToolCall, sig?: AbortSignal): Promise<string | ToolOutput | undefined>;
  feito: FeitoPeloAgente;
}

export interface FerramentaDaConversa {
  tool: Tool;
  /** grava, ou pode gravar: marca o trabalho como mudado e a revisão como vencida */
  grava?: boolean;
  run(args: Record<string, unknown>, ctx: CtxFerramenta): Promise<string | ToolOutput>;
}

export interface CtxFerramenta {
  dir: string;
  ws: Workspace;
  signal?: AbortSignal;
  quem: string;
  modo: PermissionMode;
  /** domínios que o usuário escreveu ou que vieram de web_buscar neste trabalho */
  dominios: Set<string>;
  /** o modelo deste agente lê imagem? sem isso, a ferramenta devolve só texto */
  veImagem: boolean;
}

// ---------------------------------------------------------------- trabalho salvo e recibo

export type EstadoTrabalho =
  | "rodando" | "esperando_resposta" | "esperando_limite" | "esperando_plano" | "parado" | "concluido" | "nao_concluido";
export type EtapaTrabalho =
  | "fazer" | "entender" | "planejar" | "criticar" | "aprovar" | "desenhar" | "construir" | "conferir" | "corrigir" | "entregar";
export type LimiteBatido = "turnos" | "tempo" | "correcoes" | "delegacoes" | "mes";

export interface ContadoresDoTrabalho {
  turnos: number;
  delegacoes: number;
  correcoes: number;
  tempoAtivoMs: number;
  custoUsd: number;
  /** começa em 1; cada "Continuar" num limite soma 1 e multiplica turnos, minutos, delegações e correções do nível */
  cotas: number;
}

/** MsgCtx sem Map nem Set */
export interface ContextoSalvo {
  pedido: string;
  porTarefa: [string, number][];
  devolucoes: [string, number][];
  recusados: string[];
  chamadosComArroba: [string, number][];
  escreveu: boolean;
  revisado: boolean;
  houveRevisao: boolean;
  revisaoParcial?: boolean;
  semRevisao?: string;
  ficouSemRevisao?: boolean;
  /** resultado dos testes antes da primeira gravação; ausente = não deu para saber o que já falhava */
  testesDeAntes?: ResultadoDeTeste[];
  /** domínios que web_ler pode abrir sem perguntar (seção 5.10) */
  dominios: string[];
  /** uma delegação foi recusada por falta de cota */
  faltouDelegacao?: boolean;
  negados?: string[];
  /** avisos que o Chefe ainda não leu */
  avisos: string[];
}

export interface ResultadoDeTeste {
  comando: string;
  situacao: "passou" | "falhou" | "nao-rodou";
  /** nomes ou linhas de falha normalizados e ordenados: compara antes e depois */
  assinatura: string[];
}

export interface TrabalhoSalvo {
  id: string;
  projeto: string;
  versao: 1;
  mensagens: string[];          // ids das mensagens do usuário
  raiz: string;                 // nó do registro da última execução
  nivel: Nivel;
  soNesta: boolean;
  estado: EstadoTrabalho;
  motivo?: string;
  limite?: LimiteBatido;
  /** cartão que espera resposta */
  cartao?: CartaoConversa;
  etapa: EtapaTrabalho;
  foto?: string;                // id do snapshot
  /** sha256 do diff desde a foto, gravado ao parar e ao fim de cada turno que gravou */
  diffHash?: string;
  /** o app fechou com ele rodando: posto por `recuperar`, tirado ao continuar */
  interrompido?: boolean;
  /** retomado depois de o app fechar no meio, com a pasta diferente da última vez que ele olhou: o recibo avisa */
  pastaIncerta?: boolean;
  contadores: ContadoresDoTrabalho;
  ctx: ContextoSalvo;
  simplificar?: boolean;
  /** a pessoa mandou entregar como está: o que ficou em aberto não é mais oferecido para consertar */
  entregue?: true;
  /** os arquivos do diff quando a última execução acabou: o que mudar depois não é deste trabalho. Ausente = não se sabe, ou são demais */
  mudados?: string[];
  /** arquivos mudados antes de uma espera em que a pasta foi mexida: ficaram fora da foto nova */
  fezAntes?: string[];
  /** a foto que ainda mostra o que está em `fezAntes`: por ela se vê como esses arquivos estão agora */
  fotoDeAntes?: string;
  /** arquivo gravado → hash de como era antes, vazio se não existia, "?" se não se sabe: o que o diff não vê (.gitignore) é achado por aqui */
  gravados?: Record<string, string>;
  /** Extra: o que já tinha mudado quando o contrato foi registrado */
  antesDoContrato?: string[];
  contrato?: Contrato;
  plano?: PlanoMaximo;
  /** só no Máximo: onde o plano está, para reabrir o app no segundo marco não voltar ao primeiro */
  andamento?: AndamentoDoPlano;
  revisoes: ResultadoRevisao[];
  ultracode?: EstadoUltracode;
  recibo?: Recibo;
  criado: number;
  atualizado: number;
}

export interface RepositorioTrabalhos {
  salvar(t: TrabalhoSalvo): void;
  ler(projeto: string, id: string): TrabalhoSalvo | undefined;
  listar(projeto: string, limite?: number): TrabalhoSalvo[];
  /** ao abrir o app: o que estava `rodando` vira `parado`; devolve os que ainda esperam algo */
  recuperar(projeto: string): TrabalhoSalvo[];
  removerProjeto(projeto: string): void;
}

export const ACOES_TRABALHO = ["continuar", "entregar", "parar", "simplificar", "subir-nivel", "revisar-diff", "mudar-contrato"] as const;
export type AcaoTrabalho = (typeof ACOES_TRABALHO)[number];

export type SituacaoItem =
  | "conferido por comando" | "conferido na tela" | "revisado"
  | "não conferido" | "não revisado" | "não concluído" | "já falhava antes";
export interface ItemRecibo { texto: string; situacao: SituacaoItem; detalhe?: string }

export interface Recibo {
  trabalho: string;
  nivel: Nivel;
  estado: "concluido" | "nao_concluido" | "parado";
  motivo?: string;
  agentes: { agente: string; nome: string; modelo: string; custoUsd: number; turnos: number }[];
  custoUsd: number;
  tempoAtivoMs: number;
  arquivos: number;
  itens: ItemRecibo[];
  /** só com `concluido`: terminou, e uma parte do pedido não foi feita (algo que a pessoa não liberou, item da lista que falhou) */
  emParte?: true;
  /** sem itens: por que não havia o que conferir, em frase para a tela */
  semItens?: string;
  simulado?: boolean;
}

// ---------------------------------------------------------------- revisão, contrato e plano

export type Gravidade = "grave" | "importante" | "menor";

export interface AchadoRevisao {
  id: string;                    // "A1", "B2": dado pelo app, não pelo modelo
  revisor: string;               // id do especialista
  gravidade: Gravidade;
  confianca: "alta" | "media" | "baixa";
  arquivo: string;
  linha?: number;
  problema: string;
  como_reproduzir: string;
  sugestao?: string;
}

export type FocoRevisao = "tudo" | "contrato-e-logica" | "seguranca-e-dados" | "tela" | "correcao";
export interface RespostaAoAchado { id: string; decisao: "aceito" | "recusado"; motivo: string }
export interface DecisaoDoConferente { id: string; vale: boolean; motivo: string }

export interface ResultadoRevisao {
  passada: 1 | 2;
  /** no Máximo, o marco que ele leu */
  marco?: number;
  foco: FocoRevisao;
  revisor: string;
  modelo: string;
  estado: "ok" | "parcial" | "falhou";
  /** por que não valeu, quando falhou */
  motivo?: string;
  achados: AchadoRevisao[];
  /** o que ele disse que não conferiu */
  naoConferido: string[];
  respostas: RespostaAoAchado[];
  conferente: DecisaoDoConferente[];
}

export type ProvaContrato =
  | { tipo: "comando"; comando: string }
  | { tipo: "tela"; url?: string; passos: string }
  | { tipo: "manual"; como: string };     // ex.: só a placa confirma

export interface ItemContrato {
  id: string;                    // "C1"
  comportamento: string;
  prova: ProvaContrato;
  /** no Máximo, o marco em que ele já funciona; ausente = desde o primeiro */
  marco?: number;
  situacao?: SituacaoItem;
  detalhe?: string;
}

export interface Contrato {
  versao: number;
  itens: ItemContrato[];         // 3 a 10
  fora: string[];
  equipe: { agente: string; motivo: string }[];
}

export interface EspecialistaNoPlano {
  id: string;
  nome: string;
  grupo: GrupoEspecialista;
  serve: boolean;
  tarefa?: string;               // obrigatória quando serve
  motivo: string;                // por que serve, ou por que não
  /** o Chefe não explicou nem na segunda vez: o motivo é do app, e o cartão diz */
  semMotivo?: boolean;
  marcado: boolean;              // começa igual a `serve`; o usuário muda
  /** quem revisa entra de qualquer jeito, marcado ou não */
  sempre?: true;
}

export interface PartePlano {
  id: string;                    // "P1"
  titulo: string;
  autor: string;                 // "chefe" ou id do especialista
  arquivos: string[];            // padrões de gravação
  interface?: string;            // obrigatória quando outra parte depende dela
  teste: string;
  depende: string[];
  marco: number;
}

export interface PlanoMaximo {
  versao: number;
  resumo: string;
  contrato: Contrato;
  marcos: { n: number; titulo: string; funciona: string }[];   // 1 a 3
  partes: PartePlano[];
  /** TODOS os especialistas instalados, na ordem do grupo, cada um com o motivo dado pelo Chefe */
  equipe: EspecialistaNoPlano[];
  estimativa: { usdDe: number; usdAte: number };               // calculada pelo app, não pelo modelo
  critica?: { achados: AchadoRevisao[]; respostas: RespostaAoAchado[]; semCritico?: string };
  aprovacao?: { em: number; marcados: string[]; nota?: string };
}

export interface MudouFora {
  /** não existiam antes do trabalho: dá para apagar */
  criados: string[];
  mudados: string[];
}

export interface AndamentoDoPlano {
  /** leitores já chamados em `entender` */
  leitores: number;
  /** uma recusa já pediu o motivo de cada especialista: da próxima vez o app completa */
  pediuMotivos: boolean;
  marco: number;
  /** partes entregues com o teste delas passando */
  prontas: string[];
  /** quem já entregou em `desenhar` */
  desenhos: string[];
  /** uma linha por falha: id da parte, ou do especialista em `desenhar` */
  falhas: string[];
  /** mudou fora das pastas de plano antes do ok: o Chefe pode mexer nisto, para desfazer */
  desfazer: MudouFora;
  /** mudou fora antes do ok, e o usuário respondeu sobre isso: não segura mais o cartão */
  aceitos: string[];
  /** a pasta quando o plano começou, se já havia trabalho nela, ou quando o marco atual começou; ausente = `TrabalhoSalvo.foto` */
  foto?: string;
  /** quantas revisões vieram antes do marco atual */
  revisoes: number;
  /** o contrato do último cartão que o usuário viu e pediu para mudar */
  contratoVisto?: Contrato;
}

// ---------------------------------------------------------------- capacidades de fora do núcleo

export interface PassoNaTela { acao: "clicar" | "digitar" | "tecla" | "rolar" | "esperar" | "voltar" | "recarregar"; alvo?: string; texto?: string; ms?: number }

export interface PedidoCaptura {
  url: string;                   // http://localhost:porta/... , ou https público
  largura: number; altura: number;
  paginaInteira?: boolean;       // em partes, até MAX_PARTES (captura.cjs)
  tema?: "claro" | "escuro";     // prefers-color-scheme da página; sem ele, o da máquina
  /** só em endereço local; até 10 */
  passos?: PassoNaTela[];
}

export interface CapturaFeita {
  url: string;                   // onde parou
  titulo: string;
  alturaTotal: number;
  partes: { n: number; png: string }[];     // base64
  erros: string[];               // erros de console e de carregamento, até 20
  /** passo que não achou o alvo; os seguintes não rodaram */
  passoQueFalhou?: { n: number; motivo: string };
}

export interface ExtracaoSite {
  url: string;
  titulo: string;
  fontes: { familia: string; pesos: string[]; usos: number }[];
  escala: { px: number; alturaLinha: string; peso: string; usos: number }[];
  cores: { cor: string; papel: "texto" | "fundo" | "borda"; usos: number }[];
  espacos: { px: number; usos: number }[];
  raios: { px: string; usos: number }[];
  sombras: { valor: string; usos: number }[];
  variaveis: Record<string, string>;         // variáveis CSS da raiz, até 200
  animacoes: { nome: string; duracao: string; curva: string; alvo: string }[];
  bibliotecas: string[];
  larguraConteudo: number;
}

export interface PixelsImagem {
  larguraOriginal: number; alturaOriginal: number;
  largura: number; altura: number;           // depois de reduzir para no máximo 1.600 px de lado
  rgba: Uint8Array;                          // largura × altura × 4
}

/** O que só o app desktop sabe fazer. Sem ele, as ferramentas não aparecem e o recibo diz "tela não conferida". */
export interface CapacidadesDesktop {
  capturar(p: PedidoCaptura, sig?: AbortSignal): Promise<CapturaFeita>;
  extrairSite(url: string, sig?: AbortSignal): Promise<ExtracaoSite>;
  pixels(i: { mime: string; base64: string }, sig?: AbortSignal): Promise<PixelsImagem>;
}

export interface ResultadoBusca { titulo: string; url: string; trecho: string }

/** A chave nunca passa por aqui: `buscar` já vem fechada sobre ela. */
export interface CapacidadesWeb {
  /** ausente sem chave da OpenRouter: web_buscar não aparece */
  buscar?(consulta: string, o: { maximo: number; signal?: AbortSignal }): Promise<{ resultados: ResultadoBusca[]; custoUsd: number }>;
  ler(url: string, sig?: AbortSignal): Promise<{ url: string; titulo: string; texto: string; cortado: boolean }>;
}

export interface SkillInfo {
  nome: string;
  descricao: string;
  origem: "armes" | "ecc" | "usuario" | "externa";
  /** arquivos de apoio, caminhos relativos à pasta da skill */
  arquivos: string[];
  licenca?: string; autor?: string; commit?: string;
  /** do manifesto: vai junto do texto e vale acima dele */
  aviso?: string;
}

export interface CatalogoSkills {
  indice(): { name: string; description: string }[];
  carregar(nome: string, arquivo?: string): string;
  info?(nome: string): SkillInfo | undefined;
}

// ---------------------------------------------------------------- MCP e ultracode

export interface FerramentaMcp { nome: string; descricao: string; esquema?: unknown; soLeitura: boolean }

export interface ServidorMcp {
  id: string; nome: string; descricao: string;
  para: string[];                // ids de especialistas, ou "chefe"; diz o mesmo que o `mcp` de cada especialista
  autor: string; repo: string; licenca: string;
  versao: string;                // fixa; nada de "latest"
  comando: string[];             // [programa, ...args], sem shell
  variaveis: string[];           // NOMES das variáveis que ele precisa; nunca valores
  ferramentas: FerramentaMcp[];  // as esperadas nesta versão, mostradas antes de rodar
}

export type EstadoMcp = "desligado" | "ligando" | "ligado" | "mudou" | "falta-variavel" | "falta-node" | "erro";
export interface SituacaoMcp { servidor: ServidorMcp; estado: EstadoMcp; detalhe?: string; liberadas: string[] }

export interface CartaoMcp {
  servidor: string; nome: string; motivo: string;
  comando: string; origem: string;                    // o que vai rodar, e de quem é
  ferramentas: { nome: string; descricao: string; soLeitura: boolean; nova?: boolean }[];
}

export interface McpDoChat {
  listar(): SituacaoMcp[];
  cartao(id: string, motivo: string): CartaoMcp | { erro: string };
  /** só depois do ok do usuário; liga, confere a lista real e devolve a situação */
  aprovar(id: string, liberadas: string[]): Promise<SituacaoMcp>;
  desligar(id: string): void;
  /** ferramentas `mcp__servidor__ferramenta` dos servidores ligados que servem a `quem` (id do especialista ou "chefe") */
  ferramentas(quem: string): Promise<ExtraTool[]>;
  /** encerra os servidores e espera; a próxima chamada liga de novo, sem perguntar o que já foi aprovado */
  fechar(): Promise<void>;
}

export interface ItemUltracode {
  id: string;
  alvo: string;
  instrucao: string;
  estado: "falta" | "feito" | "falhou";
  resultado?: string;
  motivo?: string;
  custoUsd?: number;
  /** agentes já gastos com ele: é o que se compara com os 25 de cada ok, também depois de reabrir o app */
  tentativas?: number;
}

export interface EstadoUltracode {
  criterio: string;              // o que é um item pronto
  itens: ItemUltracode[];        // até 50
  fase: "piloto" | "esperando-ok" | "ondas" | "fim" | "parado";
  aprovados: number;             // quantos agentes o usuário já liberou (25 por ok)
}

export interface CartaoUltracode { total: number; feitos: number; falharam: number; custoPiloto: number; projecaoUsd: number; proximos: number }

// ---------------------------------------------------------------- cartões, mensagens e anfitrião

/** Cartão aberto no chat. */
export interface CartaoConversa {
  id: string;
  q: string;
  opts: string[];
  recomendada?: string;
  kind: "question" | "permission" | "limite" | "plano" | "mcp" | "ultracode";
  livre?: boolean;
  texto: string;
  limite?: { qual: LimiteBatido; uso: string; subirPara?: Nivel };
  /** opção → uma linha do que ela faz (o `explica` de cada ação) */
  explica?: Record<string, string>;
  /** sem resposta neste tempo, em minutos, vale "não" */
  prazoMin?: number;
  plano?: PlanoMaximo;
  mcp?: CartaoMcp;
  ultracode?: CartaoUltracode;
}

/** O especialista que fala numa mensagem: a tela mostra o nome e o rosto do papel dele. */
export interface AutorConversa {
  nome: string;
  papel: PapelAgente;
}

/** Botão de uma mensagem. `precisaDeSaldo`: a tela mostra desligado enquanto o mês estiver no limite. */
export interface BotaoTrabalho {
  acao: AcaoTrabalho;
  rotulo: string;
  precisaDeSaldo?: boolean;
  /** o que ela faz e, quando se sabe, o que gasta: uma linha */
  explica?: string;
}

export interface MensagemConversa {
  id: string;
  from: "me" | "ai";
  t: string;
  system?: boolean;
  queued?: boolean;
  discarded?: boolean;
  /** escrita na caixa com um cartão aberto: foi usada como a resposta dele */
  entendida?: "pergunta" | "plano";
  anexos?: string[];
  quem?: AutorConversa;
  ask?: CartaoConversa;
  /** nas mensagens do usuário: com que nível foi enviada */
  nivel?: Nivel;
  soNesta?: boolean;
  /** na resposta final: o trabalho a que pertence */
  trabalho?: string;
  recibo?: Recibo;
  /** parou por erro: a tela mostra o cartão da falha no lugar do texto */
  falha?: Falha;
  /** a mensagem que mostra o contrato */
  contrato?: Contrato;
  acoes?: BotaoTrabalho[];
}

export interface HostConversa {
  projeto: string;
  dir(): string;
  nomeChefe(): string;
  modoPermissao(): PermissionMode;
  nivel(): Nivel;
  /** revisão em conselho no nível Forte ([MEDIR]) */
  conselho(): boolean;
  memoria(): string | undefined;
  driver(spec: SpecDriver): TurnDriver;
  especialistas(): Especialista[];
  /** índice de um agente: id do especialista ou "chefe"; ausente = tudo */
  skills(para?: string): CatalogoSkills;
  snapshot(label: string): Promise<string | undefined>;
  diff(snapshot: string): Promise<string | undefined>;
  /** um comando do agente foi liberado e vai rodar na pasta do projeto */
  antesDoComando?(comando: string): void;
  comandosDeTeste(): string[];
  /** teto em US$ do agente principal por trabalho; ausente = sem teto (vale o limite do mês) */
  limiteUsd?(): number;
  /** motivo para não começar nada novo (teto de gasto do projeto), ou `undefined` */
  tetoAtingido?(): string | undefined;
  registro: RegistroConversa;
  audit?: AuditLog;
  askTimeoutMs?: number;
  /** grava e mostra uma mensagem no chat */
  mensagem(m: MensagemConversa): void;
  /** fecha o cartão: `escolha` vira o "Você escolheu", `nota` vai no texto da mensagem, `texto` é a resposta escrita pelo usuário */
  fecharCartao(id: string, escolha: string, nota?: string, texto?: string): void;
  /** evento só para a tela (ferramenta, narração, texto ao vivo, equipe, estado) */
  evento(e: Record<string, unknown> & { type: string }): void;
  /** custo de um agente (medição do projeto, não a conta do mês); `fonte` ausente = modo demo */
  custo(c: { agente: string; papel: string; modelo: string; input: number; output: number; custoUsd: number; turnos: number; cacheRead?: number; cacheWrite?: number; fonte?: CostSource }): void;
  /** a conversa terminou uma mensagem (o anfitrião atualiza o projeto) */
  terminou?(): void;
  /** ausente = sem limite (testes) */
  mes?: ContaDoMes;
  preco?(modelo: string): PrecoPorMilhao | undefined;
  /** ausente = sim */
  veImagem?(modelo: string): boolean;
  /** ausente = memória */
  trabalhos?: RepositorioTrabalhos;
  /** ausente = o nível medium, como hoje */
  modeloDoChefe?(): ModeloEEsforco | ModeloFaltando;
  segundoRevisor?(): { ligado: boolean; modelo?: ModeloEEsforco; falta?: ModeloFaltando };
  desktop?: CapacidadesDesktop;
  web?: CapacidadesWeb;
  mcpChat?: McpDoChat;
  /** ferramentas a mais do agente principal (as do Armes, nas conversas fora de projeto) */
  extras?(): ExtraTool[];
  /** pasta com os textos do Chefe (agentes/_chefe) */
  textosDoChefe?: string;
  /** rodar os testes antes da primeira gravação, para saber o que já falhava (seção 5.1, item 4) */
  compararTestes?: boolean;
  /** o usuário já liberou estes comandos de conferência neste projeto? a impressão muda com o comando ou com o script dele */
  conferenciaLiberada?(impressao: string): boolean;
  liberarConferencia?(impressao: string): void;
  /** banco onde os processos em segundo plano ficam anotados, para achar os que sobraram de uma queda; ausente = sem anotar */
  bancoDeProcessos?: DatabaseSync;
  /** relógio, para teste */
  agora?(): number;
}

// ---------------------------------------------------------------- estado em memória

export const DEVOLVER = "Devolver ao chefe";

export interface Tarefa {
  texto: string;
  estado: "falta" | "andamento" | "feito";
}

export interface AgenteAtivo {
  id: string;
  agente: string;
  nome: string;
  papel: PapelAgente;
  estado: "working" | "waiting" | "done" | "error";
  tarefa: string;
  custoUsd: number;
  ctrl: AbortController;
}

export interface Mensagem {
  id: string;
  texto: string;
  /** id do cartão respondido: continua o trabalho que fez a pergunta */
  continua?: string;
  imagens?: ImageContent[];
  anexos?: string[];
  /** nível desta mensagem; ausente = o do projeto */
  nivel?: Nivel;
  soNesta?: boolean;
  ultracode?: boolean;
}

export interface MsgCtx {
  id: string;
  raiz: string;
  pedido: string;
  delegacoes: number;
  porTarefa: Map<string, number>;
  custoEspecialistas: number;
  /** o Revisor já olhou depois da última gravação */
  revisado: boolean;
  escreveu: boolean;
  devolucoes: Map<string, number>;
  /** o que mudou desde a foto quando as conferências rodaram por inteiro (diferente do atual = falta conferir) */
  conferido?: string;
  /** o que a última conferência deixou em aberto: vai para o usuário no fim */
  pendencias: string[];
  /** comandos de teste que o usuário negou ou a política bloqueou: não pede de novo */
  recusados: Set<string>;
  /** um Revisor terminou ao menos uma vez neste trabalho */
  houveRevisao: boolean;
  revisaoParcial?: boolean;
  /** por que a revisão obrigatória não aconteceu */
  semRevisao?: string;
  /** o que foi feito antes de uma pergunta ficou fora da foto nova, sem revisão */
  ficouSemRevisao?: boolean;
  trabalho?: TrabalhoSalvo;
  /** as do nível fixado quando o trabalho começou */
  regras?: RegrasDoNivel;
  /** id citado pelo usuário com @ → vezes que já foi chamado */
  chamadosComArroba?: Map<string, number>;
  /** reserva do mês do Chefe */
  reservaMes?: string;
  /** reserva do mês guardada para a revisão, antes da primeira gravação */
  reservaRevisao?: string;
  /** domínios que web_ler pode abrir sem perguntar */
  dominios?: Set<string>;
  /** uma delegação foi recusada por falta de cota */
  faltouDelegacao?: boolean;
  /** o que a pessoa não liberou num cartão e não rodou depois */
  negados?: Set<string>;
  /** o tempo ativo do nível acabou? Vale também para os especialistas */
  tempoEsgotado?(): boolean;
  /** avisos do app para o próximo turno do Chefe (opção `dynamic` do laço) */
  avisos?: string[];
}

export function novoCtx(id: string, raiz: string, pedido: string): MsgCtx {
  return { id, raiz, pedido, delegacoes: 0, porTarefa: new Map(), custoEspecialistas: 0, revisado: false, escreveu: false, devolucoes: new Map(), pendencias: [], recusados: new Set(), houveRevisao: false };
}

export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
export const textOfMsg = (m: Message): string =>
  typeof m.content === "string" ? m.content : (m.content as { type: string; text?: string }[]).map((c) => (c.type === "text" ? (c.text ?? "") : "")).join("");
