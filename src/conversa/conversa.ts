import { createHash, randomUUID } from "node:crypto";
import type { ImageContent, Message } from "@earendil-works/pi-ai";
import { runAgentLoop, type ToolOutput, type TurnUsage } from "../agent/loop.js";
import { estimarAgente, estimarTurno, LimiteMensalError, PRECO_PADRAO } from "../core/conta-mes.js";
import { toolOutcome } from "../core/tool-events.js";
import { Cartoes, type Nucleo } from "./cartoes.js";
import { bashSoLe, Conferencia, emAberto, pedeRevisao, type Conferido } from "./conferencia.js";
import { Delegacao } from "./delegacao.js";
import { roteiroPrincipal } from "./demo.js";
import { TOOL_DELEGAR } from "./entrega.js";
import { citadosComArroba, Equipe } from "./equipe.js";
import { aPartirDePadrao, grupoPadrao, type Especialista } from "./especialistas.js";
import { eventoFerramenta, fraseDeAndamento, resumoDoTrabalho, resumoFerramenta, textoAoVivo, traduzirParada } from "./eventos.js";
import { dominioDe } from "./ferramentas/web.js";
import { CaixaDeFerramentas, especialistaIndisponivel, TOOL_PERGUNTAR, TOOL_TAREFAS, workspace } from "./ferramentas.js";
import { estimarTokens, podarHistorico, precisaResumir, resumirHistorico, trocarImagensAntigas } from "./historico.js";
import { lerNivel, nivelAcima, podeChamar, TABELA_NIVEIS, TETOS } from "./niveis.js";
import { blocoDeEstado, dia, impressaoDoPrefixo, lerPrefixo, preencherPrefixo, promptDoChefe, ramoDoGit, textoDoNivel, textoDoResumo, valoresDoPrefixo, type Estado, type PrefixoSalvo, type ValoresDoPrefixo } from "./prompt.js";
import { montarRecibo, textoDoRecibo } from "./recibo.js";
import { Revisao } from "./revisao.js";
import { arquivosDoDiff, compararTestes } from "./sinais.js";
import { acoesPossiveis, comCotas, doSalvo, limitesBatidos, paraSalvar, PAROU_MES, PAROU_TEMPO, Relogio, RepositorioMemoria } from "./trabalho.js";
import { clip, DEVOLVER, novoCtx, type AcaoTrabalho, type AutorConversa, type CartaoConversa, type EscolhaModelo, type EtapaTrabalho, type FerramentaDaConversa, type HostConversa, type LimiteBatido, type Mensagem, type ModeloEEsforco, type MsgCtx, type Nivel, type Recibo, type RepositorioTrabalhos, type TrabalhoSalvo } from "./tipos.js";

// quem está fora da pasta importa daqui; dentro dela, cada módulo importa do dono
export { diffNasAreas, portoesDoDiff } from "./conferencia.js";
export { areasSeCruzam } from "./delegacao.js";
export { podarHistorico } from "./historico.js";
export { driverComReserva } from "./modelos.js";
export { TETOS } from "./niveis.js";
export { DEVOLVER, ESFORCOS } from "./tipos.js";
export type { AutorConversa, CartaoConversa, CatalogoSkills, EscolhaModelo, Esforco, HostConversa, NivelConversa, SpecDriver } from "./tipos.js";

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
  /** veio de um botão: é um aviso do app ao Chefe, e não aparece no chat como fala da pessoa */
  interna?: boolean;
  /** o Chefe recebe o diff junto (subiu de nível) */
  comDiff?: boolean;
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
  /** a pergunta que ele deixou para o usuário */
  pergunta?: CartaoConversa;
  /** os testes de antes da primeira gravação: quem for gravar espera por eles */
  testesDeAntes?: Promise<void>;
  /** a última falha de teste que voltou ao Chefe */
  ultimaFalha?: string;
  /** ela se repetiu igual: não adianta devolver de novo */
  mesmaFalha?: boolean;
  /** o Chefe abriu a tela do projeto depois da última gravação */
  viuTela?: boolean;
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

/** Por que uma execução não começa. `mes`: dá para continuar depois, quando houver saldo. */
interface NaoComeca { motivo: string; mes?: boolean }

const hashDoDiff = (patch: string | undefined) => (patch === undefined ? undefined : createHash("sha256").update(patch.trim()).digest("hex"));
const SEM_MUDANCA = hashDoDiff("");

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

