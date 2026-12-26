import { createHash, randomUUID } from "node:crypto";
import type { ImageContent, Message } from "@earendil-works/pi-ai";
import { runAgentLoop, type ToolOutput, type TurnUsage } from "../agent/loop.js";
import { matchWritePath } from "../agent/permissions.js";
import type { Workspace } from "../agent/tools.js";
import { estimarAgente, estimarTurno, LimiteMensalError, PRECO_PADRAO } from "../core/conta-mes.js";
import { explicarFalha, mensagemDeFalha } from "../core/falhas.js";
import { tocouSeguranca } from "../core/loop/seguranca.js";
import { toolOutcome } from "../core/tool-events.js";
import { Cartoes, OPCOES_MCP, OPCOES_PLANO, OPCOES_ULTRACODE, type Nucleo, type RespostaAoPlano } from "./cartoes.js";
import {
  andamentoDe,
  antesDoOk,
  aplicarAprovacao,
  areasDasPartes,
  esperaCritico,
  instrucaoDaEtapa,
  mudouForaDoPlano,
  ondasDePartes,
  partesQueFaltam,
  pedidoDeParte,
  podeDelegar,
  podeGravar,
  podeRodar,
  proporPlano,
  proximaEtapa,
  quemFaz,
  type CustoDoAgente,
  type EspecialistaInstalado,
  type EventoDoPlano,
} from "./condutor.js";
import { bashSoLe, Conferencia, emAberto, foraDoDiff, hashDoArquivo, pedeRevisao, type Conferido } from "./conferencia.js";
import { aplicarUsoReal, ferramentaContrato, jaVale, marcoQueVale, semConferir } from "./contrato.js";
import { Delegacao, ehLocal } from "./delegacao.js";
import { roteiroPrincipal } from "./demo.js";
import { TOOL_DELEGAR } from "./entrega.js";
import { citadosComArroba, Equipe } from "./equipe.js";
import { aPartirDePadrao, grupoPadrao, modeloExplicito, type Especialista } from "./especialistas.js";
import { eventoFerramenta, fraseDeAndamento, resumoDoTrabalho, resumoFerramenta, textoAoVivo, traduzirParada } from "./eventos.js";
import { TOOL_LISTA_DE_ITENS, TOOL_PROPOR_PLANO } from "./ferramentas/descricoes.js";
import { dominioDe, gastoDaBusca } from "./ferramentas/web.js";
import { CaixaDeFerramentas, especialistaIndisponivel, TOOL_PERGUNTAR, TOOL_TAREFAS, workspace } from "./ferramentas.js";
import { estimarTokens, podarHistorico, precisaResumir, resumirHistorico, trocarImagensAntigas } from "./historico.js";
import { ferramentaPedirMcp } from "./mcp.js";
import { nivelAcima, podeChamar, TABELA_NIVEIS, TETOS } from "./niveis.js";
import { blocoDeEstado, dia, impressaoDoPrefixo, lerPrefixo, preencherPrefixo, promptDoChefe, ramoDoGit, textoDoNivel, textoDoResumo, valoresDoPrefixo, type Estado, type PrefixoSalvo, type ValoresDoPrefixo } from "./prompt.js";
import { comRevisao, faltouParte, montarRecibo, textoDoRecibo } from "./recibo.js";
import { AVISO_DA_REVISAO, cobrancaDeResposta, faltaReler, faltaResponder, ferramentaResponderRevisao, foiPorSaldo, gravesAbertos, guardarEmScratch, Revisao, CRITICO, REVISOR, REVISOR_DE_FLUXO, REVISOR_DE_SEGURANCA, semDesempate, SO_O_APP_CHAMA, textoDaRevisao, textoDoDesempate } from "./revisao.js";
import { areaSensivel, arquivosDoDiff, compararTestes, soTextoEstiloDocs, tocaTela } from "./sinais.js";
import { acoesPossiveis, comCotas, doSalvo, limitesBatidos, paraSalvar, PAROU_MES, PAROU_TEMPO, Relogio, RepositorioMemoria, SUBIU } from "./trabalho.js";
import { lerLista, Ultracode, type RodarItem } from "./ultracode.js";
import { clip, DEVOLVER, novoCtx, type AcaoTrabalho, type AutorConversa, type BotaoTrabalho, type CartaoConversa, type EscolhaModelo, type EtapaTrabalho, type FeitoPeloAgente, type FerramentaDaConversa, type FocoRevisao, type HostConversa, type LimiteBatido, type Mensagem, type MensagemConversa, type ModeloEEsforco, type MsgCtx, type Nivel, type Recibo, type RepositorioTrabalhos, type ResultadoDeTeste, type ResultadoRevisao, type TrabalhoSalvo } from "./tipos.js";

// quem está fora da pasta importa daqui; dentro dela, cada módulo importa do dono
export { diffNasAreas, portoesDoDiff } from "./conferencia.js";
export { areasSeCruzam } from "./delegacao.js";
export { podarHistorico } from "./historico.js";
export { driverComReserva } from "./modelos.js";
export { TETOS } from "./niveis.js";
export { DEVOLVER, ESFORCOS } from "./tipos.js";
export type { AutorConversa, CartaoConversa, CatalogoSkills, EscolhaModelo, Esforco, HostConversa, SpecDriver } from "./tipos.js";

/**
 * Chat simples do projeto (docs/PLANO-VERSAO-SIMPLES.md): um agente principal com as ferramentas de arquivo, bash,
 * perguntar, lista de tarefas, skills, MCP e `delegar`. Os especialistas começam com contexto limpo, gravam só nas
 * áreas deles, encerram com `entregar` (conferido pelo código) e não delegam de novo.
 *
 * Cada pedido é um trabalho (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seções 5.1 e 5.2): roda com as regras do nível fixado no
 * começo, é salvo a cada turno e para direito em cada limite, com a conferência feita e um cartão para o usuário decidir.
 */

/** Mensagem à espera de rodar. */
interface NaFila extends Mensagem {
  /** trabalho que ela continua: a resposta de uma pergunta ou um botão */
  trabalho?: string;
  /** só o que a pessoa digitou, quando o texto traz também palavras do modelo (a pergunta e as opções de um cartão) */
  escrito?: string;
  /** o que aparece no chat, quando o texto leva também palavras do app */
  fala?: string;
  /** escrita na caixa com um cartão aberto: foi usada como a resposta dele */
  entendida?: "pergunta" | "plano";
  /** veio de um botão: é um aviso do app ao Chefe, e não aparece no chat como fala da pessoa */
  interna?: boolean;
  /** o Chefe recebe o diff junto (subiu de nível) */
  comDiff?: boolean;
  /** o usuário acabou de aprovar o plano deste trabalho */
  aprovou?: boolean;
  /** o trabalho já nasceu com este texto como pedido: ele não entra lá de novo */
  noPedido?: boolean;
  /** o que o Chefe lê junto no primeiro turno do trabalho que ela começa */
  aviso?: string;
}

/** O que a execução em curso sabe do trabalho e ainda não está nos contadores dele. */
interface Execucao {
  t: TrabalhoSalvo;
  ctx: MsgCtx;
  signal: AbortSignal;
  /** ausente fora do laço: só ele conta como tempo ativo */
  relogio?: Relogio;
  /** do trabalho inteiro, antes desta execução */
  custoAntes: number;
  /** do Chefe, nesta execução */
  custo: number;
  /** alguma ferramenta deste turno pode ter mudado a pasta */
  gravou: boolean;
  /** cálculo do `diffHash` em curso */
  hash: Promise<void>;
  /** a pergunta, ou o plano, que ele deixou para o usuário */
  pergunta?: CartaoConversa;
  /** os testes de antes da primeira gravação: quem for gravar espera por eles */
  testesDeAntes?: Promise<void>;
  /** a última falha de teste que voltou ao Chefe */
  ultimaFalha?: string;
  /** ela se repetiu igual: não adianta devolver de novo */
  mesmaFalha?: boolean;
  /** o que o app já mandou revisar nesta execução: cada foco vai uma vez */
  revisou: Set<FocoRevisao>;
  /** a pasta como a revisão a encontrou: a releitura vê só o que mudou depois dela */
  fotoDaRevisao?: string;
  /** a pasta como a última revisão a deixou: igual no fim, um comando rodado depois dela não mudou nada */
  revisadaEm?: string;
  /** a pasta como estava quando alguém usou as telas do contrato; mudou depois, a conferência não vale mais */
  telaEm?: string;
  /** o contrato como está no chat: só vai de novo quando muda */
  contratoVisto: string | undefined;
  /** quantas vezes o app mandou usar as telas neste marco */
  usos: number;
  /** o que o app viu o Chefe fazer nesta execução */
  feito?: FeitoPeloAgente;
  /** o trabalho veio de outro nível com a pasta já mudada: isso não é gravação antes do ok */
  subiu?: boolean;
  /** Máximo: partes que um especialista está fazendo agora */
  partes: Set<string>;
  /** Máximo: a última cobrança para terminar uma etapa. A mesma, de novo, não adianta */
  cobrou?: string;
  /** entre dois marcos: o que impede de começar o próximo */
  parada?: { parou: "mes" | "outro"; motivo: string };
  /** Máximo: por que um grave recusado ficou sem ninguém que decidisse */
  semDecisao?: string;
  /** a lista de muitos itens, andando */
  lista?: Ultracode;
  /** já tentou guardar no mês o dinheiro da revisão */
  guardouRevisao?: boolean;
  /** o Chefe já recebeu o estado desta execução, com o que mudou na pasta por fora */
  avisado?: boolean;
}

/** Como o laço terminou. `parou` ausente = o Chefe encerrou. */
interface Fim {
  resposta: string;
  parou?: "usuario" | "tempo" | "turnos" | "mes" | "outro";
  motivo: string;
  erro?: string;
}

/** O motivo do recibo numa linha: o cartão da falha diz o resto. */
const motivoDoErro = (erro: string) => {
  const f = explicarFalha(erro);
  return `não consegui terminar: ${f.tipo === "outro" ? clip(f.causa, 300) : f.titulo}`;
};

/** Por que uma execução não começa. `mes`: dá para continuar depois, quando houver saldo. */
interface NaoComeca { motivo: string; mes?: boolean }

const hashDoDiff = (patch: string | undefined) => (patch === undefined ? undefined : createHash("sha256").update(patch.trim()).digest("hex"));
const SEM_MUDANCA = hashDoDiff("");
/** `telaEm` de uma pasta sem foto: vale até a próxima gravação */
const SEM_FOTO = "sem foto";

/** acima disto não vale guardar: a lista não caberia no aviso, e ela é regravada a cada execução */
const MAX_ARQUIVOS_DA_PASTA = 500;

/** O pedaço do diff de cada arquivo, em hash: comparado com o de depois, diz quais mudaram. */
function porArquivo(patch: string): Record<string, string> {
  return Object.fromEntries(patch.split(/^(?=diff --git )/m).flatMap((p) => arquivosDoDiff(p).map((a) => [a, createHash("sha256").update(p.trimEnd()).digest("hex").slice(0, 16)])));
}

/** Domínios dos endereços com http(s) ou www que a pessoa escreveu. Nome solto fica de fora: `README.md` também é um domínio. */
function dominiosEscritos(texto: string): string[] {
  return [...texto.matchAll(/(?:https?:\/\/|\bwww\.)[^\s<>"'`()[\]{},;]+/gi)].flatMap(([bruto]) => {
    const url = /^http/i.test(bruto) ? bruto : `https://${bruto}`;
    return URL.canParse(url) ? [dominioDe(url)] : [];
  });
}

const AVISO_SIMPLIFICAR =
  "[Armes, simplificar] O usuário pediu para terminar mais simples. Feche com o que já está feito: sem novas delegações, sem novas correções e sem revisão. Deixe a pasta num estado que funciona e responda dizendo o que ficou pronto e o que ficou de fora.";

/** ordem em que o cartão cita os limites */
const LIMITES_DO_CARTAO: readonly LimiteBatido[] = ["tempo", "turnos", "correcoes", "delegacoes"];

/** Pedido de mudança no contrato, no meio do trabalho ou depois dele. */
const MUDAR_CONTRATO = "[Armes, mudar o contrato]";
/** em `ctx.devolucoes`: o Chefe recebeu o pedido do usuário e ainda não mandou a versão nova */
const CONTRATO_A_PEDIDO = "contrato a pedido";
/** em `ctx.devolucoes`: a pessoa marcou "Muitos itens iguais" na mensagem que abriu o trabalho */
const MUITOS_ITENS = "muitos itens";
/** em `ctx.devolucoes`: o Chefe já recebeu o resultado da lista, e ela não volta a andar */
const LISTA_ENTREGUE = "lista entregue";
const AVISO_DA_LISTA =
  "[Armes, muitos itens] O usuário marcou “Muitos itens iguais”: ele quer a mesma leitura feita em cada item de uma lista. Descubra a lista na pasta e mande tudo de uma vez com `lista_de_itens`. Se der menos de 4 itens, ou se o pedido não for esse, siga como de costume.";
const NAO_PRECISA = "erro: neste nível isso não é preciso";
/** começo dos avisos de `instrucaoDaEtapa` */
const ETAPA = "[Armes, etapa:";
const CHEFE = "chefe";

const SEM_VERBA_PARA_REVISAR = "o limite do mês não cobre a revisão";
const FECHOU_NO_MEIO = "o app fechou no meio";
/** quanto o fechamento do app espera a conversa parar e salvar */
const PRAZO_PARA_SUSPENDER = 5000;

const tudoConferido = (r: Recibo) => r.estado === "concluido" && r.itens.every((i) => i.situacao === "conferido por comando" || i.situacao === "conferido na tela" || i.situacao === "revisado");

/** Pedido longo por inteiro nas duas pontas: a resposta dada a uma pergunta entra no fim dele. */
const comecoEFim = (s: string, comeco: number, fim: number) => (s.length > comeco + fim ? `${s.slice(0, comeco)}\n[...]\n${s.slice(-fim)}` : s);

/** O estado de quem espera a resposta de um cartão com a execução já encerrada. */
const estadoDaEspera = (c: CartaoConversa) => (c.kind === "plano" ? "esperando_plano" : "esperando_resposta");

/** Quem parou quer saber o que sobrou. Que parou, o recibo já diz. */
const oQueFicou = (gravou: boolean) => (gravou ? "O que já foi gravado continua na pasta. Dá para desfazer pelo painel Git." : "Nada foi gravado.");

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

const emUmaLinha = (s: string, max = 160) => clip(s.replace(/\s+/g, " ").trim(), max);

/** Tira dos avisos à espera do próximo turno os que começam assim, para quem os entrega agora. */
function tirarAvisos(ctx: MsgCtx, comeco: string): string[] {
  const meus = (ctx.avisos ?? []).filter((a) => a.startsWith(comeco));
  if (meus.length) ctx.avisos = ctx.avisos!.filter((a) => !meus.includes(a));
  return meus;
}

/** As imagens não ficam guardadas com a mensagem: quando ela não roda agora, o Chefe acha o arquivo pelo caminho. */
const imagensDe = (m: { anexos?: string[] }) => (m.anexos?.length ? `\n\nImagens que vieram com a mensagem: ${m.anexos.join(", ")}` : "");

/** O que a pessoa escreveu para abrir o trabalho: as respostas dela entram no fim do pedido, e a mudança no contrato vem dentro de um aviso do app. */
export function pedidoDaPessoa(t: TrabalhoSalvo): string {
  const [pedido] = t.ctx.pedido.split(/\n(?:Resposta à pergunta “|Mudança pedida no plano: |\nImagens que vieram com a mensagem: )/);
  if (!pedido.startsWith("[Armes,")) return pedido;
  const mudar = /^\[Armes, mudar o contrato\][^:\n]*: (.*)/.exec(pedido);
  return mudar ? `Mudar o contrato: ${mudar[1]}` : pedido.replace(/^\[Armes,[^\]]*\]\s*/, "");
}

const GRAVIDADE = { grave: "Grave", importante: "Importante", menor: "Detalhe" } as const;

/** O resultado da revisão que a pessoa pediu pelo botão, para ela ler: aqui ninguém vai responder no lugar dela. */
function revisaoParaPessoa(r: ResultadoRevisao, pedido: string, temBotao: boolean): string {
  if (r.estado === "falhou") return `Não deu para revisar “${pedido}”: ${(r.motivo ?? "a revisão não terminou").replace(/\.$/, "")}.`;
  const achados = r.achados.map((a, i) => `${i + 1}. **${GRAVIDADE[a.gravidade]}**: ${emUmaLinha(a.problema, 600)}\n   Onde: \`${a.arquivo}\`${a.linha ? `, linha ${a.linha}` : ""}. Como acontece: ${emUmaLinha(a.como_reproduzir, 600)}`);
  return [
    `Li o que mudou em “${pedido}” e ${achados.length ? `achei ${plural(achados.length, "problema", "problemas")}:` : "não achei defeito."}`,
    achados.join("\n"),
    r.naoConferido.length ? `Não olhei:\n${r.naoConferido.map((x) => `- ${emUmaLinha(x, 300)}`).join("\n")}` : "",
    r.estado === "parcial" ? "Parei antes do fim: pode haver mais." : "",
    achados.length && !temBotao ? "Para o Chefe consertar, peça na próxima mensagem." : "",
  ].filter(Boolean).join("\n\n");
}

/** O que acabou, em frase para quem não programa. `r`: as regras do nível já com as cotas; `correcoes` são as que ele chegou a fazer. */
const LIMITE_EM_FRASE: Record<LimiteBatido, (r: { turnos: number; minutos: number; correcoes: number; delegacoes: number; resta: string }) => string> = {
  tempo: (r) => `o tempo deste nível acabou (${r.minutos} min)`,
  turnos: (r) => `os ${r.turnos} passos deste nível acabaram`,
  correcoes: (r) => `${r.resta} depois de ${plural(r.correcoes, "tentativa de conserto", "tentativas de conserto")}`,
  delegacoes: (r) => `${plural(r.delegacoes, "pedido de ajuda deste nível acabou", "pedidos de ajuda deste nível acabaram")}, e o Chefe seguiu sozinho`,
  mes: () => "o limite de gasto do mês foi atingido",
};

export class Conversa {
  private ocupado = false;
  private fila: NaFila[] = [];
  /** trabalho rodando agora; os outros estão no repositório */
  private atual?: Execucao;
  private trabalhos: RepositorioTrabalhos;
  /** o conjunto de domínios de cada trabalho aberto é um só: é nele que as ferramentas anotam o que o usuário liberou ou recusou */
  private dominios = new Map<string, Set<string>>();
  /** a execução em curso, até salvar tudo */
  private emCurso?: Promise<void>;
  /** o app está fechando: nada novo começa, e o que está no meio fica interrompido */
  private suspensa = false;
  /** modelo e esforço escolhidos no chat para o principal (padrão: o Chefe das Configurações) */
  private escolha: EscolhaModelo = {};
  private ctrl?: AbortController;
  private filaSnapshot: Promise<unknown> = Promise.resolve();
  private equipe: Equipe;
  private cartoes: Cartoes;
  private caixa: CaixaDeFerramentas;
  private conferencia: Conferencia;
  private delegacao: Delegacao;
  private revisao: Revisao;

  constructor(private h: HostConversa) {
    h.registro.fecharAbertos(h.projeto);
    this.trabalhos = h.trabalhos ?? new RepositorioMemoria(() => this.agora());
    this.equipe = new Equipe(h, () => this.ocupado, () => ({ ...this.naTela(), processos: this.caixa.processos() }));
    this.cartoes = new Cartoes(h, this.equipe, (texto, extra) => this.receber(texto, extra), (id, escolha) => this.escolherNoLimite(id, escolha), (id, r) => this.responderPlano(id, r), (id, escolha) => this.responderLista(id, escolha));
    this.caixa = new CaixaDeFerramentas(h);
    const n: Nucleo = {
      h,
      cartoes: this.cartoes,
      equipe: this.equipe,
      foto: (fn) => this.serializarSnapshot(fn),
      workspace: (signal, quem, o) => this.anotando(workspace(h, this.cartoes, signal, quem, o)),
      caixa: this.caixa,
    };
    this.conferencia = new Conferencia(n);
    this.delegacao = new Delegacao(n);
    this.revisao = new Revisao(n, this.delegacao);
  }

