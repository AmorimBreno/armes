import { randomUUID } from "node:crypto";
import type { ImageContent, Message } from "@earendil-works/pi-ai";
import { runAgentLoop, type ToolOutput } from "../agent/loop.js";
import { toolOutcome } from "../core/tool-events.js";
import { Cartoes, type Nucleo } from "./cartoes.js";
import { Conferencia, emAberto } from "./conferencia.js";
import { Delegacao } from "./delegacao.js";
import { roteiroPrincipal } from "./demo.js";
import { TOOL_DELEGAR } from "./entrega.js";
import { Equipe } from "./equipe.js";
import { eventoFerramenta, resumoFerramenta, textoAoVivo, traduzirParada } from "./eventos.js";
import { CaixaDeFerramentas, TOOL_PERGUNTAR, TOOL_TAREFAS, workspace } from "./ferramentas.js";
import { podarHistorico } from "./historico.js";
import { TETOS } from "./niveis.js";
import { systemPrincipal } from "./prompt.js";
import { Revisao } from "./revisao.js";
import { clip, DEVOLVER, novoCtx, type AcaoTrabalho, type AutorConversa, type EscolhaModelo, type FerramentaDaConversa, type HostConversa, type Mensagem, type MsgCtx, type Nivel, type TrabalhoSalvo } from "./tipos.js";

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
 */

/** Trabalho parado numa pergunta do chefe: a resposta continua com a mesma foto, os mesmos tetos e o mesmo gasto. */
interface Trabalho {
  ctx: MsgCtx;
  snapshot: string | undefined;
  turnos: number;
  custo: number;
  /** o que já tinha mudado quando a pergunta ficou esperando: se o diff for outro, alguém mexeu na pasta */
  patch?: string;
}

export class Conversa {
  private ocupado = false;
  private fila: Mensagem[] = [];
  private pendentes = new Map<string, Trabalho>();
  /** modelo e esforço escolhidos no chat para o principal (padrão: o nível médio do projeto) */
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
    this.equipe = new Equipe(h, () => this.ocupado);
    this.cartoes = new Cartoes(h, this.equipe, (texto, extra) => this.enviar(texto, extra));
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

  /** Estado para a tela: tarefas e especialistas ativos. */
  estado() {
    return {
      ocupada: this.ocupado,
      tarefas: this.equipe.tarefas,
      agentes: [...this.equipe.ativos.values()].map((a) => ({ id: a.id, agente: a.agente, nome: a.nome, papel: a.papel, estado: a.estado, tarefa: a.tarefa, custoUsd: a.custoUsd })),
      desligados: [...this.equipe.desligados],
      processos: this.caixa.processos(),
    };
  }

  /** Nome e papel dos especialistas, inclusive os desligados (a árvore das delegações mostra os nomes). */
  nomesDosEspecialistas(): Record<string, AutorConversa> {
    return Object.fromEntries(this.h.especialistas().map((e) => [e.id, { nome: e.nome, papel: e.papel }]));
  }

  // ---------------------------------------------------------------- entrada