const tudoConferido = (r: Recibo) => r.estado === "concluido" && r.itens.every((i) => i.situacao === "conferido por comando" || i.situacao === "conferido na tela" || i.situacao === "revisado");

const ehLocal = (url: string) => URL.canParse(url) && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(url).hostname);

/** Pedido longo por inteiro nas duas pontas: a resposta dada a uma pergunta entra no fim dele. */
const comecoEFim = (s: string, comeco: number, fim: number) => (s.length > comeco + fim ? `${s.slice(0, comeco)}\n[...]\n${s.slice(-fim)}` : s);

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** O que acabou, em frase para quem não programa. `r`: as regras do nível já com as cotas; `correcoes` são as que ele chegou a fazer. */
const LIMITE_EM_FRASE: Record<LimiteBatido, (r: { turnos: number; minutos: number; correcoes: number; delegacoes: number }) => string> = {
  tempo: (r) => `o tempo deste nível acabou (${r.minutos} min)`,
  turnos: (r) => `os ${r.turnos} passos deste nível acabaram`,
  correcoes: (r) => `os testes continuam falhando depois de ${plural(r.correcoes, "tentativa de conserto", "tentativas de conserto")}`,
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
  /** trabalhos retomados depois de o app fechar no meio, com a pasta diferente da última vez que ele olhou */
  private pastaIncerta = new Set<string>();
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
    this.equipe = new Equipe(h, () => this.ocupado, () => ({ ...(this.atual ? { trabalho: this.retrato(this.atual) } : {}), processos: this.caixa.processos() }));
    this.cartoes = new Cartoes(h, this.equipe, (texto, extra) => this.receber(texto, extra), (id, escolha) => this.escolherNoLimite(id, escolha));
    this.caixa = new CaixaDeFerramentas(h);
    const n: Nucleo = {
      h,
      cartoes: this.cartoes,
      equipe: this.equipe,
      foto: (fn) => this.serializarSnapshot(fn),
      workspace: (signal, quem, o) => workspace(h, this.cartoes, signal, quem, o),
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
      ...(this.atual ? { trabalho: this.retrato(this.atual) } : {}),
    };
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
   * `ultracode` ainda não muda nada.
   */
  enviar(texto: string, extra: { imagens?: ImageContent[]; anexos?: string[]; escolha?: EscolhaModelo; nivel?: Nivel; soNesta?: boolean; ultracode?: boolean } = {}): { ok: true; queued?: boolean; position?: number; resposta?: boolean } {
    return this.receber(texto, extra);
  }

  private receber(texto: string, extra: Parameters<Conversa["enviar"]>[1] & { continua?: string; trabalho?: string; escrito?: string } = {}): ReturnType<Conversa["enviar"]> {
    if (extra.escolha) this.escolha = { ...extra.escolha };
    const direta = extra.continua ? undefined : [...this.cartoes.abertos.entries()].find(([, c]) => c.tipo === "especialista");
    if (direta) {
      const [id, c] = direta;
      this.h.mensagem({ id: randomUUID(), from: "me", t: texto, ...(extra.anexos?.length ? { anexos: extra.anexos } : {}) });
      this.cartoes.abertos.delete(id);
      this.liberarDominios(texto);
      this.h.fecharCartao(id, "resposta no chat");
      c.resolver({ escolha: "", texto });
      return { ok: true, resposta: true };
    }
    const m: NaFila = {
      id: randomUUID(),
      texto,
      ...(extra.imagens?.length ? { imagens: extra.imagens } : {}),
      ...(extra.anexos?.length ? { anexos: extra.anexos } : {}),
      ...(extra.ultracode ? { ultracode: true } : {}),
      // resposta continua no nível do trabalho dela; mensagem nova fica com o nível de quando foi enviada, mesmo na fila
      ...(extra.trabalho
        ? { trabalho: extra.trabalho, continua: extra.continua, escrito: extra.escrito ?? "" }
        : { nivel: extra.nivel ?? lerNivel(this.h.nivel()), ...(extra.soNesta ? { soNesta: true } : {}) }),
    };
    const naFila = this.ocupado;
    this.mostrar(m, naFila ? { queued: true } : {});
    if (naFila) return { ok: true, queued: true, position: this.fila.push(m) };
    void this.rodar(m);
    return { ok: true };
  }

  /** A fala da pessoa no chat. */
  private mostrar(m: NaFila, o: { queued?: boolean; discarded?: boolean } = {}) {
    if (!m.interna) this.h.mensagem({ id: m.id, from: "me", t: m.texto, ...o, ...(m.anexos ? { anexos: m.anexos } : {}), ...(m.nivel ? { nivel: m.nivel } : {}), ...(m.soNesta ? { soNesta: true } : {}) });
  }

  /** Resposta a um cartão aberto pela conversa. Devolve false se o cartão não é desta conversa. */
  responder(id: string, escolhas: string[], texto: string, _dados?: { marcados?: string[] }): boolean {
    if (this.cartoes.abertos.get(id)?.tipo === "especialista") this.liberarDominios(texto);
    return this.cartoes.responder(id, escolhas, texto);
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
  agir(id: string, acao: AcaoTrabalho, _o?: { texto?: string }): { ok: true } | { ok: false; motivo: string } {
    const nao = (motivo: string) => ({ ok: false as const, motivo });
    if (acao === "revisar-diff" || acao === "mudar-contrato") return nao("esta ação ainda não existe nesta versão");
    const t = this.ler(id);
    if (!t) return nao("esse trabalho não existe neste projeto");
    const botao = acoesPossiveis(t, this.acima(t)).find((b) => b.acao === acao);
    if (!botao) return nao(t.estado === "rodando" ? "este trabalho já está em andamento" : t.estado === "concluido" || t.estado === "nao_concluido" ? "este trabalho já terminou" : "isso não cabe no estado atual deste trabalho");
    switch (acao) {
      case "simplificar":
        t.simplificar = true;
        // na fila, o contexto salvo é o que a execução vai ler; rodando, é o da memória
        (this.atual?.t === t ? (this.atual.ctx.avisos ??= []) : t.ctx.avisos).push(AVISO_SIMPLIFICAR);
        this.guardar(t);
        return { ok: true };
      case "parar":
        if (this.atual?.t === t) this.parar();
        else {
          for (const m of this.fila) if (m.trabalho === t.id) this.mostrar(m, { discarded: true });
          this.fila = this.fila.filter((m) => m.trabalho !== t.id);
          this.pararSalvo(t, botao.rotulo);
          this.fecharSemModelo(t, "Parado. O que já foi gravado continua na pasta.");
        }
        return { ok: true };
      case "entregar": {
        const aberto = t.recibo?.itens.some((i) => i.situacao === "não concluído");
        this.fecharCartaoDo(t, botao.rotulo);
        t.estado = aberto ? "nao_concluido" : "concluido";
        if (t.recibo) {
          // parou num limite, mas nada ficou quebrado: entregue pelo usuário, está concluído
          const { motivo, ...resto } = t.recibo;
          t.recibo = { ...resto, estado: t.estado, ...(aberto && motivo ? { motivo } : {}) };
        }
        this.fecharSemModelo(t, aberto ? "Entregue como está. O recibo diz o que ficou sem resolver." : "Entregue como está.");
        return { ok: true };
      }
      case "continuar":
      case "subir-nivel": {
        const falta = this.semVerba();
        if (falta) return nao(falta.motivo);
        const deLimite = t.estado === "esperando_resposta";
        const para = acao === "subir-nivel" ? nivelAcima(t.nivel) : undefined;
        const texto = this.textoDaRetomada(t, para);
        if (para) {
          t.nivel = para;
          t.contadores = { turnos: 0, delegacoes: 0, correcoes: 0, tempoAtivoMs: 0, custoUsd: t.contadores.custoUsd, cotas: 1 };
        } else if (deLimite) t.contadores.cotas++;
        // com cota nova, a recusa de antes deixa de valer; senão o cartão abriria de novo sem ninguém ter pedido ajuda
        if (deLimite) delete t.ctx.faltouDelegacao;
        this.fecharCartaoDo(t, botao.rotulo);
        // já aqui, e não quando começar: o segundo clique encontra o trabalho rodando e é recusado
        t.estado = "rodando";
        this.guardar(t);
        const m: NaFila = { id: randomUUID(), texto, trabalho: t.id, interna: true, ...(para ? { comDiff: true } : {}) };
        if (this.ocupado) this.fila.push(m);
        else void this.rodar(m);
        return { ok: true };
      }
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
    for (const t of this.trabalhos.recuperar(this.h.projeto)) {
      if (t.cartao?.kind === "question" || t.cartao?.kind === "limite") {
        if (t.estado === "parado") {
          // o app fechou entre a pergunta e o fim da conferência: a pergunta vale mais que o botão Continuar
          t.estado = "esperando_resposta";
          delete t.motivo;
          this.salvar(t);
        }
        this.cartoes.abrirDoTrabalho(t.cartao, t.id);
      } else if (t.interrompido)
        // id fixo por execução: abrir o app várias vezes não repete o aviso, e fechar no meio de novo dá outro, no fim da conversa
        this.h.mensagem({ id: `interrompido-${t.id}-${t.mensagens.length}`, from: "ai", system: true, t: `O app fechou no meio deste trabalho: “${clip(t.ctx.pedido.replace(/\s+/g, " ").trim(), 160)}”. O que já foi gravado continua na pasta.`, trabalho: t.id, acoes: acoesPossiveis(t, this.acima(t)) });
    }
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
    this.fila = [];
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

  private acima(t: TrabalhoSalvo): { nivelAcima?: Nivel } {
    const n = nivelAcima(t.nivel);
    return n ? { nivelAcima: n } : {};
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
      t.recibo = { ...resto, estado: "parado", motivo: "Você pediu para parar." };
    }
    this.salvar(t);
  }

  /** Parado junto com o resto, sem ninguém clicar nele: sem esta mensagem, não sobraria no chat um botão para continuar. */
  private pararEAvisar(t: TrabalhoSalvo | undefined) {
    if (!t || this.atual?.t === t) return;
    this.pararSalvo(t);
    this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: `Parei “${clip(t.ctx.pedido.replace(/\s+/g, " ").trim(), 160)}”. O que já foi gravado continua na pasta.`, trabalho: t.id, acoes: acoesPossiveis(t, this.acima(t)) });
  }

  /** Mensagem de um trabalho que terminou por decisão do usuário, sem turno de modelo. */
  private fecharSemModelo(t: TrabalhoSalvo, texto: string) {
    this.guardar(t);
    this.esquecerSeAcabou(t);
    const acoes = acoesPossiveis(t, this.acima(t));
    this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: texto, trabalho: t.id, ...(t.recibo ? { recibo: t.recibo } : {}), ...(acoes.length ? { acoes } : {}) });
    this.h.terminou?.();
  }

  private esquecerSeAcabou(t: TrabalhoSalvo) {
    if (t.estado !== "concluido" && t.estado !== "nao_concluido") return;
    this.dominios.delete(t.id);
    this.pastaIncerta.delete(t.id);
  }

  /** Opção escolhida no cartão `limite`. Devolve o motivo quando não dá, e o cartão continua aberto. */
  private escolherNoLimite(id: string, escolha: string): string | undefined {
    const t = this.ler(id);
    const b = t && acoesPossiveis(t, this.acima(t)).find((x) => x.rotulo === escolha);
    if (!b) return "essa opção não vale mais para este trabalho";
    const r = this.agir(id, b.acao);
    return r.ok ? undefined : r.motivo;
  }

  /** O que o Chefe lê quando um botão o traz de volta: ele pode ter perdido o começo da conversa, então o pedido vai junto. */
  private textoDaRetomada(t: TrabalhoSalvo, para: Nivel | undefined): string {
    const n = TABELA_NIVEIS[para ?? t.nivel];
    const porque = para
      ? `O usuário passou este trabalho para o nível ${n.nome}. Os limites recomeçam: ${n.turnos} passos, ${n.minutos} minutos, ${n.delegacoes} pedidos a especialistas e ${plural(n.correcoes, "correção", "correções")}.`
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
    const frase = `Não comecei: ${n.motivo.replace(/\.$/, "")}.`;
    if (t) {
      // a resposta já dada não se perde: volta com o pedido quando ele continuar
      if (!m.interna) t.ctx.pedido += `\n${m.texto}`;
      delete t.cartao;
      delete t.limite;
      t.estado = n.mes ? "esperando_limite" : "parado";
      if (n.mes) t.limite = "mes";
      t.motivo = n.motivo;
      this.guardar(t);
      this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: frase, trabalho: t.id, acoes: acoesPossiveis(t, this.acima(t)) });
    } else this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: frase });
    this.descartarFila();
    this.h.terminou?.();
  }

  /** Cria o trabalho, ou traz de volta o que esperava, com o contexto desta execução. */
  private abrir(m: NaFila, salvo: TrabalhoSalvo | undefined, nivel: Nivel, signal: AbortSignal): Execucao {
    const raiz = `p-${m.id}`;
    const agora = this.agora();
    const novo = novoCtx(m.id, raiz, m.texto);
    const t: TrabalhoSalvo = salvo ?? {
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
      ctx: paraSalvar(novo),
      revisoes: [],
      criado: agora,
      atualizado: agora,
    };
    const ctx: MsgCtx = salvo ? doSalvo(salvo.ctx, { id: m.id, raiz, trabalho: t }) : { ...novo, trabalho: t, chamadosComArroba: new Map(), avisos: [] };
    if (salvo && !m.interna) ctx.pedido += `\n${m.texto}`;
    ctx.regras = TABELA_NIVEIS[t.nivel];
    // só a palavra da pessoa libera especialista e endereço; no texto de uma resposta, a pergunta e as opções são do modelo
    const escrito = m.interna ? "" : (m.escrito ?? (/^Resposta à pergunta “/.test(m.texto) ? "" : m.texto));
    const chamados = (ctx.chamadosComArroba ??= new Map());
    for (const id of citadosComArroba(escrito, this.h.especialistas().map((e) => e.id))) if (!chamados.has(id) && chamados.size < TETOS.especialistasPorArroba) chamados.set(id, 0);
    ctx.dominios = this.dominios.get(t.id) ?? ctx.dominios ?? new Set();
    for (const d of dominiosEscritos(escrito)) ctx.dominios.add(d);
    this.dominios.set(t.id, ctx.dominios);
    t.mensagens.push(m.id);
    t.raiz = raiz;
    t.estado = "rodando";
    t.etapa = "fazer";
    for (const k of ["limite", "cartao", "motivo", "recibo"] as const) delete t[k];
    return { t, ctx, signal, custoAntes: t.contadores.custoUsd, custo: 0, gravou: false, hash: Promise.resolve() };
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
        if (!igual) this.pastaIncerta.add(t.id);
        return;
      }
    }
    const mudou = t.foto ? t.diffHash !== undefined && t.diffHash !== SEM_MUDANCA : ctx.escreveu;
    const tinhaFoto = !!t.foto;
    const intacta = t.diffHash === SEM_MUDANCA;
    const foto = await this.serializarSnapshot(() => this.h.snapshot(`antes: ${clip(ctx.pedido.replace(/\s+/g, " "), 60)}`));
    if (foto) {
      t.foto = foto;
      t.diffHash = SEM_MUDANCA;
    } else {
      delete t.foto;
      delete t.diffHash;
    }
    // sem foto antes nem agora, a conferência não perdeu nada: ela continua valendo para a pasta inteira
    if (mudou && !ctx.revisado && (tinhaFoto || foto)) ctx.ficouSemRevisao = true;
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
    } else salvo.testesDeAntes = salvo.testesDeAntes.map((r) => (r.situacao === "passou" ? { ...r, situacao: "nao-rodou" } : r));
  }

  // ---------------------------------------------------------------- principal

  private async rodar(m: NaFila) {
    const salvo = m.trabalho ? this.ler(m.trabalho) : undefined;
    const nivel = salvo?.nivel ?? m.nivel ?? lerNivel(this.h.nivel());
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
    this.ocupado = true;
    this.equipe.tarefas = [];
    for (const [id, a] of this.equipe.ativos) if (a.estado !== "working" && a.estado !== "waiting") this.equipe.ativos.delete(id);
    this.ctrl = ctrl;
    if (e.reserva) x.ctx.reservaMes = e.reserva;
    this.atual = x;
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
      await this.encerrar(x, fim, vivo);
    } catch (err) {
      // nem o fim deu certo (disco cheio, pasta que sumiu): o usuário fica sabendo, e a conversa não trava
      const msg = err instanceof Error ? err.message : String(err);
      x.t.estado = "parado";
      x.t.motivo = `não consegui terminar: ${clip(msg, 300)}`;
      this.salvar(x.t);
      this.h.registro.fechar(x.ctx.raiz, { estado: "falhou", entrega: { erro: msg } });
      this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: `Não consegui terminar: ${clip(msg, 300)}`, trabalho: x.t.id, acoes: acoesPossiveis(x.t, this.acima(x.t)) });
    } finally {
      vivo.descartar();
      delete this.cartoes.espera;
      for (const id of [x.ctx.reservaMes, x.ctx.reservaRevisao]) if (id) this.h.mes?.soltar(id);
      for (const [id, c] of this.cartoes.abertos) if (c.tipo === "permissao") { this.cartoes.abertos.delete(id); this.h.fecharCartao(id, "Negar", "a execução terminou"); }
      this.ocupado = false;
      this.ctrl = undefined;
      this.atual = undefined;
      this.esquecerSeAcabou(x.t);
      if (this.equipe.tarefas.length && this.equipe.tarefas.every((t) => t.estado === "feito")) this.equipe.tarefas = [];
      this.equipe.emitirEquipe();
      this.h.terminou?.();
      const prox = this.fila.shift();
      if (prox) {
        this.mostrar(prox);
        void this.rodar(prox);
      }
    }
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
    const diff = m.comDiff && t.foto ? await this.h.diff(t.foto).catch(() => undefined) : undefined;
    const texto = diff?.trim() ? `${m.texto}\n\nO que já mudou na pasta neste trabalho:\n${clip(diff, 20_000)}` : m.texto;
    const ws = workspace(this.h, this.cartoes, signal, { nome: "Chefe" }, { rede: "perguntar" });
    const proprias: FerramentaDaConversa[] = [
      { tool: TOOL_PERGUNTAR, run: async (a) => this.perguntar(x, a) },
      { tool: TOOL_TAREFAS, run: async (a) => this.equipe.atualizarTarefas(a) },
      ...(especialistas.length ? [{ tool: TOOL_DELEGAR(especialistas), run: async (a, c) => (await this.delegacao.executar(a, ctx, c.signal)).texto } satisfies FerramentaDaConversa] : []),
    ];
    const conjunto = await this.caixa.montar({ quem: "Chefe", ctx, ws, signal, modelo: () => driver.model, proprias });
    ferramentas.push(...conjunto.tools.map((f) => f.name));
    const uso = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, turnos: 0 };
    const contar = (u: TurnUsage) => {
      x.custo += u.costUsd;
      uso.turnos++;
      for (const k of ["input", "output", "cacheRead", "cacheWrite"] as const) uso[k] += u[k];
      this.h.custo({ agente: "principal", papel: "chefe", modelo: driver.model, input: u.input, output: u.output, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite, custoUsd: u.costUsd, turnos: 1, ...(u.costSource ? { fonte: u.costSource } : {}) });
      this.h.registro.uso(ctx.raiz, { ...uso, custoUsd: x.custo, modelo: driver.model });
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
          dynamic: () => ctx.avisos?.splice(0).join("\n\n") || undefined,
          signal,
        },
        {
          exec: async (c, sig) => {
            const a = (c.arguments ?? {}) as { path?: unknown; command?: unknown; agente?: unknown };
            const bash = c.name === "bash";
            const grava = c.name === "write_file" || c.name === "edit_file" || (bash && !bashSoLe(String(a.command ?? "")));
            const passaAQuemGrava = c.name === "delegar" && especialistas.some((e) => e.id === a.agente && e.escrita.length > 0);
            if (grava || passaAQuemGrava) {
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
              if (!t.foto && x.gravou) ctx.conferido = undefined;
              if (grava || passaAQuemGrava || c.name.startsWith("mcp__")) x.viuTela = false;
              else if (c.name === "capturar_tela" && (this.h.veImagem?.(driver.model) ?? true) && conjunto.feito.capturas.slice(capturas).some((t) => ehLocal(t.url))) x.viuTela = true;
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
      const parou: Fim["parou"] = r.status === "aborted" ? "usuario" : r.status === "done" ? undefined : r.stopReason === "maxTurns" ? "turnos" : r.stopReason === PAROU_TEMPO ? "tempo" : r.stopReason === PAROU_MES ? "mes" : "outro";
      return { resposta: r.text.trim(), motivo: r.stopReason, ...(parou ? { parou } : {}) };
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
      chamar: [ids(livres.filter((e) => doNivel(e) && !citado(e))), comArroba && `${comArroba} (citado pelo usuário com @, fora da conta do nível)`].filter(Boolean).join(", ") || "ninguém",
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

  /** Como a pasta ficou quando o Chefe parou, para a próxima mensagem dizer o que mudou por fora. */
  private guardarPasta(foto: string, patch: string) {
    const salvo = lerPrefixo(this.h.registro.prefixo(this.h.projeto));
    const arquivos = porArquivo(patch);
    if (salvo && Object.keys(arquivos).length <= MAX_ARQUIVOS_DA_PASTA) this.h.registro.salvarPrefixo(this.h.projeto, JSON.stringify({ ...salvo, pasta: { foto, arquivos } } satisfies PrefixoSalvo));
  }

  /** Quem chega enquanto eles rodam espera a mesma rodada. Não deu para rodar: o trabalho segue sem saber o que já falhava. */
  private testarAntes(x: Execucao): Promise<void> {
    // o app fechou no meio e a pasta não é a que ele conhecia: já pode haver gravação deste trabalho nela
    if (this.pastaIncerta.has(x.t.id)) return Promise.resolve();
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

  /** Quando o Chefe tenta encerrar: portões do diff, testes e revisão. Um texto devolve o trabalho a ele. */
  private async revisarFim(x: Execucao): Promise<string | null> {
    const { t, ctx, signal } = x;
    if (signal.aborted) return null;
    this.etapa(x, "conferir");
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
    if (c.falha) {
      anotar("testes", c.falha.texto);
      if (t.simplificar) return null;
      x.mesmaFalha = x.ultimaFalha === c.falha.assinatura;
      x.ultimaFalha = c.falha.assinatura;
      const regras = comCotas(TABELA_NIVEIS[t.nivel], t.contadores.cotas);
      if (x.mesmaFalha || t.contadores.correcoes >= regras.correcoes) return null;
      t.contadores.correcoes++;
      this.anotar(x);
      return `[Armes, testes] ${c.falha.texto}`;
    }
    if (t.simplificar) {
      ctx.semRevisao = "você pediu para terminar mais simples";
      return null;
    }
    if (pedeRevisao(ctx) && this.h.mes?.motivoParaNaoComecar()) {
      ctx.semRevisao = PAROU_MES;
      return null;
    }
    return this.revisao.revisarMudanca(c.patch, ctx, signal);
  }

  // ---------------------------------------------------------------- fim de uma execução

  /** Confere o que faltou, decide em que estado o trabalho fica, monta o recibo e diz ao usuário. */
  private async encerrar(x: Execucao, fim: Fim, vivo: ReturnType<typeof textoAoVivo>) {
    const { t, ctx, signal } = x;
    if (fim.parou === "usuario" || fim.erro) vivo.guardar();
    this.etapa(x, "entregar");
    const { notas, ...conferido } = await this.conferencia
      .fecharConferencias(t.foto, ctx, signal, { parado: fim.parou === "usuario", perguntou: !!x.pergunta, antesDoFim: !!fim.parou })
      .catch((): Conferido & { notas: string[] } => ({ notas: ["Não conferido: a conferência também falhou."] }));
    await x.hash;
    const patch = t.foto ? await this.h.diff(t.foto).catch(() => undefined) : undefined;
    t.diffHash = hashDoDiff(patch);
    if (x.avisado && t.foto && patch !== undefined) this.guardarPasta(t.foto, patch);
    // Parar pode cair com o laço já terminado, no meio da conferência
    const parou = signal.aborted ? "usuario" : fim.parou;
    if (parou === "outro") t.motivo = fim.erro ? `não consegui terminar: ${clip(fim.erro, 300)}` : traduzirParada(fim.motivo);
    this.retrato(x);
    x.t.ctx = paraSalvar(ctx);
    const cartao = this.decidirEstado(x, parou, patch, conferido);
    this.anotar(x);

    this.h.registro.fechar(ctx.raiz, {
      estado: parou === "usuario" ? "parado" : fim.erro ? "falhou" : parou || notas.length ? "parcial" : "ok",
      entrega: { ...(fim.erro ? { erro: fim.erro } : { resposta: clip(fim.resposta, 4000), motivo: fim.motivo }), ...(notas.length ? { emAberto: notas } : {}) },
    });
    const semResposta = fim.parou === "usuario" ? (fim.erro ? "Parado." : "Parado. O que já foi gravado continua na pasta (dá para desfazer pelo painel Git).") : fim.erro ? `Não consegui terminar: ${clip(fim.erro, 300)}` : "";
    const aviso = semResposta ? "" : signal.aborted ? "_Parado durante a conferência._" : parou ? `_Parei antes do fim: ${traduzirParada(fim.motivo)}._` : "";
    // com o trabalho salvo, quem diz o que ficou em aberto é o recibo; numa pergunta ele ainda não existe. Sem nada em aberto, ou
    // em mensagem do app, que a tela não lê como markdown, ele vai só no campo dele
    const fechamento = !this.h.trabalhos || !t.recibo ? emAberto(notas) : semResposta || tudoConferido(t.recibo) ? "" : textoDoRecibo(t.recibo);
    const texto = [semResposta || fim.resposta, aviso, fechamento].filter(Boolean).join("\n\n");
    // depois de uma pergunta sem texto, o que sobra são os avisos do app, não uma fala do chefe
    const system = !!semResposta || (!!x.pergunta && !fim.resposta);
    // o recibo é do fim do trabalho: numa pergunta ele ainda não acabou. Com cartão, quem tem os botões é o cartão
    const acoes = t.estado === "esperando_resposta" ? [] : acoesPossiveis(t, this.acima(t));
    if (texto || t.recibo)
      this.h.mensagem({ id: (semResposta ? undefined : vivo.fechar()) ?? randomUUID(), from: "ai", ...(system ? { system: true } : {}), t: texto, trabalho: t.id, ...(t.recibo ? { recibo: t.recibo } : {}), ...(acoes.length ? { acoes } : {}) });
    if (cartao) this.cartoes.abrirDoTrabalho(cartao, t.id);
  }

  /** Estado, limite e recibo do trabalho; devolve o cartão `limite` quando o usuário precisa decidir. */
  private decidirEstado(x: Execucao, parou: Fim["parou"], patch: string | undefined, conferido: Conferido): CartaoConversa | undefined {
    const { t } = x;
    if (parou !== "usuario" && x.pergunta) {
      t.estado = "esperando_resposta";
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
    const falhando = novas.length + semSaber.length > 0;
    const daConta = limitesBatidos(t, base);
    // a mesma falha repetida encerra as correções antes de a cota acabar
    const batidos = LIMITES_DO_CARTAO.filter((l) => (l === "correcoes" ? falhando && (x.mesmaFalha || daConta.includes(l)) : daConta.includes(l)));
    if (!batidos.length) return undefined;
    t.limite = batidos[0];
    // de novo, agora que se sabe o limite: é ele o motivo que o recibo dá
    t.recibo = this.recibo(x, patch, conferido);
    t.estado = "esperando_resposta";
    return (t.cartao = this.cartaoDoLimite(t, batidos));
  }

  private cartaoDoLimite(t: TrabalhoSalvo, batidos: LimiteBatido[]): CartaoConversa {
    const r = comCotas(TABELA_NIVEIS[t.nivel], t.contadores.cotas);
    const c = t.contadores;
    const acoes = acoesPossiveis(t, this.acima(t));
    const subir = acoes.find((a) => a.acao === "subir-nivel");
    const pronto = t.recibo?.estado === "concluido";
    const frases = batidos.map((l) => LIMITE_EM_FRASE[l]({ ...r, correcoes: c.correcoes })).join("; ");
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
      limite: { qual: batidos[0], uso: uso[batidos[0]], ...(subir ? { subirPara: nivelAcima(t.nivel) } : {}) },
    };
  }

  /** Nós do registro de todas as execuções deste trabalho, do Chefe e dos especialistas. */
  private nosDoTrabalho(t: TrabalhoSalvo) {
    return this.h.registro.nos(this.h.projeto, 1000).filter((n) => t.mensagens.includes(n.mensagem));
  }

  private recibo({ t, viuTela }: Execucao, patch: string | undefined, conferido: Conferido): Recibo {
    const nomes = this.nomesDosEspecialistas();
    return montarRecibo({
      trabalho: t,
      agentes: this.nosDoTrabalho(t)
        .filter((n) => n.turnos > 0)
        .map((n) => ({ agente: n.agente, nome: n.agente === "principal" ? this.h.nomeChefe() : (nomes[n.agente]?.nome ?? n.agente), modelo: n.modelo, custoUsd: n.custoUsd, turnos: n.turnos })),
      ...(patch !== undefined ? { patch } : {}),
      ...conferido,
      tela: { vista: !!viuTela, ...(this.h.desktop ? {} : { motivo: "este app não consegue abrir a tela" }) },
      ...(this.pastaIncerta.has(t.id) ? { pastaPodeTerMudado: true } : {}),
      ...(this.h.mes?.uso().simulado ? { simulado: true } : {}),
    });
  }

  private serializarSnapshot<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.filaSnapshot.then(fn, fn);
    this.filaSnapshot = p.catch(() => undefined);
    return p;
  }
}