  get estaOcupada() {
    return this.ocupado;
  }

  /** Estado para a tela: tarefas, especialistas ativos e o trabalho em curso. */
  estado() {
    return {
      ocupada: this.ocupado,
      tarefas: this.equipe.tarefas,
      agentes: [...this.equipe.ativos.values()].map((a) => ({ id: a.id, agente: a.agente, nome: a.nome, papel: a.papel, estado: a.estado, tarefa: a.tarefa, custoUsd: a.custoUsd })),
      desligados: [...this.equipe.desligados],
      processos: this.caixa.processos(),
      ...this.naTela(),
    };
  }

  /** O trabalho que a tela acompanha: o que roda ou, com tudo parado, o que espera a resposta do cartão mais novo. */
  private naTela() {
    if (this.atual) return { trabalho: this.retrato(this.atual) };
    const id = [...this.cartoes.abertos.values()].flatMap((c) => c.trabalho ?? []).at(-1);
    const t = id && this.ler(id);
    return t ? { trabalho: resumoDoTrabalho(t) } : {};
  }

  /** Nome e papel dos especialistas, inclusive os desligados (a árvore das delegações mostra os nomes). */
  nomesDosEspecialistas(): Record<string, AutorConversa> {
    return Object.fromEntries(this.h.especialistas().map((e) => [e.id, { nome: e.nome, papel: e.papel }]));
  }

  private agora(): number {
    return this.h.agora?.() ?? Date.now();
  }

  // ---------------------------------------------------------------- entrada

  /**
   * Mensagem do usuário. Ocupada: entra na fila; um especialista em conversa direta esperando recebe como resposta.
   * `nivel` vale para o trabalho que a mensagem começa (`soNesta` só fica anotado: quem muda o projeto é o anfitrião).
   * `ultracode`: ela pede o mesmo para muitos itens, e o Chefe pode mandar uma lista (do Alto para cima).
   */
  enviar(texto: string, extra: { imagens?: ImageContent[]; anexos?: string[]; escolha?: EscolhaModelo; nivel?: Nivel; soNesta?: boolean; ultracode?: boolean } = {}): { ok: true; queued?: boolean; position?: number; resposta?: boolean } {
    return this.receber(texto, extra);
  }

  private receber(texto: string, extra: Parameters<Conversa["enviar"]>[1] & Pick<NaFila, "continua" | "trabalho" | "escrito" | "fala" | "entendida" | "noPedido"> & { id?: string } = {}): ReturnType<Conversa["enviar"]> {
    if (extra.escolha) this.escolha = { ...extra.escolha };
    const direta = extra.continua ? undefined : [...this.cartoes.abertos.entries()].find(([, c]) => c.tipo === "especialista");
    if (direta) {
      const [id, c] = direta;
      this.h.mensagem({ id: randomUUID(), from: "me", t: texto, ...(extra.anexos?.length ? { anexos: extra.anexos } : {}) });
      this.cartoes.abertos.delete(id);
      this.liberarDominios(texto);
      this.h.fecharCartao(id, "resposta no chat");
      // a resposta de um especialista é só texto: a imagem vai pelo caminho
      c.resolver({ escolha: "", texto: texto + imagensDe(extra) });
      return { ok: true, resposta: true };
    }
    const noCartao = this.respostaEscrita(texto, extra);
    if (noCartao) return noCartao;
    const m: NaFila = {
      id: extra.id ?? randomUUID(),
      texto,
      ...(extra.imagens?.length ? { imagens: extra.imagens } : {}),
      ...(extra.anexos?.length ? { anexos: extra.anexos } : {}),
      ...(extra.ultracode ? { ultracode: true } : {}),
      // resposta continua no nível do trabalho dela; mensagem nova fica com o nível de quando foi enviada, mesmo na fila
      ...(extra.trabalho
        ? { trabalho: extra.trabalho, continua: extra.continua, escrito: extra.escrito ?? "", ...(extra.fala !== undefined ? { fala: extra.fala } : {}), ...(extra.entendida ? { entendida: extra.entendida } : {}), ...(extra.noPedido ? { noPedido: true } : {}) }
        : { nivel: extra.nivel ?? this.h.nivel(), ...(extra.soNesta ? { soNesta: true } : {}) }),
    };
    return this.enfileirar(m) ? { ok: true, queued: true, position: this.fila.length } : { ok: true };
  }