  /**
   * Mensagem do usuário. Ocupada: entra na fila; um especialista em conversa direta esperando recebe como resposta.
   * `nivel`, `soNesta` e `ultracode` ainda não mudam nada: quem os lê é o laço por nível.
   */
  enviar(texto: string, extra: { imagens?: ImageContent[]; anexos?: string[]; escolha?: EscolhaModelo; continua?: string; nivel?: Nivel; soNesta?: boolean; ultracode?: boolean } = {}): { ok: true; queued?: boolean; position?: number; resposta?: boolean } {
    if (extra.escolha) this.escolha = { ...extra.escolha };
    const direta = [...this.cartoes.abertos.entries()].find(([, c]) => c.tipo === "especialista");
    if (direta) {
      const [id, c] = direta;
      const mid = randomUUID();
      this.h.mensagem({ id: mid, from: "me", t: texto, ...(extra.anexos?.length ? { anexos: extra.anexos } : {}) });
      this.cartoes.abertos.delete(id);
      this.h.fecharCartao(id, "resposta no chat");
      c.resolver({ escolha: "", texto });
      return { ok: true, resposta: true };
    }
    const m: Mensagem = { id: randomUUID(), texto, ...(extra.imagens?.length ? { imagens: extra.imagens } : {}), ...(extra.anexos?.length ? { anexos: extra.anexos } : {}), ...(extra.continua ? { continua: extra.continua } : {}) };
    if (this.ocupado) {
      this.fila.push(m);
      this.h.mensagem({ id: m.id, from: "me", t: texto, queued: true, ...(m.anexos ? { anexos: m.anexos } : {}) });
      return { ok: true, queued: true, position: this.fila.length };
    }
    this.h.mensagem({ id: m.id, from: "me", t: texto, ...(m.anexos ? { anexos: m.anexos } : {}) });
    void this.rodar(m);
    return { ok: true };
  }

  /** Resposta a um cartão aberto pela conversa. Devolve false se o cartão não é desta conversa. */
  responder(id: string, escolhas: string[], texto: string, _dados?: { marcados?: string[] }): boolean {
    return this.cartoes.responder(id, escolhas, texto);
  }

  /** Responder este cartão começa uma execução nova, paga? (pergunta do chefe, ou cartão de uma execução que já acabou) */
  abreExecucao(id: string, tipo: string | undefined): boolean {
    return this.cartoes.abreExecucao(id, tipo);
  }

  /** Botão de um trabalho (continuar, entregar como está, subir de nível…). */
  agir(_trabalho: string, _acao: AcaoTrabalho, _o?: { texto?: string }): { ok: true } | { ok: false; motivo: string } {
    return { ok: false, motivo: "ainda não existe" };
  }

  trabalho(_id: string): TrabalhoSalvo | undefined {
    return undefined;
  }

  /** Ao abrir o projeto: recria os cartões dos trabalhos que esperam resposta. */
  retomar(): void {}

  /** Encerra processos em segundo plano e servidores MCP e espera eles saírem; a conversa continua usável. */
  fechar(): Promise<void> {
    return this.caixa.fechar();
  }

  /** Para tudo: o principal, os especialistas e a fila. */
  parar(): { discarded: number } {
    this.ctrl?.abort();
    for (const a of this.equipe.ativos.values()) a.ctrl.abort();
    for (const [id, c] of this.cartoes.abertos) {
      this.h.fecharCartao(id, "parado");
      // a pergunta do principal só fecha (a execução dela já acabou); as outras destravam quem espera
      if (c.tipo !== "principal") c.resolver({ escolha: c.tipo === "permissao" ? "Negar" : DEVOLVER, texto: "" });
    }
    this.cartoes.abertos.clear();
    this.pendentes.clear();
    return { discarded: this.descartarFila() };
  }