  /**
   * Com uma pergunta ou um plano por último no chat, o que a pessoa escreve na caixa é a resposta dele, e não um pedido novo. Os
   * outros cartões só se respondem pelos botões, e "Muitos itens iguais" é sempre um pedido.
   */
  private respostaEscrita(texto: string, extra: NonNullable<Parameters<Conversa["receber"]>[1]>): ReturnType<Conversa["enviar"]> | undefined {
    if (extra.trabalho || extra.continua || extra.ultracode || /^Resposta à pergunta “/.test(texto)) return undefined;
    const [id, c] = [...this.cartoes.abertos].at(-1) ?? [];
    if (!id || !c?.trabalho || (c.tipo !== "principal" && c.tipo !== "plano")) return undefined;
    const junto = { ...(extra.imagens?.length ? { imagens: extra.imagens } : {}), ...(extra.anexos?.length ? { anexos: extra.anexos } : {}) };
    if (c.tipo === "plano") {
      const r = this.responderPlano(c.trabalho, { escolha: OPCOES_PLANO.mudar, texto }, { ...junto, fala: texto, entendida: "plano" });
      if ("erro" in r) {
        this.h.mensagem({ id: randomUUID(), from: "me", t: texto, discarded: true, ...(extra.anexos?.length ? { anexos: extra.anexos } : {}) });
        this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: `Não deu para pedir a mudança no plano agora: ${r.erro.replace(/\.$/, "")}. O plano continua aberto.` });
        return { ok: true };
      }
      this.cartoes.fechar(id, OPCOES_PLANO.mudar, texto);
      return { ...r.enviada!, resposta: true };
    }
    this.cartoes.fechar(id, "resposta no chat", texto);
    return { ...this.receber(`Resposta à pergunta “${c.q}”: ${texto}`, { ...junto, continua: id, trabalho: c.trabalho, escrito: texto, fala: texto, entendida: "pergunta" }), resposta: true };
  }

  /** Mostra a mensagem e começa por ela, ou a deixa na fila (devolve `true`). */
  private enfileirar(m: NaFila): boolean {
    const espera = this.ocupado || this.suspensa;
    this.mostrar(m, espera ? { queued: true } : {});
    if (espera) this.porFila([...this.fila, m]);
    else this.iniciar(this.rodar(m));
    return espera;
  }

  /** A fila também fica no banco, sem as imagens: se o app fechar, a pessoa precisa saber o que não rodou. */
  private porFila(fila: NaFila[]) {
    this.fila = fila;
    try {
      this.h.registro.salvarFila(this.h.projeto, fila.map(({ imagens: _, ...m }) => m));
    } catch (e) {
      console.error(`[armes] a fila da conversa não foi salva: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Com o app fechando, o banco pode fechar antes do fim dela: o erro fica no registro do app, em vez de derrubar o processo. */
  private iniciar(execucao: Promise<void>) {
    this.emCurso = execucao.catch((e: unknown) => console.error(`[armes] a conversa parou com erro: ${e instanceof Error ? e.message : String(e)}`));
  }

  /** A fala da pessoa no chat. */
  private mostrar(m: NaFila, o: { queued?: boolean; discarded?: boolean } = {}) {
    if (!m.interna) this.h.mensagem({ id: m.id, from: "me", t: m.fala ?? m.texto, ...o, ...(m.entendida ? { entendida: m.entendida } : {}), ...(m.anexos ? { anexos: m.anexos } : {}), ...(m.nivel ? { nivel: m.nivel } : {}), ...(m.soNesta ? { soNesta: true } : {}) });
  }

  /** Resposta a um cartão aberto pela conversa. Devolve false se o cartão não é desta conversa. */
  responder(id: string, escolhas: string[], texto: string, dados?: { marcados?: string[] }): boolean {
    if (this.cartoes.abertos.get(id)?.tipo === "especialista") this.liberarDominios(texto);
    return this.cartoes.responder(id, escolhas, texto, dados?.marcados);
  }

  /** Alguém espera a resposta deste cartão agora? */
  esperaCartao(id: string): boolean {
    return this.cartoes.abertos.has(id);
  }

  /** O que a pessoa digita para um especialista no meio do trabalho também é dela. */
  private liberarDominios(escrito: string) {
    for (const d of dominiosEscritos(escrito)) this.atual?.ctx.dominios?.add(d);
  }

  /** Responder este cartão começa uma execução nova, paga? (pergunta do chefe, limite, ou cartão de uma execução que já acabou) */
  abreExecucao(id: string, tipo: string | undefined): boolean {
    return this.cartoes.abreExecucao(id, tipo);
  }

  // ---------------------------------------------------------------- ações sobre um trabalho

  /** Botão da mensagem, opção do cartão ou rota: o mesmo caminho para todos. Ação que não cabe no estado devolve o motivo. */
  agir(id: string, acao: AcaoTrabalho, o: { texto?: string } = {}): { ok: true } | { ok: false; motivo: string } {
    const nao = (motivo: string) => ({ ok: false as const, motivo });
    const t = this.ler(id);
    if (!t) return nao("esse trabalho não existe neste projeto");
    const botao = this.acoes(t).find((b) => b.acao === acao);
    if (!botao) return nao(t.estado === "rodando" ? "este trabalho já está em andamento" : t.estado === "concluido" || t.estado === "nao_concluido" ? "este trabalho já terminou" : "isso não cabe no estado atual deste trabalho");
    switch (acao) {
      case "simplificar":
        // antes do ok não há nada construído para fechar
        if (TABELA_NIVEIS[t.nivel].plano && antesDoOk(t)) return this.agir(id, "parar");
        t.simplificar = true;
        // quem já está num item termina; os outros não começam
        if (this.atual?.t === t) this.atual.lista?.fechar("você pediu para terminar mais simples");
        // na fila, o contexto salvo é o que a execução vai ler; rodando, é o da memória
        (this.atual?.t === t ? (this.atual.ctx.avisos ??= []) : t.ctx.avisos).push(AVISO_SIMPLIFICAR);
        this.guardar(t);
        return { ok: true };
      case "parar":
        if (this.atual?.t === t) this.parar();
        else {
          const comeco = t.estado === "esperando_plano" ? "Plano recusado. " : t.recibo ? "" : "Parado. ";
          for (const m of this.fila) if (m.trabalho === t.id) this.mostrar(m, { discarded: true });
          this.porFila(this.fila.filter((m) => m.trabalho !== t.id));
          this.pararSalvo(t, botao.rotulo);
          this.fecharSemModelo(t, comeco + oQueFicou(this.deixouGravado(t)));
        }
        return { ok: true };
      case "entregar": {
        const aberto = t.recibo?.itens.some((i) => i.situacao === "não concluído");
        this.fecharCartaoDo(t, botao.rotulo);
        t.entregue = true;
        t.estado = aberto ? "nao_concluido" : "concluido";
        if (t.recibo) {
          // parou num limite, mas nada ficou quebrado: entregue pelo usuário, está concluído
          const { motivo, ...resto } = t.recibo;
          t.recibo = { ...resto, estado: t.estado, ...(aberto && motivo ? { motivo } : {}), ...(!aberto && faltouParte(t) ? { emParte: true } : {}) };
        }
        const mudar = t.ctx.avisos.some((a) => a.startsWith(MUDAR_CONTRATO));
        this.fecharSemModelo(t, `Entregue como está.${aberto ? " O recibo acima diz o que ficou sem resolver." : ""}${mudar ? " O seu pedido de mudar o contrato chegou no fim e não foi feito: se ainda quiser, peça de novo." : ""}`, { semRecibo: true });
        return { ok: true };
      }
      case "continuar":
      case "subir-nivel": {
        const para = acao === "subir-nivel" ? nivelAcima(t.nivel) : undefined;
        const falta = this.naoCabe(t, para ?? t.nivel);
        if (falta) return nao(falta);
        // quem manda continuar quer o trabalho inteiro de volta; para simplificar, o botão segue à mão
        delete t.simplificar;
        t.ctx.avisos = t.ctx.avisos.filter((a) => a !== AVISO_SIMPLIFICAR);
        if (!t.mensagens.length) {
          // nunca rodou (estava na fila quando o app fechou): é a mensagem da pessoa, e não uma volta
          t.estado = "rodando";
          this.guardar(t);
          this.enfileirar({ id: randomUUID(), texto: t.ctx.pedido, trabalho: t.id, nivel: t.nivel, noPedido: true, ...(t.soNesta ? { soNesta: true } : {}) });
          return { ok: true };
        }
        const consertar = t.estado === "nao_concluido";
        const deLimite = consertar || t.estado === "esperando_resposta";
        const texto = this.textoDaRetomada(t, para);
        if (para) {
          t.nivel = para;
          // recomeça do começo do nível novo: é por aqui que `abrir` sabe que a pasta já vinha mudada
          t.etapa = "fazer";
          t.ctx.devolucoes.push([SUBIU, 1]);
          t.contadores = { turnos: 0, delegacoes: 0, correcoes: 0, tempoAtivoMs: 0, custoUsd: t.contadores.custoUsd, cotas: 1 };
        } else if (deLimite) t.contadores.cotas++;
        // com cota nova, a recusa de antes deixa de valer; senão o cartão abriria de novo sem ninguém ter pedido ajuda
        if (deLimite) delete t.ctx.faltouDelegacao;
        if (consertar) this.reabrirRecusados(t);
        this.fecharCartaoDo(t, botao.rotulo);
        // já aqui, e não quando começar: o segundo clique encontra o trabalho rodando e é recusado
        t.estado = "rodando";
        this.guardar(t);
        this.enfileirar({ id: randomUUID(), texto, trabalho: t.id, interna: true, ...(para ? { comDiff: true } : {}) });
        return { ok: true };
      }
      case "revisar-diff": {
        if (this.ocupado || this.suspensa) return nao("há outro trabalho em andamento: peça a revisão quando ele terminar");
        const falta = this.semVerba();
        if (falta) return nao(falta.motivo);
        this.iniciar(this.revisarAPedido(t));
        return { ok: true };
      }
      case "mudar-contrato": {
        const pedido = o.texto?.trim();
        if (!pedido) return nao("escreva o que muda no contrato");
        const fala = `Mudar o contrato: ${pedido}`;
        if (t.estado === "rodando") {
          this.h.mensagem({ id: randomUUID(), from: "me", t: fala, trabalho: t.id });
          if (this.atual?.t === t) this.liberarDominios(pedido);
          (this.atual?.t === t ? (this.atual.ctx.avisos ??= []) : t.ctx.avisos).push(`${MUDAR_CONTRATO} O usuário pediu, no meio do trabalho: ${pedido}\nAtualize o contrato antes de seguir e ajuste o que já foi feito.`);
          this.guardar(t);
          return { ok: true };
        }
        const falta = this.semVerba();
        if (falta) return nao(falta.motivo);
        if (t.estado === "parado") {
          // não terminou: a mudança entra nele, em vez de abrir outro que não sabe onde este parou
          const cabe = this.naoCabe(t, t.nivel);
          if (cabe) return nao(cabe);
          this.h.mensagem({ id: randomUUID(), from: "me", t: fala, trabalho: t.id });
          for (const d of dominiosEscritos(pedido)) {
            this.dominios.get(t.id)?.add(d);
            t.ctx.dominios = [...new Set([...t.ctx.dominios, d])];
          }
          t.ctx.avisos.push(`${MUDAR_CONTRATO} O usuário pediu, com o trabalho parado: ${pedido}\nAtualize o contrato antes de seguir e ajuste o que já foi feito.`);
          // `agir` lê o trabalho de novo
          this.guardar(t);
          return this.agir(id, "continuar");
        }
        this.enfileirar({ id: randomUUID(), texto: fala, nivel: t.nivel, ...(t.soNesta ? { soNesta: true } : {}), aviso: this.avisoDaCorrecao(t) });
        return { ok: true };
      }
    }
  }

  /** A pessoa mandou consertar o defeito que o Chefe tinha recusado: a recusa não vale mais, e ele responde de novo. */
  private reabrirRecusados(t: TrabalhoSalvo) {
    const ids = gravesAbertos(t.revisoes).map((g) => g.achado.id);
    const cai = (r: ResultadoRevisao, id: string) => ids.includes(id) && r.respostas.some((x) => x.id === id && x.decisao === "recusado") && !r.conferente.some((x) => x.id === id);
    t.revisoes = t.revisoes.map((r) => ({ ...r, respostas: r.respostas.filter((x) => !cai(r, x.id)) }));
    t.ctx.devolucoes = t.ctx.devolucoes.filter(([chave]) => !ids.some((id) => chave === `resposta ${id}`));
  }

  /** O trabalho do contrato já acabou: o que muda vira um trabalho novo, que precisa saber o que tinha sido combinado. */
  private avisoDaCorrecao(t: TrabalhoSalvo): string {
    const itens = (t.contrato?.itens ?? []).map((i) => `- ${i.id}: ${i.comportamento}`);
    return `${MUDAR_CONTRATO} O trabalho deste contrato já terminou, e a mensagem do usuário abre um trabalho de correção. Mexa só no que o pedido muda.\n\nPedido daquele trabalho:\n${comecoEFim(t.ctx.pedido, 3000, 1000)}${itens.length ? `\n\nO contrato era:\n${itens.join("\n")}` : ""}`;
  }

  /**
   * O botão "Revisar este diff" do Baixo e do Médio: uma revisão só, sem turno do Chefe. O trabalho continua terminado, no nível
   * dele, e o recibo passa a dizer o que a revisão achou.
   */
  private async revisarAPedido(t: TrabalhoSalvo) {
    const id = `r-${randomUUID()}`;
    const raiz = `p-${id}`;
    const { registro, projeto } = this.h;
    const ctrl = new AbortController();
    const x = this.execucao(t, { ...doSalvo(t.ctx, { id, raiz, trabalho: t }), regras: TABELA_NIVEIS[t.nivel] }, ctrl.signal);
    const pedido = emUmaLinha(pedidoDaPessoa(t));
    const dizer = (texto: string, quem?: AutorConversa) => this.h.mensagem({ id: randomUUID(), from: "ai", t: texto, ...(quem ? { quem } : { system: true }), trabalho: t.id, ...(t.recibo ? { recibo: t.recibo } : {}), ...(this.acoes(t).length ? { acoes: this.acoes(t) } : {}) });
    this.comecar(x, ctrl);
    try {
      t.mensagens.push(id);
      registro.abrir({ id: raiz, projeto, mensagem: id, pai: "", agente: "principal", pedido: { texto: "Revisar este diff" }, modelo: "", nivel: t.nivel, inicio: Date.now() });
      this.anotar(x);
      this.equipe.emitirEquipe();
      const patch = t.foto ? await this.h.diff(t.foto).catch(() => undefined) : undefined;
      const impede = patch !== undefined && !patch.trim() ? "o que ele mudou não está mais na pasta" : tocouSeguranca(patch ?? "").bloqueia ? "há uma chave ou senha escrita no código, e o diff iria para outro modelo. Tire ela de lá primeiro" : "";
      if (impede) {
        registro.fechar(raiz, { estado: "parado", entrega: { motivo: impede } });
        return dizer(`Não revisei “${pedido}”: ${impede}.`);
      }
      const r = await this.revisao.rodar("tudo", x.ctx, { ...(patch !== undefined ? { patch } : {}), signal: x.signal });
      this.retrato(x);
      t.ctx = paraSalvar(x.ctx);
      if (t.recibo) {
        t.recibo = comRevisao(t.recibo, { trabalho: t, agentes: this.agentesDo(t), ...(patch !== undefined ? { patch } : {}) });
        t.estado = t.recibo.estado;
      }
      this.anotar(x);
      registro.fechar(raiz, { estado: x.signal.aborted ? "parado" : r.estado === "falhou" ? "falhou" : "ok" });
      if (x.signal.aborted) return dizer(`${this.suspensa ? "O app fechou" : "Você parou"} antes de a revisão de “${pedido}” terminar.`);
      const texto = revisaoParaPessoa(r, pedido, this.acoes(t).some((a) => a.acao === "continuar"));
      // na próxima mensagem a pessoa pode dizer só "conserte": o Chefe precisa ter visto o que foi achado
      if (r.estado !== "falhou") registro.salvarHistorico(projeto, [...registro.historico(projeto), { role: "user", content: `${AVISO_DA_REVISAO} O usuário pediu, pelo botão, uma revisão do que mudou. O resultado, que ele já leu:\n\n${texto}`, timestamp: Date.now() }]);
      const esp = r.estado === "falhou" ? undefined : this.nomesDosEspecialistas()[r.revisor];
      dizer(patch !== undefined && t.diffHash !== undefined && hashDoDiff(patch) !== t.diffHash ? `${texto}\n\nA pasta mudou depois daquele trabalho, e a revisão leu tudo o que mudou desde o começo dele.` : texto, esp);
    } catch (e) {
      registro.fechar(raiz, { estado: "falhou" });
      dizer(`Não deu para revisar “${pedido}”: ${clip(e instanceof Error ? e.message : String(e), 300)}`);
    } finally {
      this.terminar(x);
    }
  }

  /** O trabalho, vivo se for o que está rodando. */
  trabalho(id: string): TrabalhoSalvo | undefined {
    return this.ler(id);
  }

  /**
   * Ao abrir o projeto: recria, com o mesmo id, os cartões dos trabalhos que esperam resposta, e oferece Continuar nos que o
   * fechamento do app interrompeu. Só antes de algo rodar aqui: para `recuperar`, um trabalho vivo parece interrompido.
   */
  retomar(): void {
    if (this.ocupado) return;
    this.devolverFila(this.h.registro.fila<NaFila>(this.h.projeto));
    // na ordem em que cada um parou: o cartão mais novo do chat é o último a abrir, e é ele que a caixa de texto responde
    for (const t of this.trabalhos.recuperar(this.h.projeto).sort((a, b) => a.atualizado - b.atualizado)) {
      if (t.cartao?.kind === "question" || t.cartao?.kind === "limite" || t.cartao?.kind === "plano" || t.cartao?.kind === "ultracode") {
        if (t.estado === "parado") {
          // o app fechou entre a pergunta e o fim da conferência: a pergunta vale mais que o botão Continuar
          t.estado = t.cartao.kind === "plano" ? "esperando_plano" : "esperando_resposta";
          delete t.motivo;
          delete t.interrompido;
          this.salvar(t);
        }
        this.cartoes.abrirDoTrabalho(t.cartao, t.id);
      } else if (t.interrompido)
        // id fixo por execução: abrir o app várias vezes não repete o aviso, e fechar no meio de novo dá outro, no fim da conversa
        this.h.mensagem({ id: `interrompido-${t.id}-${t.mensagens.length}`, from: "ai", system: true, t: `O app fechou no meio deste trabalho: “${emUmaLinha(pedidoDaPessoa(t))}”.${this.deixouGravado(t) ? ` ${oQueFicou(true)}` : ""}`, trabalho: t.id, acoes: this.acoes(t) });
    }
  }

  /**
   * O app fechou com mensagens à espera. Nenhuma roda sozinha ao reabrir, porque gastaria e gravaria sem ninguém ter acabado de
   * pedir: cada uma sai da fila dizendo por quê, com um botão para mandar de novo.
   */
  private devolverFila(fora: NaFila[]) {
    this.porFila([]);
    for (const m of fora) {
      this.mostrar(m, { discarded: true });
      // a volta de um trabalho por botão: quem avisa é o próprio trabalho, que consta como interrompido
      if (m.interna && m.trabalho) continue;
      const avisar = (t: string, mais: Pick<MensagemConversa, "trabalho" | "acoes"> = {}) => this.h.mensagem({ id: `nao-rodou-${m.id}`, from: "ai", system: true, t, ...mais });
      const dela = m.trabalho ? this.ler(m.trabalho) : undefined;
      if (m.trabalho && !m.noPedido) {
        avisar(`O app fechou antes de o Chefe ler a sua resposta: “${emUmaLinha(m.escrito || m.texto)}”. ${dela?.cartao ? "A pergunta continua aberta: responda de novo." : "Mande de novo, se ainda valer."}`);
        continue;
      }
      const t = dela ?? this.criar(m, m.nivel ?? this.h.nivel());
      t.ctx.pedido += imagensDe(m);
      if (!dela && m.aviso) t.ctx.avisos.push(m.aviso);
      t.estado = "parado";
      t.motivo = "o app fechou antes de esta mensagem rodar";
      delete t.interrompido;
      this.salvar(t);
      avisar(`Esta mensagem estava na fila quando o app fechou, e não rodou: “${emUmaLinha(m.interna ? "a mudança no contrato" : (m.fala || m.escrito || m.texto))}”.`, { trabalho: t.id, acoes: [{ acao: "continuar", rotulo: "Mandar de novo", precisaDeSaldo: true }] });
    }
  }

  /**
   * O app vai fechar. A execução para no próximo ponto seguro e fica interrompida, e não parada pela pessoa: ao reabrir, aparece o
   * Continuar. Volta quando tudo foi salvo, ou no prazo; em seguida quem chama fecha o banco.
   */
  async suspender(prazoMs = PRAZO_PARA_SUSPENDER): Promise<void> {
    this.suspensa = true;
    this.ctrl?.abort();
    for (const a of this.equipe.ativos.values()) a.ctrl.abort();
    let prazo: NodeJS.Timeout | undefined;
    await Promise.race([this.emCurso, new Promise<void>((ok) => (prazo = setTimeout(ok, prazoMs)))]);
    clearTimeout(prazo);
    // não parou a tempo: o trabalho consta como rodando, e a fila fica para `retomar`
    if (!this.ocupado) this.devolverFila(this.fila);
  }

  /** Encerra processos em segundo plano e servidores MCP e espera eles saírem; a conversa continua usável. */
  fechar(): Promise<void> {
    return this.caixa.fechar();
  }

  /** Para tudo: o principal, os especialistas, a fila e os trabalhos que esperavam um cartão. */
  parar(): { discarded: number } {
    this.ctrl?.abort();
    for (const a of this.equipe.ativos.values()) a.ctrl.abort();
    const esperavam: string[] = [];
    for (const [id, c] of this.cartoes.abertos) {
      this.h.fecharCartao(id, "parado");
      // o cartão de um trabalho só fecha (a execução dele já acabou); os outros destravam quem espera
      if (c.trabalho) esperavam.push(c.trabalho);
      else c.resolver({ escolha: c.tipo === "permissao" ? "Negar" : DEVOLVER, texto: "" });
    }
    this.cartoes.abertos.clear();
    for (const id of esperavam) this.pararEAvisar(this.ler(id));
    return { discarded: this.descartarFila() };
  }

  private descartarFila(): number {
    const fora = this.fila;
    if (fora.length) this.porFila([]);
    for (const m of fora) {
      this.mostrar(m, { discarded: true });
      if (m.trabalho) this.pararEAvisar(this.ler(m.trabalho));
    }
    return fora.filter((m) => !m.interna).length;
  }

  /**
   * Medição (docs/PLANO-VERSAO-SIMPLES.md, seção 6, nível 2): roda um especialista sozinho, fora de uma mensagem do
   * usuário, com as mesmas conferências da delegação. O registro ganha uma raiz "medicao" com o especialista embaixo.
   */
  async medirEspecialista(args: Record<string, unknown>): Promise<{ texto: string; raiz: string }> {
    const mid = `medicao-${randomUUID()}`;
    const raiz = `p-${mid}`;
    this.h.registro.abrir({ id: raiz, projeto: this.h.projeto, mensagem: mid, pai: "", agente: "medicao", pedido: args, modelo: "", inicio: Date.now() });
    const ctx = novoCtx(mid, raiz, String(args.tarefa ?? ""));
    const ctrl = new AbortController();
    try {
      const { texto } = await this.delegacao.executar(args, ctx, ctrl.signal, { automatico: true });
      this.h.registro.fechar(raiz, { estado: /^erro/.test(texto) ? "falhou" : "ok", entrega: { texto } });
      return { texto, raiz };
    } catch (e) {
      this.h.registro.fechar(raiz, { estado: "falhou", entrega: { erro: (e as Error).message } });
      throw e;
    }
  }

  /** Para um especialista só (o resto segue). */
  pararAgente(id: string): boolean {
    const a = this.equipe.ativos.get(id);
    if (!a || (a.estado !== "working" && a.estado !== "waiting")) return false;
    a.ctrl.abort();
    return true;
  }

  // ---------------------------------------------------------------- o trabalho salvo

  private ler(id: string): TrabalhoSalvo | undefined {
    return this.atual?.t.id === id ? this.atual.t : this.trabalhos.ler(this.h.projeto, id);
  }

  /** Nunca lança: um banco preso não pode jogar fora um turno já pago. O trabalho segue em memória, e o próximo salvamento tenta de novo. */
  private salvar(t: TrabalhoSalvo) {
    try {
      this.trabalhos.salvar(t);
    } catch (e) {
      console.error(`[armes] trabalho ${t.id} não foi salvo: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Salva e mostra. Trabalho parado não passa na frente do que está rodando na tela. */
  private guardar(t: TrabalhoSalvo) {
    if (this.atual?.t === t) return this.anotar(this.atual);
    this.salvar(t);
    if (!this.atual) this.h.evento({ type: "trabalho", ...resumoDoTrabalho(t) });
  }

  /** O diff não mostra o que o projeto manda ignorar: cada arquivo gravado fica anotado com o que tinha antes, e o fim confere quais sobraram de fora. */
  private anotando(ws: Workspace): Workspace {
    const rodar = ws.execAsync.bind(ws);
    ws.execAsync = async (nome, args, o) => {
      const t = this.atual?.t;
      const arq = t && (nome === "write_file" || nome === "edit_file") ? this.delegacao.relativo(String(args.path ?? "")) : "**";
      if (!t || arq === "**" || Object.hasOwn(t.gravados ?? {}, arq)) return rodar(nome, args, o);
      const antes = hashDoArquivo(this.h.dir(), arq);
      const saida = await rodar(nome, args, o);
      if (!/^erro/.test(saida) && !Object.hasOwn((t.gravados ??= {}), arq)) t.gravados[arq] = antes;
      return saida;
    };
    return ws;
  }

  /** Leva para o trabalho o que está na memória da execução. */
  private retrato(x: Execucao) {
    const c = x.t.contadores;
    c.custoUsd = x.custoAntes + x.custo + [...this.equipe.ativos.values()].reduce((s, a) => s + a.custoUsd, 0);
    c.delegacoes = x.ctx.delegacoes;
    if (x.relogio) c.tempoAtivoMs = x.relogio.ativoMs();
    return resumoDoTrabalho(x.t);
  }

  private anotar(x: Execucao) {
    const r = this.retrato(x);
    x.t.ctx = paraSalvar(x.ctx);
    this.salvar(x.t);
    this.h.evento({ type: "trabalho", ...r });
  }

  private etapa(x: Execucao, e: EtapaTrabalho) {
    if (x.t.etapa === e) return;
    x.t.etapa = e;
    this.anotar(x);
  }

  /** `diffHash` do que está na pasta, sem segurar o laço. A última conta feita é a que fica. */
  private marcarDiff(x: Execucao) {
    const foto = x.t.foto;
    if (!foto) return;
    x.hash = x.hash.then(async () => {
      const h = hashDoDiff(await this.h.diff(foto).catch(() => undefined));
      if (h && this.atual === x) {
        x.t.diffHash = h;
        this.salvar(x.t);
      }
    });
  }

  /** O que a pessoa pode fazer com ele agora. No Baixo e no Médio, o recibo só diz "não revisado" de mudança em área sensível. */
  private acoes(t: TrabalhoSalvo): BotaoTrabalho[] {
    const n = nivelAcima(t.nivel);
    return acoesPossiveis(t, { ...(n ? { nivelAcima: n } : {}), areaSensivel: !!t.recibo?.itens.some((i) => i.situacao === "não revisado") });
  }

  private fecharCartaoDo(t: TrabalhoSalvo, escolha: string) {
    if (t.cartao) this.cartoes.fechar(t.cartao.id, escolha);
    delete t.cartao;
  }

  /** Trabalho que não está rodando (espera resposta, ou está na fila) passa a parado. */
  private pararSalvo(t: TrabalhoSalvo | undefined, escolha = "parado") {
    if (!t || this.atual?.t === t) return;
    this.fecharCartaoDo(t, escolha);
    t.estado = "parado";
    delete t.motivo;
    delete t.limite;
    if (t.recibo) {
      const { motivo: _, ...resto } = t.recibo;
      t.recibo = { ...resto, estado: "parado" };
    }
    this.salvar(t);
  }

  /** Ele deixou algo na pasta? Pelo diff de quando parou; sem foto, pelo que gravou. */
  private deixouGravado(t: TrabalhoSalvo): boolean {
    return !!t.fezAntes?.length || (t.diffHash === undefined ? t.ctx.escreveu : t.diffHash !== SEM_MUDANCA);
  }

  /** Parado junto com o resto, sem ninguém clicar nele: sem esta mensagem, não sobraria no chat um botão para continuar. */
  private pararEAvisar(t: TrabalhoSalvo | undefined) {
    if (!t || this.atual?.t === t) return;
    this.pararSalvo(t);
    this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: `Parei “${emUmaLinha(pedidoDaPessoa(t))}”. ${oQueFicou(this.deixouGravado(t))}`, trabalho: t.id, acoes: this.acoes(t) });
  }

  /** Mensagem de um trabalho que terminou por decisão do usuário, sem turno de modelo. `semRecibo`: a de cima já o mostra. */
  private fecharSemModelo(t: TrabalhoSalvo, texto: string, o: { semRecibo?: boolean } = {}) {
    this.guardar(t);
    this.esquecerSeAcabou(t);
    const acoes = this.acoes(t);
    this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: texto, trabalho: t.id, ...(t.recibo && !o.semRecibo ? { recibo: t.recibo } : {}), ...(acoes.length ? { acoes } : {}) });
    this.h.terminou?.();
  }

  private esquecerSeAcabou(t: TrabalhoSalvo) {
    if (t.estado === "concluido" || t.estado === "nao_concluido") this.dominios.delete(t.id);
  }

  /** Opção escolhida no cartão `limite`. Devolve o motivo quando não dá, e o cartão continua aberto. */
  private escolherNoLimite(id: string, escolha: string): string | undefined {
    const t = this.ler(id);
    const b = t && this.acoes(t).find((x) => x.rotulo === escolha);
    if (!b) return "essa opção não vale mais para este trabalho";
    const r = this.agir(id, b.acao);
    return r.ok ? undefined : r.motivo;
  }

  /** O que o Chefe lê quando um botão o traz de volta: ele pode ter perdido o começo da conversa, então o pedido vai junto. */
  private textoDaRetomada(t: TrabalhoSalvo, para: Nivel | undefined): string {
    const n = TABELA_NIVEIS[para ?? t.nivel];
    const porque = para
      ? `O usuário passou este trabalho para o nível ${n.nome}. Os limites recomeçam: ${n.turnos} passos, ${n.minutos} minutos, ${n.delegacoes} pedidos a especialistas e ${plural(n.correcoes, "correção", "correções")}.`
      : t.estado === "nao_concluido"
        ? "O usuário leu o recibo e mandou consertar o que ficou em aberto. Defeito que você tinha recusado agora é para corrigir: responda de novo com \`responder_revisao\`."
      : t.estado === "esperando_resposta"
        ? `O usuário pediu para continuar este trabalho, com mais uma cota do nível ${n.nome}: ${n.turnos} passos, ${n.minutos} minutos, ${n.delegacoes} pedidos a especialistas e ${plural(n.correcoes, "correção", "correções")}.`
        : t.interrompido
          ? "O app fechou no meio deste trabalho, e o usuário pediu para continuar. Confira na pasta o que chegou a ser gravado antes de seguir."
          : t.estado === "esperando_limite"
            ? "O trabalho parou no limite de gasto do mês. Agora há saldo, e o usuário pediu para continuar."
            : `O trabalho parou${t.motivo ? ` (${clip(t.motivo, 300)})` : ""}, e o usuário pediu para continuar.`;
    const aberto = (t.recibo?.itens ?? []).filter((i) => i.situacao === "não concluído").map((i) => `- ${i.texto}${i.detalhe ? `. ${i.detalhe}` : ""}`);
    return [
      `[Armes, continuar] ${porque}`,
      `Pedido do usuário:\n${comecoEFim(t.ctx.pedido, 3000, 1000)}`,
      aberto.length ? `Ficou sem resolver:\n${aberto.join("\n")}` : "",
      "Siga de onde parou, sem refazer o que já está pronto e sem repetir o que já falhou.",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  // ---------------------------------------------------------------- começo de uma execução

  /** O teto do projeto, só de quem o definiu, e o limite do mês. */
  private semVerba(): NaoComeca | undefined {
    const teto = this.h.tetoAtingido?.();
    if (teto) return { motivo: teto };
    const mes = this.h.mes?.motivoParaNaoComecar();
    return mes ? { motivo: mes, mes: true } : undefined;
  }

  /** Por que o clique não cabe agora: dito na hora, com o botão no lugar. Com outro trabalho andando ele só entra na fila, e o saldo se vê na vez dele. */
  private naoCabe(t: TrabalhoSalvo, nivel: Nivel): string | undefined {
    if (this.ocupado) return this.semVerba()?.motivo;
    try {
      const e = this.entrada(t, nivel);
      if ("motivo" in e) return e.motivo;
      if (e.reserva) this.h.mes?.soltar(e.reserva);
      return undefined;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  /** Confere o que precisa valer antes de gastar e separa o dinheiro do Chefe no mês. */
  private entrada(salvo: TrabalhoSalvo | undefined, nivel: Nivel): { modelo: Partial<ModeloEEsforco>; reserva?: string } | NaoComeca {
    const falta = this.semVerba();
    if (falta) return falta;
    const padrao = this.escolha.modelo ? undefined : this.h.modeloDoChefe?.();
    if (padrao && "motivo" in padrao) return { motivo: padrao.motivo };
    const modelo = { ...padrao, ...this.escolha };
    const mes = this.h.mes;
    if (!mes) return { modelo };
    const c = salvo?.contadores;
    const turnos = Math.max(1, TABELA_NIVEIS[nivel].turnos * (c?.cotas ?? 1) - (c?.turnos ?? 0));
    const preco = modelo.modelo ? this.h.preco?.(modelo.modelo) : undefined;
    const pedir = (usd: number) => mes.reservar({ usd, agente: "principal", projeto: this.h.projeto });
    const inteira = pedir(estimarAgente(preco, turnos));
    // com pouco saldo, começa se ao menos um turno couber: o `check` garante cada um dos próximos antes de pagar
    const r = inteira.ok ? inteira : pedir(estimarTurno(preco, 0));
    return r.ok ? { modelo, reserva: r.id } : { motivo: r.motivo, mes: true };
  }

  /** Vale também para a fila e para a resposta de um cartão, que não passam pela conferência de quem digita. */
  private naoComecar(m: NaFila, t: TrabalhoSalvo | undefined, n: NaoComeca) {
    // nem todo motivo do limite diz a saída
    const saida = n.mes && !/aumentar o limite/.test(n.motivo) ? " Aumente o limite mensal em Configurações para seguir." : "";
    const frase = `Não comecei “${emUmaLinha(t ? pedidoDaPessoa(t) : (m.fala ?? m.texto))}”: ${n.motivo.replace(/\.$/, "")}.${saida}`;
    if (t) {
      // a resposta já dada não se perde: volta com o pedido quando ele continuar
      if (!m.interna) t.ctx.pedido += `${m.noPedido ? "" : `\n${m.texto}`}${imagensDe(m)}`;
      delete t.cartao;
      delete t.limite;
      t.estado = n.mes ? "esperando_limite" : "parado";
      if (n.mes) t.limite = "mes";
      t.motivo = n.motivo;
      this.guardar(t);
      this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: frase, trabalho: t.id, acoes: this.acoes(t) });
    } else this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: frase });
    this.descartarFila();
    this.h.terminou?.();
  }

  private criar(m: NaFila, nivel: Nivel): TrabalhoSalvo {
    const raiz = `p-${m.id}`;
    const agora = this.agora();
    return {
      id: `t-${randomUUID()}`,
      projeto: this.h.projeto,
      versao: 1,
      mensagens: [],
      raiz,
      nivel,
      soNesta: !!m.soNesta,
      estado: "rodando",
      etapa: "fazer",
      contadores: { turnos: 0, delegacoes: 0, correcoes: 0, tempoAtivoMs: 0, custoUsd: 0, cotas: 1 },
      ctx: { ...paraSalvar(novoCtx(m.id, raiz, m.texto)), devolucoes: m.ultracode && TABELA_NIVEIS[nivel].ultracode ? [[MUITOS_ITENS, 1]] : [] },
      revisoes: [],
      criado: agora,
      atualizado: agora,
    };
  }

  private execucao(t: TrabalhoSalvo, ctx: MsgCtx, signal: AbortSignal): Execucao {
    this.delegacao.telas = [];
    return { t, ctx, signal, custoAntes: t.contadores.custoUsd, custo: 0, gravou: false, hash: Promise.resolve(), revisou: new Set(), partes: new Set(), usos: 0, contratoVisto: JSON.stringify(t.contrato) };
  }

  /** Cria o trabalho, ou traz de volta o que esperava, com o contexto desta execução. */
  private abrir(m: NaFila, salvo: TrabalhoSalvo | undefined, nivel: Nivel, signal: AbortSignal): Execucao {
    const raiz = `p-${m.id}`;
    const t = salvo ?? this.criar(m, nivel);
    const ctx: MsgCtx = salvo ? doSalvo(salvo.ctx, { id: m.id, raiz, trabalho: t }) : { ...novoCtx(m.id, raiz, m.texto), trabalho: t, devolucoes: new Map(t.ctx.devolucoes), chamadosComArroba: new Map(), avisos: m.aviso ? [m.aviso] : [] };
    if (salvo && !m.interna && !m.noPedido) ctx.pedido += `\n${m.texto}`;
    ctx.regras = TABELA_NIVEIS[t.nivel];
    // só a palavra da pessoa libera especialista e endereço; no texto de uma resposta, a pergunta e as opções são do modelo
    const escrito = m.escrito ?? (m.interna || /^Resposta à pergunta “/.test(m.texto) ? "" : m.texto);
    const chamados = (ctx.chamadosComArroba ??= new Map());
    for (const id of citadosComArroba(escrito, this.h.especialistas().map((e) => e.id))) if (!chamados.has(id) && chamados.size < TETOS.especialistasPorArroba) chamados.set(id, 0);
    ctx.dominios = this.dominios.get(t.id) ?? ctx.dominios ?? new Set();
    for (const d of dominiosEscritos(escrito)) ctx.dominios.add(d);
    this.dominios.set(t.id, ctx.dominios);
    t.mensagens.push(m.id);
    t.raiz = raiz;
    t.estado = "rodando";
    const subiu = !!salvo && t.etapa === "fazer";
    t.etapa = this.etapaDeAgora(t);
    if (salvo && !m.interna && t.andamento) {
      // o Chefe perguntou das mudanças de fora do plano, e a pessoa respondeu: elas não seguram mais o cartão, que as lista
      const { criados, mudados } = t.andamento.desfazer;
      if (criados.length + mudados.length) t.andamento.aceitos = [...new Set([...t.andamento.aceitos, ...criados, ...mudados])];
    }
    // até aqui só as pastas de plano mudaram: os testes de antes ainda podem rodar
    if (m.aprovou && t.foto) ctx.escreveu = false;
    for (const k of ["limite", "cartao", "motivo", "recibo"] as const) delete t[k];
    delete t.entregue;
    // o porquê é desta execução: com saldo novo, por exemplo, o de antes não vale mais
    delete ctx.semRevisao;
    return { ...this.execucao(t, ctx, signal), ...(subiu ? { subiu } : {}) };
  }

  /**
   * A foto que diz o que mudou. Trabalho retomado fica com a dele se a pasta está como ele deixou; se alguém mexeu enquanto
   * esperava, foto nova, senão o que o usuário fez seria cobrado do agente. Interrompido pelo fechamento do app, o que foi
   * anotado pode ser de um turno atrás: vale a original, e o recibo avisa.
   */
  private async fotografar(x: Execucao) {
    const { t, ctx } = x;
    const interrompido = !!t.interrompido;
    delete t.interrompido;
    if (t.foto) {
      const agora = hashDoDiff(await this.h.diff(t.foto).catch(() => undefined));
      const igual = agora !== undefined && agora === t.diffHash;
      if (igual || interrompido) {
        if (!igual) {
          t.pastaIncerta = true;
          // antes do ok quem muda o projeto com o app fechado é a pessoa: isso não segura o cartão, que o lista
          if (ctx.regras?.plano && antesDoOk(t) && !x.subiu) {
            const pasta = lerPrefixo(this.h.registro.prefixo(this.h.projeto))?.pasta;
            // no primeiro trabalho do projeto ainda não há a pasta de quando o Chefe parou
            const dela = pasta ? await this.mexidosPorFora(pasta) : arquivosDoDiff((await this.h.diff(t.foto).catch(() => undefined)) ?? "");
            t.andamento = { ...andamentoDe(t), aceitos: [...new Set([...andamentoDe(t).aceitos, ...dela])] };
          }
        }
        // só `encerrar` confere se o que foi visto na tela ainda vale: interrompido, não se sabe
        else if (!interrompido && t.contrato?.itens.some((i) => i.prova.tipo === "tela" && i.situacao === "conferido na tela")) x.telaEm = agora;
        return;
      }
    }
    const mudou = t.foto ? t.diffHash !== undefined && t.diffHash !== SEM_MUDANCA : ctx.escreveu;
    const velha = t.foto;
    const tinhaFoto = !!velha;
    // sem a foto de antes, sabe-se só o que ele gravou pelas ferramentas
    const feito = velha ? await this.feitoAte(velha, t) : Object.keys(t.gravados ?? {});
    const intacta = t.diffHash === SEM_MUDANCA;
    // sem foto antes nem agora, a conferência não perdeu nada: ela continua valendo para a pasta inteira
    const soOPlano = !!ctx.regras?.plano && !x.subiu && (antesDoOk(t) || !ctx.escreveu);
    const foto = await this.serializarSnapshot(() => this.h.snapshot(`antes: ${clip(ctx.pedido.replace(/\s+/g, " "), 60)}`));
    // a foto nova apaga o que ele fez do diff: a lista fica aqui, para ser testado e contado no recibo
    if (feito.length && mudou && !soOPlano && (velha || foto)) {
      t.fezAntes = [...new Set([...(t.fezAntes ?? []), ...feito])];
      if (velha) t.fotoDeAntes ??= velha;
    }
    if (foto) {
      t.foto = foto;
      this.anotarPasta(t, "");
      // o diff de antes os mostrava: não aparecer no de agora não quer dizer que o projeto os manda ignorar
      const vistos = new Set(feito.map((a) => a.toLowerCase()));
      if (t.gravados) t.gravados = Object.fromEntries(Object.entries(t.gravados).filter(([a]) => !vistos.has(a.toLowerCase())));
    } else {
      delete t.foto;
      this.anotarPasta(t, undefined);
    }
    if (mudou && !soOPlano && !ctx.revisado && (tinhaFoto || foto)) ctx.ficouSemRevisao = true;
    // o que veio do nível de baixo não é do plano: ele se mede daqui
    if (velha && foto && ctx.regras?.plano && !x.subiu) {
      // o plano se mede desde o começo dele, ou do marco. O que mudou por fora enquanto esperava é da pessoa
      const a = andamentoDe(t);
      const dela = antesDoOk(t) ? await this.mexidosPorFora(lerPrefixo(this.h.registro.prefixo(this.h.projeto))?.pasta) : [];
      t.andamento = { ...a, foto: a.foto ?? velha, aceitos: [...new Set([...a.aceitos, ...dela])] };
    }
    if (tinhaFoto) this.esquecerTestesDeAntes(ctx, intacta);
  }

  /**
   * Alguém mexeu na pasta enquanto o trabalho esperava, e pode ter quebrado um teste que passava: a culpa não é do Chefe. Sem nada
   * gravado por ele, mede-se de novo; senão, do que passava não se sabe mais. O que já falhava continua sabido.
   */
  private esquecerTestesDeAntes(ctx: MsgCtx, intacta: boolean) {
    const salvo = ctx.trabalho!.ctx;
    if (!salvo.testesDeAntes) return;
    if (intacta) {
      delete salvo.testesDeAntes;
      // um comando que podia gravar rodou, e a foto mostra que não gravou
      ctx.escreveu = false;
    } else salvo.testesDeAntes = salvo.testesDeAntes.map((r) => (r.situacao === "falhou" ? r : { ...r, situacao: "nao-rodou", assinatura: [] }));
  }

  // ---------------------------------------------------------------- principal

  private async rodar(m: NaFila) {
    const salvo = m.trabalho ? this.ler(m.trabalho) : undefined;
    const nivel = salvo?.nivel ?? m.nivel ?? this.h.nivel();
    const ctrl = new AbortController();
    let e: ReturnType<Conversa["entrada"]> | undefined;
    let x: Execucao;
    try {
      e = this.entrada(salvo, nivel);
      if ("motivo" in e) return this.naoComecar(m, salvo, e);
      x = this.abrir(m, salvo, nivel, ctrl.signal);
    } catch (err) {
      // configuração ilegível ou banco preso: diz o motivo, em vez de derrubar o processo ou travar a conversa
      if (e && "reserva" in e && e.reserva) this.h.mes?.soltar(e.reserva);
      return this.naoComecar(m, salvo, { motivo: err instanceof Error ? err.message : String(err) });
    }
    if (e.reserva) x.ctx.reservaMes = e.reserva;
    this.comecar(x, ctrl);
    const vivo = textoAoVivo(this.h);
    try {
      this.anotar(x);
      this.equipe.emitirEquipe();
      const fim = await this.laco(x, m, e.modelo, vivo).catch((err: unknown): Fim => {
        // o provedor recusou o turno por falta de saldo no mês: é a mesma parada do `check`, e não um erro
        for (let c = err; c instanceof Error; c = c.cause) if (c instanceof LimiteMensalError) return { resposta: "", parou: "mes", motivo: PAROU_MES };
        const msg = err instanceof Error ? err.message : String(err);
        return { resposta: "", parou: x.signal.aborted ? "usuario" : "outro", motivo: msg, erro: msg };
      });
      await (this.suspensa && x.signal.aborted ? this.interromper(x, vivo) : this.encerrar(x, fim, vivo));
    } catch (err) {
      // nem o fim deu certo (disco cheio, pasta que sumiu): o usuário fica sabendo, e a conversa não trava
      const msg = err instanceof Error ? err.message : String(err);
      x.t.estado = "parado";
      x.t.motivo = motivoDoErro(msg);
      this.salvar(x.t);
      this.h.registro.fechar(x.ctx.raiz, { estado: "falhou", entrega: { erro: msg } });
      this.h.mensagem({ id: randomUUID(), from: "ai", system: true, ...mensagemDeFalha("terminar", msg), trabalho: x.t.id, acoes: this.acoes(x.t) });
    } finally {
      vivo.descartar();
      this.terminar(x);
    }
  }

  private comecar(x: Execucao, ctrl: AbortController) {
    this.ocupado = true;
    this.equipe.tarefas = [];
    for (const [id, a] of this.equipe.ativos) if (a.estado !== "working" && a.estado !== "waiting") this.equipe.ativos.delete(id);
    this.ctrl = ctrl;
    this.atual = x;
  }

  /** Solta o que a execução segurava e chama a próxima da fila. */
  private terminar(x: Execucao) {
    const { t, ctx } = x;
    delete this.cartoes.espera;
    for (const id of [ctx.reservaMes, ctx.reservaRevisao]) if (id) this.h.mes?.soltar(id);
    for (const [id, c] of this.cartoes.abertos) if (c.tipo === "permissao" || c.tipo === "mcp") { this.cartoes.abertos.delete(id); this.h.fecharCartao(id, c.tipo === "mcp" ? OPCOES_MCP[1] : "Negar", "a execução terminou"); }
    this.ocupado = false;
    this.ctrl = undefined;
    this.atual = undefined;
    this.esquecerSeAcabou(t);
    if (this.equipe.tarefas.length && this.equipe.tarefas.every((t) => t.estado === "feito")) this.equipe.tarefas = [];
    this.equipe.emitirEquipe();
    this.h.terminou?.();
    // a mudança do contrato chegou depois do último turno: com o trabalho acabado, ela vira o próximo
    const mudar = t.estado === "concluido" || t.estado === "nao_concluido" ? tirarAvisos(ctx, MUDAR_CONTRATO) : [];
    if (mudar.length) this.porFila([{ id: randomUUID(), texto: mudar.join("\n\n"), nivel: t.nivel, interna: true, aviso: this.avisoDaCorrecao(t) }, ...this.fila]);
    if (this.suspensa || this.juntarNoPlano(t)) return;
    const [prox, ...resto] = this.fila;
    if (!prox) return;
    this.porFila(resto);
    this.mostrar(prox);
    this.iniciar(this.rodar(prox));
  }

  /** O que a pessoa escreveu enquanto o Chefe planejava é mudança no plano que acabou de abrir, e não um pedido à parte, pago. */
  private juntarNoPlano(t: TrabalhoSalvo): boolean {
    const id = t.etapa === "aprovar" && t.cartao?.kind === "plano" ? t.cartao.id : undefined;
    const antes = this.fila;
    const dela = id && this.cartoes.abertos.has(id) ? antes.filter((m) => !m.trabalho && !m.interna && !m.ultracode) : [];
    const ultima = dela.at(-1);
    if (!id || !ultima) return false;
    const texto = dela.map((m) => m.texto).join("\n\n");
    const imagens = dela.flatMap((m) => m.imagens ?? []), anexos = dela.flatMap((m) => m.anexos ?? []);
    this.porFila(antes.filter((m) => !dela.includes(m)));
    const r = this.responderPlano(t.id, { escolha: OPCOES_PLANO.mudar, texto }, { ...(imagens.length ? { imagens } : {}), ...(anexos.length ? { anexos } : {}), id: ultima.id, fala: ultima.texto, entendida: "plano" });
    if ("erro" in r) {
      // sem saldo, por exemplo: seguem na fila, e cada uma diz por que não começou
      this.porFila(antes);
      return false;
    }
    for (const m of dela) if (m !== ultima) this.mostrar({ ...m, entendida: "plano" });
    this.cartoes.fechar(id, OPCOES_PLANO.mudar, texto);
    return true;
  }

  /** Um laço do Chefe: do pedido até ele encerrar, perguntar ou bater num limite. */
  private async laco(x: Execucao, m: NaFila, modelo: Partial<ModeloEEsforco>, vivo: ReturnType<typeof textoAoVivo>): Promise<Fim> {
    const { t, ctx, signal } = x;
    const regras = comCotas(TABELA_NIVEIS[t.nivel], t.contadores.cotas);
    const mes = this.h.mes;
    // a lista só muda com a instalação: nível e desligados vão no estado, para as ferramentas (e o cache) ficarem iguais
    const especialistas = this.h.especialistas().filter((e) => !especialistaIndisponivel(this.h, e));
    // o que o Chefe já gastou neste trabalho, nas execuções de antes
    const gastoDoChefe = this.nosDoTrabalho(t).reduce((s, n) => (n.agente === "principal" ? s + n.custoUsd : s), 0);
    // preenchida lá embaixo: montar as ferramentas depende do modelo, que só o motorista sabe
    const ferramentas: string[] = [];
    const driver = this.h.driver({ agente: "principal", papel: "chefe", tier: "medium", ...(modelo.modelo ? { modelo: modelo.modelo } : {}), ...(modelo.esforco ? { esforco: modelo.esforco } : {}), ferramentas, roteiro: roteiroPrincipal, afinidade: `conversa:${this.h.projeto}`, ...(ctx.reservaMes ? { reservaMes: ctx.reservaMes } : {}) });
    this.h.registro.abrir({ id: ctx.raiz, projeto: this.h.projeto, mensagem: m.id, pai: "", agente: "principal", pedido: { texto: m.texto }, modelo: driver.model, nivel: t.nivel, ...(modelo.esforco ? { esforco: modelo.esforco } : {}), inicio: Date.now() });
    await this.fotografar(x);
    this.anotar(x);
    if (ctx.regras?.plano) {
      if (x.subiu && t.foto && (await this.h.diff(t.foto).catch(() => undefined))?.trim()) {
        const foto = await this.serializarSnapshot(() => this.h.snapshot("antes do plano"));
        if (foto) t.andamento = { ...andamentoDe(t), foto };
      }
      if (esperaCritico(t) || t.etapa === "aprovar") {
        await this.levarPlano(x);
        if (x.pergunta) return { resposta: "", motivo: "plano" };
      }
      if (m.aprovou) {
        x.contratoVisto = undefined;
        this.mostrarContrato(x);
      }
      this.avisarEtapa(x);
    }
    if (ctx.devolucoes.has(MUITOS_ITENS) && !t.ultracode && t.mensagens.length === 1) (ctx.avisos ??= []).push(AVISO_DA_LISTA);
    let daLista: string | undefined;
    if (t.ultracode && !ctx.devolucoes.has(LISTA_ENTREGUE)) {
      // depois do ok, ou do que parou no meio: ela anda antes de gastar um turno do Chefe
      const relogio = (x.relogio = new Relogio(t.contadores.tempoAtivoMs, () => this.agora()));
      ctx.tempoEsgotado = () => relogio.esgotou(regras.minutos);
      try {
        daLista = await this.rodarLista(x);
      } finally {
        t.contadores.tempoAtivoMs = relogio.ativoMs();
        delete x.relogio;
      }
      if (signal.aborted) return { resposta: "", parou: "usuario", motivo: "interrompido" };
      if (x.pergunta) return { resposta: "", motivo: "lista" };
      if (x.parada) return { resposta: "", ...x.parada };
    }
    const diff = m.comDiff && t.foto ? await this.h.diff(t.foto).catch(() => undefined) : undefined;
    // o portão que parou o trabalho por um segredo vale também para o que segue daqui ao modelo e ao histórico
    const { bloqueia, segredos } = tocouSeguranca(diff ?? "");
    const mudou = !diff?.trim() ? "" : bloqueia ? `O que já mudou na pasta tem um segredo escrito (${segredos.map((s) => s.arquivo).join(", ")}), e por isso o diff não vem aqui. Tire o segredo do arquivo e use uma variável de ambiente.` : `O que já mudou na pasta neste trabalho:\n${clip(diff, 20_000)}`;
    const texto = [m.texto, daLista, mudou].filter(Boolean).join("\n\n");
    const ws = this.anotando(workspace(this.h, this.cartoes, signal, { nome: "Chefe" }, { rede: "perguntar" }));
    const { mcpChat } = this.h;
    const pedirMcp = mcpChat && ferramentaPedirMcp(mcpChat, {
      decidir: (c, s) => this.cartoes.pedirMcp(c, s),
      // o laço lê a lista a cada turno: o que entra aqui já aparece no próximo
      ligou: async () => {
        const agora = await mcpChat.ferramentas("chefe");
        // muitas ferramentas viram uma por servidor: as soltas de antes saem, porque ninguém mais as atende
        const servidores = mcpChat.listar().map((s) => `mcp__${s.servidor.id}`);
        const saiu = (nome: string) => servidores.some((s) => nome === s || nome.startsWith(`${s}__`)) && !agora.some((f) => f.tool.name === nome);
        conjunto.tools.splice(0, conjunto.tools.length, ...conjunto.tools.filter((f) => !saiu(f.name)));
        ferramentas.splice(0, ferramentas.length, ...ferramentas.filter((n) => !saiu(n)));
        for (const { tool } of agora) {
          if (ferramentas.includes(tool.name)) continue;
          conjunto.tools.push(tool);
          ferramentas.push(tool.name);
        }
      },
    });
    const proprias: FerramentaDaConversa[] = [
      { tool: TOOL_PERGUNTAR, run: async (a) => this.perguntar(x, a) },
      { tool: TOOL_TAREFAS, run: async (a) => this.equipe.atualizarTarefas(a) },
      ...(especialistas.length ? [{ tool: TOOL_DELEGAR(especialistas), run: async (a, c) => this.delegar(x, a, c.signal) } satisfies FerramentaDaConversa] : []),
      ...(pedirMcp ? [pedirMcp] : []),
      this.contrato(x),
      this.responderRevisao(x),
      this.proporPlano(x),
      this.listaDeItens(x),
    ];
    const uso = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, turnos: 0 };
    const anotarUso = () => this.h.registro.uso(ctx.raiz, { ...uso, custoUsd: x.custo, modelo: driver.model });
    const conjunto = await this.caixa.montar({
      quem: "Chefe", ctx, ws, signal, modelo: () => driver.model, proprias,
      // a busca paga não passa pelo turno do modelo, e é gasto deste trabalho
      aoGastar: (usd) => {
        x.custo += usd;
        this.h.custo(gastoDaBusca("principal", "chefe", usd));
        anotarUso();
      },
    });
    ferramentas.push(...conjunto.tools.map((f) => f.name));
    x.feito = conjunto.feito;
    const contar = (u: TurnUsage) => {
      x.custo += u.costUsd;
      uso.turnos++;
      for (const k of ["input", "output", "cacheRead", "cacheWrite"] as const) uso[k] += u[k];
      this.h.custo({ agente: "principal", papel: "chefe", modelo: driver.model, input: u.input, output: u.output, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite, custoUsd: u.costUsd, turnos: 1, ...(u.costSource ? { fonte: u.costSource } : {}) });
      anotarUso();
    };
    /** a conversa longa em poucas linhas, num turno à parte; `undefined` = não deu, ou não cabe no mês */
    const resumir = async (msgs: Message[]) => {
      const preco = this.h.preco?.(driver.model) ?? PRECO_PADRAO;
      if (mes && ctx.reservaMes && !mes.garantir(ctx.reservaMes, (estimarTokens(msgs) * preco.input + 4000 * preco.output) / 1e6)) return undefined;
      this.h.evento({ type: "narration", text: "A conversa ficou longa: faço um resumo dela antes de seguir." });
      const contado: typeof driver = {
        model: driver.model,
        turn: async (c, o) => {
          const r = await driver.turn(c, o);
          // também o resumo que não presta foi pago
          contar(r.usage);
          return r;
        },
      };
      return (await resumirHistorico(msgs, { driver: contado, texto: textoDoResumo(this.h.textosDoChefe), signal }))?.mensagens;
    };
    const { system, mensagens } = await this.preparar(x, texto, { imagens: m.imagens ?? [], ferramentas, especialistas, resumir });
    const relogio = (x.relogio = new Relogio(t.contadores.tempoAtivoMs, () => this.agora()));
    ctx.tempoEsgotado = () => relogio.esgotou(regras.minutos);
    this.cartoes.espera = {
      comecou: () => {
        relogio.pausar();
        this.anotar(x);
      },
      acabou: () => relogio.retomar(),
    };
    let ultimoUsd = 0;
    let emendando = false;
    // a lista viva do laço: tem também o que entrou depois do último `onCheckpoint`
    let enviadas: Message[] | undefined;
    try {
      const r = await runAgentLoop(
        { model: driver.model, turn: (c, o) => driver.turn({ ...c, messages: (enviadas = c.messages) }, o) },
        {
          system,
          prompt: texto,
          resume: { messages: mensagens, turn: t.contadores.turnos },
          tools: conjunto.tools,
          maxTurns: regras.turnos,
          maxUsd: Math.max(0, (this.h.limiteUsd?.() ?? Infinity) - gastoDoChefe - x.custo),
          repeatWindow: 3,
          truncateChars: 30_000,
          // quem garante os testes é a conferência; o lembrete do laço gastaria turno com o que já falhava antes
          verifyBeforeStop: 0,
          requireWrite: false,
          pruneKeep: 0,
          pruneAboveTokens: 0,
          stablePrefix: true,
          parallelTools: ["delegar"],
          // avisos do app: entram uma vez só, todos juntos, e ficam no histórico
          dynamic: () => {
            const avisos = ctx.avisos?.splice(0) ?? [];
            if (avisos.some((a) => a.startsWith(MUDAR_CONTRATO))) ctx.devolucoes.set(CONTRATO_A_PEDIDO, 1);
            return avisos.join("\n\n") || undefined;
          },
          signal,
        },
        {
          exec: async (c, sig) => {
            const a = (c.arguments ?? {}) as { path?: unknown; command?: unknown; agente?: unknown };
            const bash = c.name === "bash";
            const grava = c.name === "write_file" || c.name === "edit_file" || (bash && !bashSoLe(String(a.command ?? "")));
            const passaAQuemGrava = c.name === "delegar" && especialistas.some((e) => e.id === String(a.agente ?? "").trim() && e.escrita.length > 0);
            // no Máximo, quem diz o que cabe agora é a etapa; o contrato vem com o plano aprovado
            if (ctx.regras?.plano) {
              const pode = c.name === "write_file" || c.name === "edit_file" ? podeGravar(t, this.delegacao.relativo(String(a.path ?? ""))) : bash ? podeRodar(t, String(a.command ?? "")) : undefined;
              if (pode && !pode.ok) return `erro: ${pode.motivo}`;
            }
            if ((grava || passaAQuemGrava) && !(ctx.regras?.plano && antesDoOk(t))) {
              if (ctx.regras?.contrato && !ctx.regras.plano && !t.contrato) return "erro: registre o contrato antes de gravar";
              this.guardarRevisao(x);
              await this.testarAntes(x);
              if (signal.aborted) return "erro: interrompido";
            }
            const vez = grava ? this.delegacao.vezDoChefe(bash ? undefined : String(a.path ?? "")) : undefined;
            if (vez && !vez.ok) return `erro: ${vez.quem} está gravando em ${vez.areas.join(", ") || "arquivos do projeto"}; espere a entrega dele ou grave em outro lugar`;
            if (grava || c.name === "delegar" || c.name.startsWith("mcp__")) x.gravou = true;
            const capturas = conjunto.feito.capturas.length;
            try {
              return (await conjunto.exec(c, sig)) ?? `erro: ferramenta ${c.name} não existe`;
            } finally {
              if (vez?.ok) vez.soltar();
              // sem a foto não há diff que diga que a pasta mudou: o que foi conferido antes desta gravação não vale mais
              if (!t.foto && x.gravou) ctx.conferido = x.telaEm = undefined;
              // o que um especialista gravou ou capturou, a delegação já anotou
              if (grava || c.name.startsWith("mcp__")) this.delegacao.telas = [];
              else if (c.name === "capturar_tela" && (this.h.veImagem?.(driver.model) ?? true)) this.delegacao.telas.push(...conjunto.feito.capturas.slice(capturas).filter((t) => ehLocal(t.url)));
            }
          },
          onToolStart: (c) => eventoFerramenta(this.h, c, "running", undefined, undefined),
          onToolEnd: (c, out, ms) => {
            eventoFerramenta(this.h, c, undefined, out, ms);
            this.h.registro.ferramenta(ctx.raiz, { nome: c.name, resumo: resumoFerramenta(c), status: toolOutcome(c.name, out).status, ms });
          },
          check: () => {
            // turno novo: o texto do anterior foi recusado por uma conferência (testes, portão), a não ser que ele tenha
            // sido cortado e este o continue
            if (!emendando) vivo.descartar();
            emendando = false;
            if (t.etapa === "corrigir" || t.etapa === "conferir") this.etapa(x, "corrigir");
            if (ctx.tempoEsgotado?.()) return PAROU_TEMPO;
            if (mes && ctx.reservaMes && !mes.garantir(ctx.reservaMes, estimarTurno(this.h.preco?.(driver.model), ultimoUsd))) return PAROU_MES;
            return null;
          },
          onDelta: (d) => vivo.escrever(d),
          onTurn: ({ message, usage }) => {
            const chamou = message.content.some((p) => p.type === "toolCall");
            emendando = message.stopReason === "length" && !chamou;
            ultimoUsd = usage.costUsd;
            t.contadores.turnos++;
            contar(usage);
            this.anotar(x);
            if (!chamou) return;
            vivo.descartar();   // era a frase antes das ferramentas: fica como narração, não como resposta
            const frase = fraseDeAndamento(message);
            if (frase) this.h.evento({ type: "narration", text: frase });
          },
          onCheckpoint: ({ messages }) => {
            // sem podar: o que já foi lido em cache continua igual, e o raciocínio volta com a assinatura dele
            this.h.registro.salvarHistorico(this.h.projeto, messages);
            this.anotar(x);
            if (!x.gravou) return;
            x.gravou = false;
            this.marcarDiff(x);
          },
          review: async () => this.revisarFim(x),
        },
      );
      if (r.messages) this.h.registro.salvarHistorico(this.h.projeto, r.messages);
      const parou: Fim["parou"] = r.status === "aborted" ? "usuario" : r.status === "done" ? x.parada?.parou : r.stopReason === "maxTurns" ? "turnos" : r.stopReason === PAROU_TEMPO ? "tempo" : r.stopReason === PAROU_MES ? "mes" : "outro";
      return { resposta: r.text.trim(), motivo: (r.status === "done" && x.parada?.motivo) || r.stopReason, ...(parou ? { parou } : {}) };
    } catch (err) {
      // a resposta que uma conferência recusou e a devolução já estavam pagas: quem continuar precisa vê-las
      try {
        if (enviadas) this.h.registro.salvarHistorico(this.h.projeto, enviadas);
      } catch {
        // o erro que interessa é o de cima
      }
      throw err;
    } finally {
      t.contadores.tempoAtivoMs = relogio.ativoMs();
      delete x.relogio;
    }
  }

  /**
   * O que o modelo recebe (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seção 5.4): o prefixo, que só é refeito quando o cache já se
   * perdeu; o histórico, só acrescentado; e a mensagem, com o estado que mudou desde a última.
   */
  private async preparar(
    x: Execucao,
    texto: string,
    o: { imagens: ImageContent[]; ferramentas: string[]; especialistas: Especialista[]; resumir: (msgs: Message[]) => Promise<Message[] | undefined> },
  ): Promise<{ system: string; mensagens: Message[] }> {
    const { registro, projeto, textosDoChefe } = this.h;
    const salvo = lerPrefixo(registro.prefixo(projeto));
    const antes = registro.historico(projeto);
    // no começo de um trabalho, as imagens dos outros viram uma linha: reenviá-las em todo turno custaria mais que refazer o cache
    let historico = x.t.mensagens.length > 1 ? antes : trocarImagensAntigas(antes);
    let inteiro = historico.length > 0;
    if (precisaResumir(historico)) {
      const resumido = await o.resumir(historico);
      if (!x.signal.aborted) {
        registro.disparo(x.ctx.raiz, resumido ? "conversa longa: resumida" : "conversa longa: sem resumo, as mensagens antigas foram cortadas");
        historico = resumido ?? podarHistorico(historico);
        inteiro = false;
      }
    }
    const modelo = promptDoChefe(textosDoChefe);
    const impressao = impressaoDoPrefixo(modelo, o.ferramentas);
    const memoria = this.h.memoria();
    const valores = valoresDoPrefixo({ nome: this.h.nomeChefe(), dir: this.h.dir(), testes: this.h.comandosDeTeste(), ...(memoria ? { memoria } : {}) });
    const serve = inteiro && salvo?.impressao === impressao;
    const system = serve ? salvo.texto : preencherPrefixo(modelo, valores);
    const dito: Estado = { ...(inteiro ? salvo?.dito : {}), ...(serve ? {} : valores) };
    const agora = this.estadoDoArmes(x, o.especialistas, valores);
    const estado = blocoDeEstado(agora, dito, await this.mexidosPorFora(salvo?.pasta));
    const comEstado = estado ? `${texto}\n\n${estado}` : texto;
    const mensagens: Message[] = [...historico, { role: "user", content: o.imagens.length ? [{ type: "text", text: comEstado }, ...o.imagens] : comEstado, timestamp: Date.now() }];
    // antes do primeiro turno: se o app fechar agora, quem continuar ainda acha o pedido
    registro.salvarHistorico(projeto, mensagens);
    registro.salvarPrefixo(projeto, JSON.stringify({ impressao, texto: system, dito: agora } satisfies PrefixoSalvo));
    x.avisado = true;
    return { system, mensagens };
  }

  private estadoDoArmes({ t, ctx }: Execucao, especialistas: Especialista[], valores: ValoresDoPrefixo): Estado {
    const { desligados } = this.equipe;
    const citado = (e: Especialista) => (ctx.chamadosComArroba?.get(e.id) ?? Infinity) < TETOS.chamadasPorArroba;
    const doNivel = (e: Especialista) => {
      const grupo = grupoPadrao(e);
      return podeChamar(t.nivel, { grupo, aPartirDe: e.aPartirDe ?? aPartirDePadrao(grupo) });
    };
    const ids = (l: Especialista[]) => l.map((e) => e.id).join(", ");
    const livres = especialistas.filter((e) => !desligados.has(e.id));
    const comArroba = ids(livres.filter(citado));
    const ausentes = this.h.especialistas().flatMap((e) => {
      const motivo = doNivel(e) || citado(e) ? especialistaIndisponivel(this.h, e) : undefined;
      return motivo ? [`${e.id}, ${motivo}`] : [];
    });
    return {
      data: dia(this.agora()),
      nivel: textoDoNivel(this.h.textosDoChefe, t.nivel),
      chamar: [ids(livres.filter((e) => doNivel(e) && !citado(e) && !SO_O_APP_CHAMA.includes(e.id))), comArroba && `${comArroba} (citado pelo usuário com @, fora da conta do nível)`].filter(Boolean).join(", ") || "ninguém",
      indisponiveis: ausentes.join("; "),
      desligados: ids(especialistas.filter((e) => desligados.has(e.id))),
      modo: this.h.modoPermissao(),
      ramo: ramoDoGit(this.h.dir()) ?? "",
      processos: this.caixa.processos().map((p) => `${p.id} \`${clip(p.comando.replace(/\s+/g, " "), 120)}\``).join(", "),
      ...valores,
    };
  }

  /** Arquivos que mudaram desde que o Chefe parou. Sem a foto daquela hora, não se sabe, e ele não é avisado. */
  private async mexidosPorFora(pasta: PrefixoSalvo["pasta"]): Promise<string[]> {
    const patch = pasta && (await this.h.diff(pasta.foto).catch(() => undefined));
    if (!pasta || patch === undefined) return [];
    const agora = porArquivo(patch);
    return [...new Set([...Object.keys(pasta.arquivos), ...Object.keys(agora)])].filter((a) => pasta.arquivos[a] !== agora[a]).sort();
  }

  /** Como o trabalho deixou a pasta, no fim de uma execução dele. */
  private anotarPasta(t: TrabalhoSalvo, patch: string | undefined) {
    t.diffHash = hashDoDiff(patch);
    const arquivos = patch === undefined ? undefined : arquivosDoDiff(patch);
    if (arquivos && arquivos.length <= MAX_ARQUIVOS_DA_PASTA) t.mudados = arquivos;
    else delete t.mudados;
  }

  /** O que tinha mudado desde a foto quando ele parou. Sem a lista daquela hora, vale o de agora, que pode ter também o da pessoa. */
  private async feitoAte(foto: string, t: TrabalhoSalvo): Promise<string[]> {
    if (t.mudados) return t.mudados;
    const pasta = lerPrefixo(this.h.registro.prefixo(this.h.projeto))?.pasta;
    return pasta?.foto === foto ? Object.keys(pasta.arquivos) : arquivosDoDiff((await this.h.diff(foto).catch(() => undefined)) ?? "");
  }

  /** Como a pasta ficou quando o Chefe parou, para a próxima mensagem dizer o que mudou por fora. */
  private guardarPasta(foto: string, patch: string) {
    const salvo = lerPrefixo(this.h.registro.prefixo(this.h.projeto));
    const arquivos = porArquivo(patch);
    if (salvo && Object.keys(arquivos).length <= MAX_ARQUIVOS_DA_PASTA) this.h.registro.salvarPrefixo(this.h.projeto, JSON.stringify({ ...salvo, pasta: { foto, arquivos } } satisfies PrefixoSalvo));
  }

  /** Quem chega enquanto eles rodam espera a mesma rodada. Não deu para rodar: o trabalho segue sem saber o que já falhava. */
  private testarAntes(x: Execucao): Promise<void> {
    // o app fechou no meio e a pasta não é a que ele conhecia: já pode haver gravação deste trabalho nela
    if (x.t.pastaIncerta) return Promise.resolve();
    return (x.testesDeAntes ??= this.conferencia
      .testarAntes(x.ctx, x.signal)
      .catch((e: unknown) => this.h.registro.disparo(x.ctx.raiz, `testes de antes: ${e instanceof Error ? e.message : String(e)}`))
      .then(() => this.anotar(x)));
  }

  /** A ferramenta `perguntar`: o cartão abre com o trabalho já salvo, a execução encerra e a resposta a continua. */
  private perguntar(x: Execucao, a: Record<string, unknown>): string | ToolOutput {
    const opts = Array.isArray(a.opcoes) ? a.opcoes.filter((o): o is string => typeof o === "string" && !!o.trim()).slice(0, 4) : [];
    if (typeof a.pergunta !== "string" || !a.pergunta.trim() || opts.length < 2) return "erro: perguntar precisa de pergunta e de 2 a 4 opções";
    if (x.pergunta) return "erro: já há uma pergunta esperando resposta; faça uma por vez";
    if (x.signal.aborted) return "erro: parado pelo usuário";
    const rec = typeof a.recomendada === "string" && opts.includes(a.recomendada) ? a.recomendada : opts[0];
    x.pergunta = x.t.cartao = this.cartoes.perguntaDoPrincipal(a.pergunta.trim(), opts, rec, typeof a.porque === "string" ? a.porque.trim() : "");
    this.anotar(x);
    this.cartoes.abrirDoTrabalho(x.pergunta, x.t.id);
    return { text: "ok: pergunta enviada. Encerre agora; a resposta chega como a próxima mensagem do usuário.", encerrar: true };
  }

  // ---------------------------------------------------------------- contrato

  /** A ferramenta `contrato`: a mesma em todos os níveis, como `responder_revisao`. */
  private contrato(x: Execucao): FerramentaDaConversa {
    const { t, ctx } = x;
    const f = ferramentaContrato({
      atual: () => t.contrato,
      registrar: (c) => {
        t.contrato = c;
        ctx.devolucoes.delete(CONTRATO_A_PEDIDO);
        this.anotar(x);
        this.mostrarContrato(x);
      },
      aPedido: () => ctx.devolucoes.has(CONTRATO_A_PEDIDO),
    });
    return {
      ...f,
      run: async (a, c) => {
        if (!ctx.regras?.contrato) return NAO_PRECISA;
        // registrado por fora, ele valeria sem o ok do usuário
        if (ctx.regras.plano && !t.plano?.aprovacao) return "erro: neste nível o contrato vai dentro de `propor_plano`, e só vale depois do ok do usuário";
        // o que veio do nível de baixo, e o contrato cobrado depois de pronto, têm mudança antes dele por natureza
        const primeiro = !t.contrato && !ctx.regras.plano && !ctx.devolucoes.has(SUBIU) && !ctx.devolucoes.has("sem contrato");
        const r = await f.run(a, c);
        if (!primeiro || !t.contrato || !t.foto) return r;
        const antes = arquivosDoDiff((await this.h.diff(t.foto).catch(() => undefined)) ?? "");
        if (!antes.length) return r;
        t.antesDoContrato = antes;
        this.anotar(x);
        const aviso = `\nAntes deste contrato já tinham mudado: ${antes.slice(0, 10).join(", ")}. O que foi você e não está no combinado, desfaça. O que não foi, deixe como está: pode ser do usuário. O recibo conta a ele.`;
        return typeof r === "string" ? r + aviso : { ...r, text: r.text + aviso };
      },
    };
  }

  /** Uma mensagem por versão: quando a situação dos itens muda, é a mesma que se atualiza. */
  private mostrarContrato(x: Execucao) {
    const { t } = x;
    const c = t.contrato;
    const agora = JSON.stringify(c);
    if (!c || agora === x.contratoVisto) return;
    x.contratoVisto = agora;
    const texto = t.plano?.aprovacao && c.versao === t.plano.contrato.versao ? "Este é o combinado do plano que você aprovou, e como cada item vai ser conferido." : c.versao > 1 ? "Mudei o combinado. Vale esta versão:" : "Isto é o que vou entregar, e como cada item vai ser conferido. Já comecei: se algo não for o que você quer, use Mudar.";
    this.h.mensagem({ id: `contrato-${t.id}-${c.versao}`, from: "ai", t: texto, trabalho: t.id, contrato: c });
  }

  /**
   * Os itens de tela do contrato, usados por quem não fez a mudança. Vai de novo quando alguém grava depois, porque a imagem de antes
   * não prova o que está na pasta agora. `feito`: não há o que devolver; `falta`: um item não funciona, e o Chefe tem de corrigir.
   */
  private async usarDeVerdade(x: Execucao, patch: string | undefined, testes: ResultadoDeTeste[] | undefined): Promise<{ texto?: string; volta?: boolean; falhou?: boolean }> {
    const { t, ctx, signal } = x;
    const agora = (patch === undefined ? undefined : hashDoDiff(ctx.conferido)) ?? SEM_FOTO;
    // entrou, ou mudou de texto, numa versão do contrato de depois da visita: ela não vale para ele
    const marco = marcoQueVale(t);
    const daTela = (t.contrato?.itens ?? []).filter((i) => i.prova.tipo === "tela" && jaVale(i, marco));
    const semVer = daTela.some((i) => !i.situacao);
    if (!ctx.regras?.usoReal || !this.h.desktop || !t.contrato || !daTela.length || (x.telaEm === agora && !semVer)) return {};
    // cada volta é paga: uma por correção que o nível permite, e a primeira
    if (x.usos > ctx.regras.correcoes || this.h.mes?.motivoParaNaoComecar()) return {};
    x.usos++;
    this.h.evento({ type: "narration", text: "Alguém que não fez a mudança usa as telas que foram combinadas." });
    const jaFeitas = t.revisoes.length;
    const { relato, capturas } = await this.revisao.usarDeVerdade(ctx, { ...(patch !== undefined ? { patch } : {}), ...(testes ? { testes } : {}), capturas: [...this.delegacao.telas], signal });
    this.marcarMarco(t, jaFeitas);
    this.h.registro.disparo(ctx.raiz, `uso real (${relato.revisor}): ${relato.motivo ?? plural(relato.achados.length, "achado", "achados")}`);
    if (signal.aborted) return {};
    t.contrato = aplicarUsoReal(t.contrato, relato, { capturas }, marco);
    // o comando dele pode ter mudado a pasta: vale como ela ficou
    x.telaEm = (t.foto ? hashDoDiff(await this.h.diff(t.foto).catch(() => undefined)) : undefined) ?? SEM_FOTO;
    this.anotar(x);
    this.mostrarContrato(x);
    const texto = [textoDaRevisao([relato]), ...tirarAvisos(ctx, AVISO_DA_REVISAO)].filter(Boolean).join("\n\n");
    return {
      ...(texto ? { texto } : {}),
      volta: relato.achados.some((a) => a.gravidade !== "menor"),
      falhou: t.contrato.itens.some((i) => i.prova.tipo === "tela" && i.situacao === "não concluído"),
    };
  }

  /** Item de tela que mudou depois de visto não vale mais; e, com o trabalho no fim, o que ninguém viu diz por quê. */
  private fecharItensDeTela(x: Execucao, patch: string | undefined) {
    const { t } = x;
    if (!t.contrato) return;
    const vale = x.telaEm === (hashDoDiff(patch) ?? SEM_FOTO);
    const motivo = !this.h.desktop ? "Este app não consegue abrir a tela: abra e veja se ficou como você queria." : t.simplificar ? "Você pediu para terminar mais simples." : !x.signal.aborted && this.h.mes?.motivoParaNaoComecar() ? "O limite do mês não cobre quem ia usar a tela." : "Ninguém abriu a tela para conferir.";
    t.contrato = semConferir(t.contrato, "tela", (i) => (!jaVale(i, marcoQueVale(t)) ? undefined : i.situacao ? (vale ? undefined : "Algo mudou depois que a tela foi vista, e ninguém olhou de novo.") : x.pergunta ? undefined : motivo));
  }

  // ---------------------------------------------------------------- revisão

  /** Do Alto para cima, separa o dinheiro da revisão antes da primeira gravação: se não couber, a pessoa sabe antes de gastar. */
  private guardarRevisao(x: Execucao) {
    const { t, ctx } = x;
    const { mes } = this.h;
    if (!mes || x.guardouRevisao || t.simplificar || !pedeRevisao(ctx) || this.jaLida(t)) return;
    x.guardouRevisao = true;
    const usd = this.revisao.estimativa(ctx.regras!);
    if (usd === undefined) return;
    const r = mes.reservar({ usd, agente: REVISOR, projeto: this.h.projeto });
    if (r.ok) ctx.reservaRevisao = r.id;
    else {
      ctx.semRevisao = SEM_VERBA_PARA_REVISAR;
      this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: "O limite do mês não cobre a revisão: este trabalho vai sair sem ela." });
    }
  }

  /** Alguém já leu a mudança inteira neste trabalho? Depois disso, só o conserto de um defeito grave paga outra leitura. */
  private jaLida(t: TrabalhoSalvo): boolean {
    return this.revisoesDoMarco(t).some((r) => r.passada === 1 && r.foco !== "tela" && r.revisor !== REVISOR_DE_SEGURANCA && r.estado !== "falhou");
  }

  /** No Máximo cada marco é revisado; nos outros níveis, são todas. */
  private revisoesDoMarco(t: TrabalhoSalvo): ResultadoRevisao[] {
    return t.plano?.aprovacao ? t.revisoes.slice(andamentoDe(t).revisoes) : t.revisoes;
  }

  /** O recibo precisa saber que etapa cada um leu: a leitura da segunda não vale pela da primeira. */
  private marcarMarco(t: TrabalhoSalvo, desde: number) {
    if (t.plano?.aprovacao) for (const r of t.revisoes.slice(desde)) r.marco = andamentoDe(t).marco;
  }

  /** A mesma ferramenta em todos os níveis, para o começo do pedido (e o cache) não mudar; fora de hora, ela diz que não cabe. */
  private responderRevisao(x: Execucao): FerramentaDaConversa {
    const { t, ctx } = x;
    const doCritico = (): ResultadoRevisao | undefined => {
      const c = t.etapa === "criticar" ? t.plano?.critica : undefined;
      return c?.achados.length ? { passada: 1, foco: "tudo", revisor: CRITICO, modelo: "", estado: "ok", achados: c.achados, naoConferido: [], respostas: c.respostas, conferente: [] } : undefined;
    };
    const f = ferramentaResponderRevisao({
      revisoes: () => {
        const c = doCritico();
        return c ? [c] : t.revisoes;
      },
      registrar: (r) => {
        if (doCritico()) return void this.passo(x, { tipo: "respostas", respostas: r[0].respostas });
        t.revisoes = r;
        if (this.atual?.t === t) this.anotar(this.atual);
      },
    });
    return { ...f, run: async (a, c) => {
      if (!pedeRevisao(ctx) && !t.revisoes.length) return NAO_PRECISA;
      const critica = !!doCritico();
      const r = await f.run(a, c);
      return critica && typeof r === "string" && r.startsWith("ok") ? `${r}\n${instrucaoDaEtapa(t)}` : r;
    } };
  }

  /** O Chefe encerrou sem responder um achado grave ou importante: cada um volta uma vez. */
  private cobrarRespostas({ t, ctx }: Execucao): string | null {
    const novos = t.revisoes.flatMap(faltaResponder).filter((a) => !ctx.devolucoes.has(`resposta ${a.id}`));
    for (const a of novos) ctx.devolucoes.set(`resposta ${a.id}`, 1);
    return novos.length ? cobrancaDeResposta(t.revisoes) : null;
  }

  /**
   * Com o resto passando, o app chama quem revisa, sem gastar delegação do Chefe: a mudança inteira uma vez, a tela se alguém a
   * abriu, e o conserto de um defeito grave. Um texto devolve o trabalho a ele.
   */
  private async revisar(x: Execucao, patch: string | undefined, testes: ResultadoDeTeste[] | undefined): Promise<string | null> {
    const { t, ctx, signal } = x;
    const { mes, registro } = this.h;
    const revisoes = this.revisoesDoMarco(t);
    const noPlano = !!ctx.regras!.plano;
    // também o que uma releitura achou. No Máximo relê-se a cada correção; nos outros níveis, uma vez por execução
    const falta = faltaReler(revisoes, { todas: true });
    // no Baixo e no Médio só há o que reler quando a pessoa pediu a revisão, e depois mandou consertar o que ela achou
    if (!pedeRevisao(ctx) && !falta) return null;
    // o conserto pode ter ficado antes da pausa: sem ele o diff sai vazio, e o defeito nunca fecharia. No Máximo o marco já o traz
    const deAntes = falta && !noPlano ? await this.conferencia.feitoAntes(t) : "";
    if (!deAntes && (patch === undefined ? !ctx.escreveu : !patch.trim())) return null;
    const lida = this.jaLida(t);
    const focos: FocoRevisao[] = [];
    if (lida ? falta : !soTextoEstiloDocs(patch ?? "")) focos.push(lida ? "correcao" : "tudo");
    if (pedeRevisao(ctx) && tocaTela(patch ?? "") && this.delegacao.telas.length && !revisoes.some((r) => r.foco === "tela" && r.revisor !== REVISOR_DE_FLUXO && r.estado !== "falhou")) focos.push("tela");
    const agora = focos.filter((f) => !x.revisou.has(f) || (noPlano && f === "correcao"));
    if (!agora.length) return null;
    if (mes && !ctx.reservaRevisao && (ctx.semRevisao === SEM_VERBA_PARA_REVISAR || mes.motivoParaNaoComecar())) {
      if (!lida) ctx.semRevisao ??= PAROU_MES;
      return null;
    }
    for (const f of agora) x.revisou.add(f);
    this.h.evento({ type: "narration", text: agora.includes("correcao") ? "Quem revisou lê de novo, só o conserto." : "Quem não participou da mudança revisa antes de eu terminar." });
    const conserto = agora.includes("correcao") && x.fotoDaRevisao ? await this.h.diff(x.fotoDaRevisao).catch(() => undefined) : undefined;
    const foto = agora.includes("tudo") || (noPlano && agora.includes("correcao")) ? await this.serializarSnapshot(() => this.h.snapshot("antes da revisão")) : undefined;
    if (foto && agora.includes("tudo")) x.fotoDaRevisao = foto;
    const rodar = async (foco: FocoRevisao): Promise<ResultadoRevisao[]> => {
      const p = foco === "correcao" ? (conserto ?? ([deAntes, patch].filter(Boolean).join("\n") || patch)) : patch;
      const o = { ...(p !== undefined ? { patch: p } : {}), ...(testes ? { testes } : {}), capturas: [...this.delegacao.telas], signal };
      if (foco !== "tudo") return [await this.revisao.rodar(foco, ctx, o)];
      if (ctx.regras!.revisao === "dois-revisores") return this.revisao.rodarDupla(ctx, o);
      const sensivel = ctx.regras!.revisao === "dois-focos" && areaSensivel(patch ?? "").length > 0;
      if (this.h.conselho()) return (await Promise.all([this.revisao.rodarConselho(ctx, o), ...(sensivel ? [this.revisao.rodar("seguranca-e-dados", ctx, { ...o, agente: REVISOR_DE_SEGURANCA }).then((r) => [r])] : [])])).flat();
      return sensivel ? this.revisao.rodarComSeguranca(ctx, o) : [await this.revisao.rodar("tudo", ctx, o)];
    };
    const jaFeitas = t.revisoes.length;
    const rs = (await Promise.all(agora.map(rodar))).flat();
    this.marcarMarco(t, jaFeitas);
    // o marco se mede do começo dele: quem o leu leu também o que foi feito antes da pausa
    if (noPlano && t.andamento?.foto && rs.some((r) => r.foco !== "tela" && r.estado === "ok")) delete ctx.ficouSemRevisao;
    if (deAntes && rs.some((r) => r.foco === "correcao" && r.estado === "ok")) delete ctx.ficouSemRevisao;
    // releitura que não terminou não viu o conserto: a próxima parte de onde esta partiu
    if (foto && rs.some((r) => r.foco === "correcao" && r.estado === "ok")) x.fotoDaRevisao = foto;
    if (ctx.revisado && t.foto) x.revisadaEm = hashDoDiff(await this.h.diff(t.foto).catch(() => undefined));
    this.anotar(x);
    for (const r of rs) registro.disparo(ctx.raiz, `revisão (${r.foco}, ${r.revisor}): ${r.motivo ?? plural(r.achados.length, "achado", "achados")}`);
    if (signal.aborted) return null;
    // quem revisa e mudou a pasta: o aviso vai junto dos achados, e não no turno seguinte a eles
    return [textoDaRevisao(rs), ...tirarAvisos(ctx, AVISO_DA_REVISAO)].filter(Boolean).join("\n\n") || null;
  }

  /** O Chefe tenta encerrar. Um texto devolve o trabalho a ele. */
  private async revisarFim(x: Execucao): Promise<string | null> {
    const { t, ctx, signal } = x;
    const volta = await this.conferirFim(x);
    // no Máximo, o que passou em tudo já foi para `entregar`, ou para o marco seguinte: o que ficou aqui tem o que corrigir
    if (ctx.regras?.plano && t.etapa === "conferir" && !signal.aborted) {
      this.passo(x, { tipo: "conferido", aCorrigir: true });
      // terminando mais simples, o condutor já entregou: um segredo no código ainda precisa sair
      if (volta) this.etapa(x, "corrigir");
    }
    return volta;
  }

  /** Portões do diff, testes, provas do contrato, uso real e revisão. */
  private async conferirFim(x: Execucao): Promise<string | null> {
    const { t, ctx, signal } = x;
    if (signal.aborted) return null;
    // antes dos testes: ele vai mexer de novo, e rodá-los agora seria à toa
    const mudar = tirarAvisos(ctx, MUDAR_CONTRATO);
    if (mudar.length) ctx.devolucoes.set(CONTRATO_A_PEDIDO, 1);
    const antes = [...mudar, ...(t.simplificar ? [] : [this.cobrarRespostas(x)])].filter(Boolean).join("\n\n");
    if (antes) return antes;
    if (ctx.regras?.plano) {
      const volta = await this.fimDaEtapa(x);
      if (volta !== undefined || signal.aborted) return volta ?? null;
    } else this.etapa(x, "conferir");
    const c = await this.conferencia.conferir(t.foto, ctx, signal);
    // parado no meio: nada volta ao agente nem ao histórico
    if (signal.aborted) return null;
    const anotar = (chave: string, texto: string) => this.h.registro.disparo(ctx.raiz, `${chave}: ${clip(texto, 300)}`);
    if (c.portao) {
      // devoluções próprias, em qualquer nível, também ao terminar mais simples: segredo repetido precisa voltar
      const n = (ctx.devolucoes.get("portão") ?? 0) + 1;
      ctx.devolucoes.set("portão", n);
      anotar("portão", c.portao);
      if (n <= TETOS.devolucoesDePortao) return `[Armes] ${c.portao}`;
    }
    // subiu para o Extra no meio, com a pasta já mudada: a porta da gravação não chegou a pedir
    if (ctx.regras?.contrato && !ctx.regras.plano && !t.contrato && !t.simplificar && (c.patch === undefined ? ctx.escreveu : c.patch.trim()) && !ctx.devolucoes.has("sem contrato")) {
      ctx.devolucoes.set("sem contrato", 1);
      return "[Armes, contrato] Falta o contrato do que você já fez: registre o que ficou pronto e como cada item é provado. O app confere em seguida.";
    }
    const cabeCorrecao = () => {
      if (t.contadores.correcoes >= comCotas(TABELA_NIVEIS[t.nivel], t.contadores.cotas).correcoes) return false;
      t.contadores.correcoes++;
      this.anotar(x);
      return true;
    };
    // a prova só roda com os testes passando: o Chefe vai mexer de novo
    const prova = c.falha ? undefined : await this.conferencia.provas(t.foto, ctx, signal);
    if (signal.aborted) return null;
    this.mostrarContrato(x);
    const falha = c.falha ?? prova;
    if (falha) {
      const qual = c.falha ? "testes" : "contrato";
      anotar(qual, falha.texto);
      if (t.simplificar) return null;
      x.mesmaFalha = x.ultimaFalha === falha.assinatura;
      x.ultimaFalha = falha.assinatura;
      return !x.mesmaFalha && cabeCorrecao() ? `[Armes, ${qual}] ${falha.texto}` : null;
    }
    if (t.simplificar) {
      if (!ctx.houveRevisao) ctx.semRevisao = "você pediu para terminar mais simples";
      if (ctx.regras?.plano) this.marcoConferido(x);
      return null;
    }
    // com o portão aberto o trabalho não conclui, e o diff pode levar um segredo para outro modelo
    if (c.portao) return null;
    // do segundo marco em diante, quem revisa lê só o que ele mudou
    const doMarco = t.andamento?.foto ? ((await this.h.diff(t.andamento.foto).catch(() => undefined)) ?? c.patch) : c.patch;
    const uso = await this.usarDeVerdade(x, doMarco, c.testes);
    if (signal.aborted) return null;
    if (uso.falhou && !cabeCorrecao()) return null;
    if (uso.volta) return uso.texto!;
    if (ctx.regras?.plano) return this.fecharMarco(x, doMarco, c.testes, uso.texto);
    return [uso.texto, await this.revisar(x, doMarco, c.testes)].filter(Boolean).join("\n\n") || null;
  }

  // ---------------------------------------------------------------- muitos itens iguais

  /** A mesma ferramenta em todos os níveis, como `contrato`. Só vale quando a pessoa marcou a caixa na mensagem. */
  private listaDeItens(x: Execucao): FerramentaDaConversa {
    return {
      tool: TOOL_LISTA_DE_ITENS,
      run: async (a) => {
        const { t, ctx, signal } = x;
        if (!ctx.regras?.ultracode) return NAO_PRECISA;
        if (!ctx.devolucoes.has(MUITOS_ITENS)) return "erro: o usuário não marcou “Muitos itens iguais” nesta mensagem. Siga como de costume; se a lista ajudar muito, diga a ele que pode marcar e pedir de novo";
        if (x.pergunta) return "erro: já há uma pergunta esperando resposta";
        if (signal.aborted) return "erro: interrompido";
        if (t.simplificar) return "erro: o usuário pediu para terminar mais simples: não comece uma lista";
        if (t.ultracode) return "erro: este trabalho já teve a lista dele. Siga com o resultado que chegou";
        const lista = lerLista(a);
        if ("faltou" in lista) return `erro: lista recusada. Falta: ${lista.faltou.join("; ")}. Corrija e mande de novo, ou siga como de costume.`;
        if (!this.leitorDaLista(t)) return t.plano?.aprovacao ? "erro: o usuário não marcou no plano quem possa rodar a lista. Siga sem ela" : "erro: não há, nesta instalação, um especialista que só leia para rodar a lista. Siga como de costume";
        t.ultracode = lista;
        const texto = await this.rodarLista(x);
        if (texto !== undefined) return texto;
        return { text: x.pergunta ? "ok: os itens rodaram até aqui, e o custo está com o usuário. Encerre agora; os outros só rodam se ele deixar." : `A lista parou: ${x.parada?.motivo}. Encerre agora; ela segue daqui quando der para gastar.`, encerrar: true };
      },
    };
  }

  /** O Explorador, ou outro que só leia: quem tem onde gravar não entra, mesmo que a pessoa tenha trocado o arquivo dele. Com plano aprovado, só os marcados. */
  private leitorDaLista(t: TrabalhoSalvo): string | undefined {
    const marcados = t.plano?.aprovacao?.marcados;
    const servem = this.h.especialistas().filter((e) => (!marcados || marcados.includes(e.id)) && grupoPadrao(e) === "ler" && !e.escrita.length && !e.conversaDireta && !this.equipe.desligados.has(e.id) && !especialistaIndisponivel(this.h, e));
    return (servem.find((e) => e.id === "explorador") ?? servem[0])?.id;
  }

  /**
   * A lista anda até precisar do ok, acabar ou parar. Devolve o que o Chefe vai ler; `undefined` = a execução termina aqui, com o cartão
   * aberto (`x.pergunta`) ou sem saldo no mês (`x.parada`).
   */
  private async rodarLista(x: Execucao): Promise<string | undefined> {
    const { t, ctx, signal } = x;
    const lista = (x.lista ??= new Ultracode(t.ultracode!, (item, o) => this.rodarItem(x, item, o), () => this.anotar(x)));
    this.h.evento({ type: "narration", text: t.ultracode!.aprovados ? "Sigo com os itens da lista." : "Testo a lista com os primeiros itens." });
    const s = await lista.rodar(signal);
    this.h.registro.disparo(ctx.raiz, `lista de itens: ${s.fase === "parado" ? `parou, ${clip(s.motivo, 200)}` : s.fase}`);
    if (signal.aborted) return "erro: interrompido";
    if (s.fase === "esperando-ok") {
      x.pergunta = t.cartao = this.cartoes.cartaoDaLista(s.cartao);
      this.anotar(x);
      this.cartoes.abrirDoTrabalho(x.pergunta, t.id);
      return undefined;
    }
    if (x.parada) return undefined;
    if (s.fase === "parado" && s.motivo === PAROU_MES) {
      x.parada = { parou: "mes", motivo: PAROU_MES };
      return undefined;
    }
    // no fim do tempo ela não acabou: segue se a pessoa mandar continuar o trabalho
    if (s.fase === "fim" || s.motivo !== PAROU_TEMPO) ctx.devolucoes.set(LISTA_ENTREGUE, 1);
    const tabela = lista.resposta((texto) => guardarEmScratch(this.h.dir(), "lista", "md", texto));
    this.anotar(x);
    return s.fase === "parado" ? `A lista parou antes do fim: ${s.motivo.replace(/\.$/, "")}.\n${tabela}` : tabela;
  }

  private async rodarItem(x: Execucao, item: Parameters<RodarItem>[0], o: Parameters<RodarItem>[1]): ReturnType<RodarItem> {
    const agente = this.leitorDaLista(x.t);
    if (!agente) throw new Error("não há especialista que só leia para rodar a lista");
    const falta = this.semVerba();
    if (falta && !falta.mes) {
      // o teto do projeto não é culpa do item: ele continua faltando
      x.parada = { parou: "outro", motivo: falta.motivo };
      x.lista?.fechar(falta.motivo);
      return { estado: "falhou", texto: falta.motivo, custoUsd: 0, parou: "mes" };
    }
    return this.delegacao.executar(
      {
        agente,
        tarefa: `${item.instrucao}\n\nItem: ${item.alvo}`,
        contexto: `Este é um item de uma lista. Olhe só ele: outros agentes estão nos outros. Você só lê.${o.reforco && item.motivo ? `\n\nA primeira tentativa neste item falhou: ${clip(item.motivo, 400)}` : ""}`,
        pronto_quando: o.criterio,
      },
      x.ctx,
      o.signal,
      { automatico: true, soLeitura: true, ...(o.reforco ? { modelo: { modelo: "medio", esforco: "high" as const } } : {}) },
    );
  }

  /** O que a pessoa respondeu no cartão da lista. Um motivo = não deu, e ele continua aberto. */
  private responderLista(id: string, escolha: string): string | undefined {
    const t = this.ler(id);
    if (t?.cartao?.kind !== "ultracode" || t.ultracode?.fase !== "esperando-ok") return "esta lista não espera mais resposta";
    if (escolha === OPCOES_ULTRACODE.parar) {
      const p = this.agir(id, "parar");
      return p.ok ? undefined : p.motivo;
    }
    if (escolha !== OPCOES_ULTRACODE.continuar) return `escolha ${Object.values(OPCOES_ULTRACODE).join(" ou ")}`;
    const falta = this.semVerba();
    if (falta) return falta.motivo;
    new Ultracode(t.ultracode, () => Promise.reject(new Error("esta só dá o ok"))).aprovar();
    this.fecharCartaoDo(t, escolha);
    // já aqui, e não quando começar: o segundo clique encontra o trabalho andando e é recusado
    t.estado = "rodando";
    this.guardar(t);
    this.enfileirar({ id: randomUUID(), texto: `[Armes, muitos itens] O usuário viu o custo e deixou a lista seguir.\n\nPedido do usuário:\n${comecoEFim(t.ctx.pedido, 3000, 1000)}`, trabalho: t.id, interna: true });
    return undefined;
  }

  // ---------------------------------------------------------------- Máximo: do plano ao fim de um marco

  /** Em que etapa o trabalho começa, ou continua. Conferência interrompida volta ao Chefe, que a chama de novo ao encerrar. */
  private etapaDeAgora(t: TrabalhoSalvo): EtapaTrabalho {
    if (!TABELA_NIVEIS[t.nivel].plano) return "fazer";
    if (!t.plano?.aprovacao) return antesDoOk(t) ? t.etapa : "entender";
    return t.etapa === "conferir" || t.etapa === "entregar" ? "corrigir" : t.etapa;
  }

  /** Aplica um evento do plano no trabalho vivo e salva. Devolve por que ele não cabe, se for o caso. */
  private passo(x: Execucao, ev: EventoDoPlano): string | undefined {
    const p = proximaEtapa(x.t, ev);
    if (!p.ok) return p.erro;
    // o objeto é o mesmo que a execução e o contexto seguram
    Object.assign(x.t, p.trabalho);
    this.anotar(x);
    return undefined;
  }

  /** O que cabe agora vai ao Chefe no próximo turno, uma vez só: o aviso novo toma o lugar do que ele ainda não leu. */
  private avisarEtapa({ t, ctx }: Execucao) {
    tirarAvisos(ctx, ETAPA);
    const texto = instrucaoDaEtapa(t);
    if (texto) (ctx.avisos ??= []).push(texto);
  }

  /** Os especialistas como o condutor os vê. Quem só o app chama não entra no plano. */
  private instalados(): EspecialistaInstalado[] {
    return this.h.especialistas().filter((e) => !SO_O_APP_CHAMA.includes(e.id)).map((e) => {
      const falta = this.equipe.desligados.has(e.id) ? "foi desligado nesta conversa porque falhou" : especialistaIndisponivel(this.h, e);
      return { id: e.id, nome: e.nome, grupo: grupoPadrao(e), escrita: e.escrita, ...(falta ? { indisponivel: falta } : {}) };
    });
  }

  private custoDoAgente(nivel: Nivel): CustoDoAgente {
    const doChefe = this.h.modeloDoChefe?.();
    const modeloDoChefe = this.escolha.modelo ?? (doChefe && "modelo" in doChefe ? doChefe.modelo : undefined);
    return (id) => {
      const e = this.h.especialistas().find((y) => y.id === id);
      const modelo = id === CHEFE ? modeloDoChefe : e && modeloExplicito(e.modelo);
      const turnos = id === CHEFE ? TABELA_NIVEIS[nivel].turnos : e?.maxTurnos;
      const preco = modelo ? this.h.preco?.(modelo) : undefined;
      return turnos === undefined ? undefined : { turnos, ...(preco ? { preco } : {}) };
    };
  }

  /** A mesma ferramenta em todos os níveis, como `contrato`. */
  private proporPlano(x: Execucao): FerramentaDaConversa {
    return {
      tool: TOOL_PROPOR_PLANO,
      run: async (a) => {
        const { t, ctx, signal } = x;
        if (!ctx.regras?.plano) return NAO_PRECISA;
        if (x.pergunta) return "erro: já há uma pergunta esperando resposta";
        if (signal.aborted) return "erro: interrompido";
        const r = proporPlano(t, a, { especialistas: this.instalados(), custo: this.custoDoAgente(t.nivel) });
        // também na recusa: ela fica lembrada
        Object.assign(t, r.trabalho);
        this.anotar(x);
        if (!r.ok) return r.texto;
        const volta = await this.levarPlano(x);
        return volta === undefined ? { text: "ok: o plano está com o usuário. Encerre agora; nada anda até ele responder.", encerrar: true } : volta;
      },
    };
  }

  /** O plano aceito vai ao crítico e depois ao usuário. Um texto = ele volta ao Chefe antes; `undefined` = o cartão abriu. */
  private async levarPlano(x: Execucao): Promise<string | undefined> {
    const { t, ctx, signal } = x;
    if (esperaCritico(t)) {
      this.h.evento({ type: "narration", text: "Alguém que não viu a conversa lê o plano antes de você." });
      const c = await this.revisao.criticarPlano(ctx, signal);
      if (signal.aborted) return "erro: interrompido";
      this.h.registro.disparo(ctx.raiz, `crítica do plano: ${c.motivo ?? plural(c.achados.length, "achado", "achados")}`);
      const erro = this.passo(x, c.motivo === undefined ? { tipo: "critica", achados: c.achados } : { tipo: "critico-falhou", motivo: c.motivo });
      if (erro) return `erro: ${erro}`;
    }
    if (t.etapa !== "aprovar" || !t.plano) return instrucaoDaEtapa(t);
    // a última porta: o que um comando mal lido gravou aparece no diff
    const foto = t.andamento?.foto ?? t.foto;
    const patch = foto ? await this.h.diff(foto).catch(() => undefined) : undefined;
    if (signal.aborted) return "erro: interrompido";
    const mudou = patch === undefined ? undefined : mudouForaDoPlano(patch, andamentoDe(t).aceitos);
    if (mudou) {
      this.h.registro.disparo(ctx.raiz, `mudou antes do ok: ${[...mudou.criados, ...mudou.mudados].slice(0, 10).join(", ")}`);
      const erro = this.passo(x, { tipo: "mudou-fora", mudou });
      return erro ? `erro: ${erro}` : instrucaoDaEtapa(t);
    }
    const sabidos = patch === undefined ? undefined : mudouForaDoPlano(patch);
    const segundo = this.revisao.segundo();
    x.pergunta = t.cartao = this.cartoes.cartaoDoPlano(t.plano, [
      ...(patch === undefined ? ["Não deu para conferir se algum arquivo do projeto já mudou, porque faltou a cópia de antes."] : []),
      ...(sabidos ? [`Já mudaram antes do seu ok: ${[...sabidos.criados, ...sabidos.mudados].slice(0, 10).join(", ")}.`] : []),
      ...("motivo" in segundo ? [`Só um revisor vai ler a mudança: ${segundo.motivo.replace(/\.$/, "")}.`] : []),
    ]);
    this.anotar(x);
    this.cartoes.abrirDoTrabalho(x.pergunta, t.id);
    return undefined;
  }

  /** O que a pessoa respondeu no cartão do plano. Com `erro`, ele continua aberto. */
  private responderPlano(id: string, r: RespostaAoPlano, mais: Pick<NaFila, "imagens" | "anexos" | "fala" | "entendida"> & { id?: string } = {}): { erro: string } | { plano?: TrabalhoSalvo["plano"]; enviada?: ReturnType<Conversa["enviar"]> } {
    const t = this.ler(id);
    if (!t?.plano || t.etapa !== "aprovar") return { erro: "este plano não espera mais resposta" };
    if (r.escolha === OPCOES_PLANO.parar) {
      const p = this.agir(id, "parar");
      return p.ok ? {} : { erro: p.motivo };
    }
    if (r.escolha !== OPCOES_PLANO.aprovar && r.escolha !== OPCOES_PLANO.mudar) return { erro: `escolha ${Object.values(OPCOES_PLANO).join(", ")}` };
    const mudar = r.escolha === OPCOES_PLANO.mudar;
    const texto = r.texto.trim();
    if (mudar && !texto) return { erro: "escreva o que mudar no plano" };
    const falta = this.semVerba();
    if (falta) return { erro: falta.motivo };
    const p = mudar
      ? proximaEtapa(t, { tipo: "pedir-mudanca" })
      : aplicarAprovacao(t, r.marcados ?? t.plano.equipe.filter((e) => e.marcado).map((e) => e.id), texto, { especialistas: this.instalados(), agora: this.agora() });
    if (!p.ok) return { erro: p.erro };
    const cartao = t.cartao?.id ?? "";
    Object.assign(t, p.trabalho);
    delete t.cartao;
    // já aqui, e não quando começar: o segundo clique encontra o trabalho andando e é recusado
    t.estado = "rodando";
    // já no pedido: se o app fechar antes de o Chefe ler, a mudança não se perde. A execução que abriu o cartão pode estar fechando, e
    // é o contexto dela que fica salvo
    if (mudar) (this.atual?.t === t ? this.atual.ctx : t.ctx).pedido += `\nMudança pedida no plano: ${texto}`;
    this.guardar(t);
    if (mudar) return { enviada: this.receber(`Mudança pedida no plano: ${texto}`, { ...mais, continua: cartao, trabalho: t.id, escrito: texto, noPedido: true }) };
    const sairam = t.plano!.equipe.filter((e) => e.serve && !e.marcado).map((e) => e.id);
    this.enfileirar({
      id: randomUUID(),
      texto: `[Armes, plano aprovado] O usuário aprovou o plano, versão ${t.plano!.versao}.${sairam.length ? ` Ele tirou ${sairam.join(", ")}: o que era deles é seu, e eles não podem ser chamados.` : ""}\n\nPedido do usuário:\n${comecoEFim(t.ctx.pedido, 3000, 1000)}`,
      trabalho: t.id,
      escrito: texto,
      interna: true,
      aprovou: true,
    });
    return { plano: t.plano };
  }

  /** A ferramenta `delegar` do Chefe. No Máximo, a etapa diz quem pode ser chamado, e o plano, onde ele grava. */
  private async delegar(x: Execucao, a: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
    const { t, ctx } = x;
    const e = ctx.regras?.plano ? this.instalados().find((y) => y.id === String(a.agente ?? "").trim()) : undefined;
    if (ctx.regras?.plano && SO_O_APP_CHAMA.includes(String(a.agente ?? "").trim())) return "erro: quem chama este é o Armes, na hora certa";
    // fora do Máximo, ou nome que não existe: a delegação responde
    if (!e) return (await this.delegacao.executar(a, ctx, signal)).texto;
    const pode = podeDelegar(t, e);
    const { etapa } = t;
    if (!pode.ok) {
      const trabalhando = t.plano?.partes.some((p) => p.autor === e.id && x.partes.has(p.id));
      if (!e.indisponivel || trabalhando || this.passo(x, { tipo: "indisponivel", agente: e.id })) return `erro: ${pode.motivo}`;
      this.avisarEtapa(x);
      return `erro: ${pode.motivo}. O plano segue sem ele: ${etapa === "construir" ? "o que era dele agora é seu" : "não espere o desenho dele"}`;
    }
    if (etapa === "construir") await this.partesDoChefe(x);
    const depoisDoOk = etapa === "construir" || etapa === "corrigir";
    const p = depoisDoOk ? pedidoDeParte(t, e, String(a.tarefa ?? "")) : { partes: [], reforco: false };
    if ("erro" in p) return `erro: ${p.erro}`;
    const ids = p.partes.map((y) => y.id);
    const andando = ids.filter((id) => x.partes.has(id));
    if (andando.length) return `erro: ${andando.join(" e ")} já está com um especialista`;
    // antes de esperar: quatro leitores pedidos no mesmo turno contam um por um
    const leitor = etapa === "entender" && e.grupo === "ler";
    if (leitor) this.passo(x, { tipo: "leitor" });
    for (const id of ids) x.partes.add(id);
    try {
      const r = await this.delegacao.executar({ ...a, ...("gravaEm" in p && p.gravaEm ? { grava_em: p.gravaEm } : {}) }, ctx, signal, {
        ...(ids.length ? { doPlano: true } : {}),
        ...(p.reforco ? { modelo: { modelo: "pesado", esforco: "high" } } : {}),
      });
      if (!r.id && leitor && t.andamento) t.andamento.leitores--;
      // recusado, parado ou sem saldo não é tentativa dele
      if (!r.id || r.parou === "usuario" || r.parou === "mes" || r.parou === "tempo") return r.texto;
      if (etapa === "desenhar" && !this.passo(x, { tipo: "desenho", agente: e.id, entregou: r.estado !== "falhou" })) this.avisarEtapa(x);
      if (!ids.length) return r.texto;
      const passou = r.estado === "ok";
      for (const id of ids) this.passouParte(x, id, passou);
      const doChefe = p.partes.filter((y) => quemFaz(t, y).tentativa === "chefe-assume");
      if (!passou && doChefe.length) {
        // as três tentativas valem uma falha dele na conversa
        const esp = this.h.especialistas().find((y) => y.id === e.id);
        if (esp) this.equipe.contarFalha(esp);
      }
      this.avisarEtapa(x);
      const quais = ids.join(" e ");
      return `${r.texto}\n\nParte ${quais}: ${passou ? "pronta" : `ainda não está pronta, porque a entrega foi "${r.estado}"`}.`;
    } finally {
      for (const id of ids) x.partes.delete(id);
    }
  }

  /** Com a última parte pronta, a etapa continua: o Chefe junta tudo, e só quando ele encerra o app confere. */
  private passouParte(x: Execucao, id: string, passou: boolean) {
    const erro = this.passo(x, { tipo: "parte", id, passou });
    if (!erro && x.t.etapa === "conferir") this.etapa(x, "construir");
  }

  /** As partes do Chefe ficam prontas quando ele gravou nelas e o último comando de conferência, depois disso, deu certo. */
  private async partesDoChefe(x: Execucao) {
    const { t, ctx } = x;
    const minhas = partesQueFaltam(t).filter((p) => quemFaz(t, p).agente === CHEFE);
    if (!minhas.length || !x.feito) return;
    const depois = x.feito.rodados.slice(x.feito.rodadosAntesDaUltimaGravacao);
    const conferem = depois.filter((r) => !bashSoLe(r.comando));
    if (!/\[exit 0\]\s*$/.test((conferem.at(-1) ?? depois.at(-1))?.saida ?? "")) return;
    const foto = t.andamento?.foto ?? t.foto;
    const patch = foto ? await this.h.diff(foto).catch(() => undefined) : undefined;
    const mudados = patch === undefined ? undefined : arquivosDoDiff(patch);
    // na ordem das ondas: a que depende de outra vem depois dela
    for (const p of ondasDePartes({ partes: minhas }, andamentoDe(t).marco).flat()) {
      const areas = areasDasPartes([p]);
      if (mudados ? !mudados.some((a) => matchWritePath(a, areas)) : !ctx.escreveu) continue;
      if (p.depende.every((d) => andamentoDe(t).prontas.includes(d))) this.passouParte(x, p.id, true);
    }
  }

  /**
   * O Chefe quer encerrar no meio do plano. Um texto o traz de volta, `null` deixa parar como está, e `undefined` = tudo do marco
   * foi entregue, e o app confere.
   */
  private async fimDaEtapa(x: Execucao): Promise<string | null | undefined> {
    const { t } = x;
    if (t.etapa === "entender" || x.pergunta) return null;   // pergunta simples: sem gravar, não há plano
    const cobrar = (texto: string) => {
      if (x.cobrou === texto) return null;
      x.cobrou = texto;
      return texto;
    };
    if (antesDoOk(t)) return cobrar(`${instrucaoDaEtapa(t)}\nO plano ainda não foi para o usuário, e sem ele nada é construído.`);
    if (t.etapa === "construir") await this.partesDoChefe(x);
    if (t.etapa !== "desenhar" && t.etapa !== "construir") return undefined;
    const falta = this.passo(x, { tipo: "encerrou" });
    if (!falta) return undefined;
    return cobrar(`${instrucaoDaEtapa(t)}\nAinda não acabou: ${falta}.${t.etapa === "construir" ? " Das suas, rode o teste depois da última gravação." : ""}`);
  }

  /**
   * Testes e provas passaram: agora quem decide o que foi recusado, quem revisa e quem relê o conserto. Um texto devolve o trabalho ao
   * Chefe, enquanto couber correção; `null` com um grave em aberto para o trabalho, e o marco não fecha.
   */
  private async fecharMarco(x: Execucao, patch: string | undefined, testes: ResultadoDeTeste[] | undefined, antes?: string): Promise<string | null> {
    const { t, ctx, signal } = x;
    const primeira = !this.jaLida(t);
    const jaFeitas = t.revisoes.length;
    const confirmados = await this.desempatar(x, patch);
    if (signal.aborted) return null;
    // o que foi confirmado se corrige antes de pagar a releitura
    const lido = confirmados ?? (await this.revisar(x, patch, testes));
    if (signal.aborted) return null;
    // o botão pode ter vindo enquanto eles liam
    if (t.simplificar) {
      this.marcoConferido(x);
      return null;
    }
    const volta = [antes, lido].filter(Boolean).join("\n\n");
    const graves = gravesAbertos(this.revisoesDoMarco(t)).length > 0;
    if (volta) {
      // a primeira leitura não é correção: quem gasta uma é o defeito que voltou depois dela
      if (primeira || t.etapa === "conferir" || !graves) return volta;
      this.passo(x, { tipo: "corrigido", graveAberto: true });
      if (t.etapa !== "corrigir") return null;
      t.contadores.correcoes++;
      this.anotar(x);
      return volta;
    }
    const naoLeram = !this.jaLida(t) && !!ctx.semRevisao && ctx.semRevisao !== SEM_VERBA_PARA_REVISAR;
    // a reserva impede o gasto de chegar ao limite: quem leria pode não caber no mês com ele ainda abaixo
    const porSaldo = [x.semDecisao, ...(naoLeram ? [ctx.semRevisao] : []), ...t.revisoes.slice(jaFeitas).filter((r) => r.foco === "correcao").map((r) => r.motivo)].some(foiPorSaldo);
    const falta = graves || naoLeram ? (this.semVerba() ?? (porSaldo ? { motivo: PAROU_MES, mes: true } : undefined)) : undefined;
    if (falta) {
      // com saldo, o marco continua daqui, em vez de fechar sem quem o lesse
      x.parada = falta.mes ? { parou: "mes", motivo: PAROU_MES } : { parou: "outro", motivo: falta.motivo };
      return null;
    }
    if (graves || t.contrato?.itens.some((i) => jaVale(i, marcoQueVale(t)) && i.situacao === "não concluído")) return null;
    this.marcoConferido(x);
    return this.proximoMarco(x);
  }

  private marcoConferido(x: Execucao) {
    this.passo(x, x.t.etapa === "conferir" ? { tipo: "conferido", aCorrigir: false } : { tipo: "corrigido", graveAberto: false });
  }

  /** Grave que o Chefe recusou vai a quem não é parte da conversa. Um texto = ele confirmou, e o Chefe corrige. */
  private async desempatar(x: Execucao, patch: string | undefined): Promise<string | undefined> {
    const { t, ctx, signal } = x;
    delete x.semDecisao;
    const revisoes = this.revisoesDoMarco(t);
    const n = semDesempate(revisoes).length;
    if (!n) return undefined;
    this.h.evento({ type: "narration", text: "Discordei de um defeito grave. Quem não participou da conversa abre o código e decide." });
    const { confirmados, faltou } = await this.revisao.desempatar(ctx, revisoes, { ...(patch !== undefined ? { patch } : {}), signal });
    this.anotar(x);
    this.h.registro.disparo(ctx.raiz, `conferente: ${plural(n, "achado", "achados")}, ${plural(confirmados.length, "confirmado", "confirmados")}${faltou ? `; sem decisão: ${faltou}` : ""}`);
    if (faltou) x.semDecisao = faltou;
    return confirmados.length ? textoDoDesempate(confirmados) : undefined;
  }

  /** O marco passou em tudo, e a etapa é `entregar`. Se há outro, e saldo, ele começa na mesma execução. */
  private async proximoMarco(x: Execucao): Promise<string | null> {
    const { t, ctx } = x;
    const marco = marcoQueVale(t);
    const feito = t.plano?.marcos.find((m) => m.n === marco);
    if (this.passo(x, { tipo: "marco-entregue" }) || !feito) return null;
    const foto = await this.serializarSnapshot(() => this.h.snapshot(`antes do marco ${marco + 1}`));
    if (foto) t.andamento = { ...andamentoDe(t), foto };
    x.revisou.clear();
    delete x.fotoDaRevisao;
    delete x.ultimaFalha;
    delete x.cobrou;
    x.usos = 0;
    this.anotar(x);
    const falta = this.semVerba();
    this.h.mensagem({ id: randomUUID(), from: "ai", system: true, trabalho: t.id, t: `Etapa ${marco} de ${t.plano!.marcos.length} pronta: ${feito.titulo}. Já funciona: ${feito.funciona.replace(/\.$/, "")}. ${falta ? "A próxima ainda não começou." : "Sigo para a próxima."}` });
    if (falta) {
      x.parada = falta.mes ? { parou: "mes", motivo: PAROU_MES } : { parou: "outro", motivo: falta.motivo };
      return null;
    }
    tirarAvisos(ctx, ETAPA);
    return instrucaoDaEtapa(t);
  }

  // ---------------------------------------------------------------- fim de uma execução

  /** O app está fechando: guarda onde parou, sem conferir nem dizer que a pessoa parou. Quem reabrir vê o Continuar. */
  private async interromper(x: Execucao, vivo: ReturnType<typeof textoAoVivo>) {
    const { t, ctx } = x;
    vivo.guardar();
    if (x.pergunta) t.estado = estadoDaEspera(x.pergunta);
    else {
      t.estado = "parado";
      t.interrompido = true;
      t.motivo = FECHOU_NO_MEIO;
    }
    this.anotar(x);
    this.h.registro.fechar(ctx.raiz, { estado: "parado", entrega: { motivo: FECHOU_NO_MEIO } });
    // por último, porque é o que demora: sem isto, ao continuar, a pasta passaria por mexida por fora
    await x.hash;
    const patch = t.foto ? await this.h.diff(t.foto).catch(() => undefined) : undefined;
    this.anotarPasta(t, patch);
    this.salvar(t);
    if (x.avisado && t.foto && patch !== undefined) this.guardarPasta(t.foto, patch);
  }

  /** Confere o que faltou, decide em que estado o trabalho fica, monta o recibo e diz ao usuário. */
  private async encerrar(x: Execucao, fim: Fim, vivo: ReturnType<typeof textoAoVivo>) {
    const { t, ctx, signal } = x;
    if (fim.parou === "usuario" || fim.erro) vivo.guardar();
    // no Máximo a etapa diz onde continuar
    if (!ctx.regras?.plano) this.etapa(x, "entregar");
    const semOk = !!ctx.regras?.plano && !t.plano?.aprovacao;
    const { notas, ...conferido }: Conferido & { notas: string[] } = semOk ? { notas: [] } : await this.conferencia
      .fecharConferencias(t.foto, ctx, signal, { parado: fim.parou === "usuario", perguntou: !!x.pergunta, antesDoFim: !!fim.parou })
      .catch((): Conferido & { notas: string[] } => ({ notas: ["Não conferido: a conferência também falhou."] }));
    await x.hash;
    const patch = t.foto ? await this.h.diff(t.foto).catch(() => undefined) : undefined;
    this.anotarPasta(t, patch);
    if (t.diffHash && t.diffHash === x.revisadaEm) ctx.revisado = true;
    if (x.avisado && t.foto && patch !== undefined) this.guardarPasta(t.foto, patch);
    if (this.suspensa && signal.aborted) return this.interromper(x, vivo);
    this.fecharItensDeTela(x, patch);
    // Parar pode cair com o laço já terminado, no meio da conferência
    const parou = signal.aborted ? "usuario" : fim.parou;
    if (parou === "outro") t.motivo = fim.erro ? motivoDoErro(fim.erro) : traduzirParada(fim.motivo);
    this.retrato(x);
    x.t.ctx = paraSalvar(ctx);
    // o que este trabalho guardava já não segura o mês: o recibo diz se quem o parou foi o limite ou o que é de outro
    for (const id of [ctx.reservaMes, ctx.reservaRevisao]) if (id) this.h.mes?.soltar(id);
    const cartao = this.decidirEstado(x, parou, patch, conferido);
    this.anotar(x);

    this.h.registro.fechar(ctx.raiz, {
      estado: parou === "usuario" ? "parado" : fim.erro ? "falhou" : parou || notas.length ? "parcial" : "ok",
      entrega: { ...(fim.erro ? { erro: fim.erro } : { resposta: clip(fim.resposta, 4000), motivo: fim.motivo }), ...(notas.length ? { emAberto: notas } : {}) },
    });
    const falhou = fim.parou !== "usuario" && fim.erro ? mensagemDeFalha("terminar", fim.erro) : undefined;
    const semResposta = fim.parou === "usuario" ? oQueFicou(this.deixouGravado(t)) : (falhou?.t ?? "");
    // que parou, o recibo diz
    const aviso = semResposta || (signal.aborted && this.h.trabalhos && t.recibo) ? "" : signal.aborted ? "_Parado durante a conferência._" : parou ? `_Parei antes do fim: ${traduzirParada(fim.motivo)}._` : "";
    // com o trabalho salvo, quem diz o que ficou em aberto é o recibo; numa pergunta ele ainda não existe. Sem nada em aberto, ou
    // em mensagem do app, que a tela não lê como markdown, ele vai só no campo dele
    const fechamento = !this.h.trabalhos || !t.recibo ? emAberto(notas) : semResposta || tudoConferido(t.recibo) ? "" : textoDoRecibo(t.recibo);
    const texto = [semResposta || fim.resposta, aviso, fechamento].filter(Boolean).join("\n\n");
    // depois de uma pergunta sem texto, o que sobra são os avisos do app, não uma fala do chefe
    const system = !!semResposta || (!!x.pergunta && !fim.resposta);
    // o recibo é do fim do trabalho: numa pergunta ele ainda não acabou. Com cartão, quem tem os botões é o cartão
    const acoes = t.estado === "esperando_resposta" || t.estado === "esperando_plano" ? [] : this.acoes(t);
    if (texto || t.recibo)
      this.h.mensagem({ id: (semResposta ? undefined : vivo.fechar()) ?? randomUUID(), from: "ai", ...(system ? { system: true } : {}), t: texto, ...(falhou ? { falha: falhou.falha } : {}), trabalho: t.id, ...(t.recibo ? { recibo: t.recibo } : {}), ...(acoes.length ? { acoes } : {}) });
    this.mostrarContrato(x);
    if (cartao) this.cartoes.abrirDoTrabalho(cartao, t.id);
  }

  /** Estado, limite e recibo do trabalho; devolve o cartão `limite` quando o usuário precisa decidir. */
  private decidirEstado(x: Execucao, parou: Fim["parou"], patch: string | undefined, conferido: Conferido): CartaoConversa | undefined {
    const { t } = x;
    if (parou !== "usuario" && x.pergunta) {
      t.estado = estadoDaEspera(x.pergunta);
      return undefined;
    }
    delete t.cartao;
    if (parou === "mes") t.limite = "mes";
    t.estado = parou === "usuario" || parou === "outro" ? "parado" : parou === "mes" ? "esperando_limite" : parou ? "nao_concluido" : "concluido";
    const recibo = this.recibo(x, patch, conferido);
    // o Chefe encerrou: quem diz se está pronto é o que ficou em aberto
    if (!parou) t.estado = recibo.estado;
    t.recibo = recibo;
    if (t.simplificar || (t.estado !== "concluido" && t.estado !== "nao_concluido")) return undefined;
    const base = TABELA_NIVEIS[t.nivel];
    const { novas, semSaber } = compararTestes(t.ctx.testesDeAntes, conferido.testes ?? []);
    const semProva = !!t.contrato?.itens.some((i) => i.situacao === "não concluído");
    // nos outros níveis ele só sai no recibo; aqui a pessoa pode mandar tentar de novo
    const grave = !!base.plano && gravesAbertos(t.revisoes).length > 0;
    const falhando = novas.length + semSaber.length > 0 || semProva || grave;
    const daConta = limitesBatidos(t, base);
    // a mesma falha repetida encerra as correções antes de a cota acabar
    const batidos = LIMITES_DO_CARTAO.filter((l) => (l === "correcoes" ? falhando && (x.mesmaFalha || daConta.includes(l)) : daConta.includes(l)));
    if (!batidos.length) {
      const { marco } = andamentoDe(t);
      if (!parou && t.plano?.aprovacao && (grave || partesQueFaltam(t).length || t.plano.marcos.some((m) => m.n > marco))) {
        // parado, e não encerrado: falta parte do que a pessoa aprovou, e ela pode mandar continuar
        t.estado = "parado";
        t.motivo = grave ? `ficou um defeito grave em aberto${x.semDecisao ? `, e ninguém decidiu se ele existe: ${x.semDecisao}` : ""}` : "o Chefe encerrou antes de terminar o plano";
        t.recibo = this.recibo(x, patch, conferido);
      }
      return undefined;
    }
    t.limite = batidos[0];
    // de novo, agora que se sabe o limite: é ele o motivo que o recibo dá
    t.recibo = this.recibo(x, patch, conferido);
    t.estado = "esperando_resposta";
    const resta = novas.length || semSaber.length ? "os testes continuam falhando" : semProva ? "um item do contrato continua falhando" : grave ? "um defeito grave continua em aberto" : "os testes continuam falhando";
    return (t.cartao = this.cartaoDoLimite(t, batidos, resta));
  }

  private cartaoDoLimite(t: TrabalhoSalvo, batidos: LimiteBatido[], resta: string): CartaoConversa {
    const r = comCotas(TABELA_NIVEIS[t.nivel], t.contadores.cotas);
    const c = t.contadores;
    const acoes = this.acoes(t);
    const subir = acoes.find((a) => a.acao === "subir-nivel");
    const pronto = t.recibo?.estado === "concluido";
    const frases = batidos.map((l) => LIMITE_EM_FRASE[l]({ ...r, correcoes: c.correcoes, resta })).join("; ");
    const uso: Record<LimiteBatido, string> = {
      tempo: `${Math.round(c.tempoAtivoMs / 60_000)} de ${r.minutos} min`,
      turnos: `${c.turnos} de ${r.turnos}`,
      correcoes: `${c.correcoes} de ${r.correcoes}`,
      delegacoes: `${c.delegacoes} de ${r.delegacoes}`,
      mes: "",
    };
    const rotulo = (a: AcaoTrabalho) => acoes.find((b) => b.acao === a)?.rotulo;
    const recomendada = pronto ? rotulo("entregar") : (subir?.rotulo ?? rotulo("continuar"));
    return {
      id: `cl-${randomUUID()}`,
      q: "Como seguimos?",
      opts: acoes.map((a) => a.rotulo),
      ...(recomendada ? { recomendada } : {}),
      kind: "limite",
      texto: `${frases[0].toUpperCase()}${frases.slice(1)}. ${pronto ? "O trabalho terminou mesmo assim." : "O que já foi feito está na pasta, e o recibo diz o que foi conferido."}`,
      explica: Object.fromEntries(acoes.flatMap((a) => (a.explica ? [[a.rotulo, a.explica]] : []))),
      limite: { qual: batidos[0], uso: uso[batidos[0]], ...(subir ? { subirPara: nivelAcima(t.nivel) } : {}) },
    };
  }

  /** Nós do registro de todas as execuções deste trabalho, do Chefe e dos especialistas. */
  private nosDoTrabalho(t: TrabalhoSalvo) {
    return this.h.registro.nos(this.h.projeto, 1000).filter((n) => t.mensagens.includes(n.mensagem));
  }

  /** Quem trabalhou nele e quanto gastou, para o recibo. */
  private agentesDo(t: TrabalhoSalvo): Recibo["agentes"] {
    const nomes = this.nomesDosEspecialistas();
    return this.nosDoTrabalho(t)
      .filter((n) => n.turnos > 0)
      .map((n) => ({ agente: n.agente, nome: n.agente === "principal" ? this.h.nomeChefe() : (nomes[n.agente]?.nome ?? n.agente), modelo: n.modelo, custoUsd: n.custoUsd, turnos: n.turnos }));
  }

  private recibo({ t }: Execucao, patch: string | undefined, conferido: Conferido): Recibo {
    const fora = foraDoDiff(this.h.dir(), t, patch);
    return montarRecibo({
      trabalho: t,
      ...(fora.length ? { foraDoDiff: fora } : {}),
      agentes: this.agentesDo(t),
      ...(patch !== undefined ? { patch } : {}),
      ...conferido,
      tela: { vista: this.delegacao.telas.length > 0, ...(this.h.desktop ? {} : { motivo: "este app não consegue abrir a tela" }) },
      ...(t.pastaIncerta ? { pastaPodeTerMudado: true } : {}),
      ...(this.h.mes ? { mes: this.h.mes.uso() } : {}),
      ...(this.h.mes?.uso().simulado ? { simulado: true } : {}),
    });
  }

  private serializarSnapshot<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.filaSnapshot.then(fn, fn);
    this.filaSnapshot = p.catch(() => undefined);
    return p;
  }
}