  private descartarFila(): number {
    const n = this.fila.length;
    for (const m of this.fila) this.h.mensagem({ id: m.id, from: "me", t: m.texto, discarded: true });
    this.fila = [];
    return n;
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

  // ---------------------------------------------------------------- principal

  private async rodar(m: Mensagem) {
    // vale para a fila e para a resposta de um cartão, que não passam pela conferência de quem digita
    const teto = this.h.tetoAtingido?.();
    if (teto) {
      this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: `Não comecei: ${teto}.` });
      this.descartarFila();
      this.h.terminou?.();
      return;
    }
    const anterior = m.continua ? this.pendentes.get(m.continua) : undefined;
    // uma mensagem nova começa um trabalho novo; o que espera resposta continua guardado, com os tetos dele
    if (m.continua) this.pendentes.delete(m.continua);
    this.ocupado = true;
    this.equipe.tarefas = [];
    for (const [id, a] of this.equipe.ativos) if (a.estado !== "working" && a.estado !== "waiting") this.equipe.ativos.delete(id);
    this.ctrl = new AbortController();
    const signal = this.ctrl.signal;
    const raiz = `p-${m.id}`;
    const especialistas = this.h.especialistas().filter((e) => !this.equipe.desligados.has(e.id));
    const skills = this.h.skills().indice();
    // preenchida lá embaixo: montar as ferramentas depende do modelo, que só o motorista sabe
    const ferramentas: string[] = [];
    const driver = this.h.driver({ agente: "principal", papel: "chefe", tier: "medium", ...(this.escolha.modelo ? { modelo: this.escolha.modelo } : {}), ...(this.escolha.esforco ? { esforco: this.escolha.esforco } : {}), ferramentas, roteiro: roteiroPrincipal, afinidade: `conversa:${this.h.projeto}` });
    this.h.registro.abrir({ id: raiz, projeto: this.h.projeto, mensagem: m.id, pai: "", agente: "principal", pedido: { texto: m.texto }, modelo: driver.model, inicio: Date.now() });
    this.equipe.emitirEquipe();
    // a foto de antes da pergunta só vale se ninguém mexeu na pasta: senão o que o usuário fez seria cobrado do agente
    const intacta = !!anterior?.snapshot && anterior.patch !== undefined && (await this.h.diff(anterior.snapshot)) === anterior.patch;
    const snapshot = intacta ? anterior!.snapshot : await this.serializarSnapshot(() => this.h.snapshot(`antes: ${clip(m.texto.replace(/\s+/g, " "), 60)}`));
    const msgCtx: MsgCtx = anterior ? { ...anterior.ctx, id: m.id, raiz, pedido: `${anterior.ctx.pedido}\n${m.texto}`, conferido: undefined, pendencias: [] } : novoCtx(m.id, raiz, m.texto);
    if (anterior && !intacta && anterior.patch?.trim() && !anterior.ctx.revisado) msgCtx.ficouSemRevisao = true;
    const ws = workspace(this.h, this.cartoes, signal, { nome: "Chefe" });
    const vivo = textoAoVivo(this.h);
    const historico = this.h.registro.historico(this.h.projeto);
    const conteudo: Message = m.imagens?.length
      ? { role: "user", content: [{ type: "text", text: m.texto }, ...m.imagens], timestamp: Date.now() }
      : { role: "user", content: m.texto, timestamp: Date.now() };
    const system = systemPrincipal(especialistas, skills.length > 0, { nomeChefe: this.h.nomeChefe(), dir: this.h.dir(), memoria: this.h.memoria() });
    let custo = 0;
    let turnos = 0;
    let respostaFinal = "";
    let encerrouPerguntando = false;
    let cartaoDaPergunta = "";
    let emendando = false;
    const perguntar: FerramentaDaConversa = {
      tool: TOOL_PERGUNTAR,
      run: async (a) => {
        const opts = Array.isArray(a.opcoes) ? a.opcoes.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 4) : [];
        if (typeof a.pergunta !== "string" || !a.pergunta.trim() || opts.length < 2) return "erro: perguntar precisa de pergunta e de 2 a 4 opções";
        if (cartaoDaPergunta) return "erro: já há uma pergunta esperando resposta; faça uma por vez";
        const rec = typeof a.recomendada === "string" && opts.includes(a.recomendada) ? a.recomendada : opts[0];
        cartaoDaPergunta = this.cartoes.abrirPerguntaDoPrincipal(a.pergunta.trim(), opts, rec, typeof a.porque === "string" ? a.porque.trim() : "");
        encerrouPerguntando = true;
        return { text: "ok: pergunta enviada. Encerre agora; a resposta chega como a próxima mensagem do usuário.", encerrar: true } satisfies ToolOutput;
      },
    };
    const proprias: FerramentaDaConversa[] = [
      perguntar,
      { tool: TOOL_TAREFAS, run: async (a) => this.equipe.atualizarTarefas(a) },
      ...(especialistas.length ? [{ tool: TOOL_DELEGAR(especialistas), run: async (a, x) => (await this.delegacao.executar(a, msgCtx, x.signal)).texto } satisfies FerramentaDaConversa] : []),
    ];
    try {
      const conjunto = await this.caixa.montar({ quem: "Chefe", ctx: msgCtx, ws, signal, modelo: driver.model, proprias });
      ferramentas.push(...conjunto.tools.map((t) => t.name));
      const r = await runAgentLoop(
        driver,
        {
          system,
          prompt: m.texto,
          resume: { messages: [...historico, conteudo], turn: anterior?.turnos ?? 0 },
          tools: conjunto.tools,
          maxTurns: TETOS.turnosPrincipal,
          maxUsd: Math.max(0, (this.h.limiteUsd?.() ?? Infinity) - (anterior?.custo ?? 0)),
          repeatWindow: 3,
          truncateChars: 30_000,
          verifyBeforeStop: 4,
          requireWrite: false,
          pruneKeep: 0,
          pruneAboveTokens: 0,
          stablePrefix: true,
          parallelTools: ["delegar"],
          signal,
        },
        {
          exec: async (c, sig) => (await conjunto.exec(c, sig)) ?? `erro: ferramenta ${c.name} não existe`,
          onToolStart: (c) => eventoFerramenta(this.h, c, "running", undefined, undefined),
          onToolEnd: (c, out, ms) => {
            eventoFerramenta(this.h, c, undefined, out, ms);
            this.h.registro.ferramenta(raiz, { nome: c.name, resumo: resumoFerramenta(c), status: toolOutcome(c.name, out).status, ms });
          },
          // turno novo: o texto do anterior foi recusado por uma conferência (testes, portão, lembrete do laço),
          // a não ser que o anterior tenha sido cortado e este o continue
          check: () => {
            if (!emendando) vivo.descartar();
            emendando = false;
            return null;
          },
          onDelta: (t) => vivo.escrever(t),
          onTurn: ({ message, usage }) => {
            emendando = message.stopReason === "length" && !message.content.some((p) => p.type === "toolCall");
            custo += usage.costUsd;
            turnos++;
            this.h.custo({ agente: "principal", papel: "chefe", modelo: driver.model, input: usage.input, output: usage.output, custoUsd: usage.costUsd, turnos: 1 });
            this.h.registro.uso(raiz, { input: 0, output: 0, custoUsd: custo, turnos, modelo: driver.model });
            const txt = message.content.map((p) => (p.type === "text" ? p.text : "")).join("").replace(/\s+/g, " ").trim();
            if (message.content.some((p) => p.type === "toolCall")) {
              vivo.descartar();   // era a frase antes das ferramentas: fica como narração, não como resposta
              if (txt) this.h.evento({ type: "narration", text: clip(txt, 400) });
            }
          },
          review: async () => this.revisarFim(snapshot, msgCtx, signal),
        },
      );
      respostaFinal = r.text.trim();
      const trabalho: Trabalho | undefined = cartaoDaPergunta && !signal.aborted ? { ctx: msgCtx, snapshot, turnos: (anterior?.turnos ?? 0) + turnos, custo: (anterior?.custo ?? 0) + custo } : undefined;
      if (trabalho) this.pendentes.set(cartaoDaPergunta, trabalho);
      if (r.messages) this.h.registro.salvarHistorico(this.h.projeto, podarHistorico(r.messages));
      if (r.status === "aborted") vivo.guardar();
      const notas = await this.conferencia.fecharConferencias(snapshot, msgCtx, signal, { parado: r.status === "aborted", perguntou: encerrouPerguntando, antesDoFim: r.status !== "done" });
      if (trabalho && snapshot) trabalho.patch = await this.h.diff(snapshot);
      const estado = signal.aborted ? "parado" : r.status === "stopped" || notas.length ? "parcial" : "ok";
      this.h.registro.fechar(raiz, { estado, entrega: { resposta: clip(respostaFinal, 4000), motivo: r.stopReason, ...(notas.length ? { emAberto: notas } : {}) } });
      if (r.status === "aborted") this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: ["Parado. O que já foi gravado continua na pasta (dá para desfazer pelo painel Git).", emAberto(notas)].filter(Boolean).join("\n\n") });
      else {
        // Parar pode cair com o laço já terminado, no meio da conferência
        const aviso = signal.aborted ? "_Parado durante a conferência._" : r.status === "stopped" ? `_Parei antes do fim: ${traduzirParada(r.stopReason)}._` : "";
        const texto = [respostaFinal, aviso, emAberto(notas)].filter(Boolean).join("\n\n");
        // depois de uma pergunta sem texto, o que sobra são os avisos do app, não uma fala do chefe
        if (texto) this.h.mensagem({ id: vivo.fechar() ?? randomUUID(), from: "ai", ...(encerrouPerguntando && !respostaFinal ? { system: true } : {}), t: texto });
      }
    } catch (e) {
      vivo.guardar();
      const msg = e instanceof Error ? e.message : String(e);
      const notas = await this.conferencia.fecharConferencias(snapshot, msgCtx, signal, { parado: signal.aborted }).catch(() => ["Não conferido: a conferência também falhou."]);
      this.h.registro.fechar(raiz, { estado: signal.aborted ? "parado" : "falhou", entrega: { erro: msg, ...(notas.length ? { emAberto: notas } : {}) } });
      this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: [signal.aborted ? "Parado." : `Não consegui terminar: ${clip(msg, 300)}`, emAberto(notas)].filter(Boolean).join("\n\n") });
    } finally {
      vivo.descartar();
      for (const [id, c] of this.cartoes.abertos) if (c.tipo === "permissao") { this.cartoes.abertos.delete(id); this.h.fecharCartao(id, "Negar", "a execução terminou"); }
      this.ocupado = false;
      this.ctrl = undefined;
      if (this.equipe.tarefas.length && this.equipe.tarefas.every((t) => t.estado === "feito")) this.equipe.tarefas = [];
      this.equipe.emitirEquipe();
      this.h.terminou?.();
      const prox = this.fila.shift();
      if (prox) {
        this.h.mensagem({ id: prox.id, from: "me", t: prox.texto, ...(prox.anexos ? { anexos: prox.anexos } : {}) });
        void this.rodar(prox);
      }
    }
  }

  /** Conferências do fim de cada mensagem (seção 3.6): portões do diff, testes (Equilibrada) e Revisor (Forte). */
  private async revisarFim(snapshot: string | undefined, ctx: MsgCtx, signal: AbortSignal): Promise<string | null> {
    if (signal.aborted) return null;
    const c = await this.conferencia.conferir(snapshot, ctx, signal);
    // parado no meio: nada volta ao agente nem ao histórico
    if (signal.aborted) return null;
    const devolver = (chave: string, texto: string) => {
      const n = (ctx.devolucoes.get(chave) ?? 0) + 1;
      ctx.devolucoes.set(chave, n);
      this.h.registro.disparo(ctx.raiz, `${chave}: ${clip(texto, 300)}`);
      return n <= TETOS.devolucoesDePortao ? `[Armes] ${texto}` : null;
    };
    if (c.portao) {
      const fb = devolver("portão", c.portao);
      if (fb) return fb;
    }
    if (c.testes) {
      const fb = devolver("testes", c.testes);
      if (fb) return fb;
    }
    return this.revisao.revisarMudanca(c.patch, ctx, signal);
  }

  private serializarSnapshot<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.filaSnapshot.then(fn, fn);
    this.filaSnapshot = p.catch(() => undefined);
    return p;
  }
}
