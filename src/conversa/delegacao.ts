import { randomUUID } from "node:crypto";
import type { Context } from "@earendil-works/pi-ai";
import { runAgentLoop, type ToolOutput, type TurnDriver } from "../agent/loop.js";
import { toolOutcome } from "../core/tool-events.js";
import type { Nucleo } from "./cartoes.js";
import { diffNasAreas, portoesDoDiff } from "./conferencia.js";
import { roteiroEspecialista } from "./demo.js";
import {
  conferirEvidencias,
  devolucaoDaEntrega,
  lerEntrega,
  lerPedido,
  textoDaEntrega,
  TOOL_ENTREGAR,
  type Entrega,
  type EvidenciasConferidas,
  type PedidoDelegacao,
} from "./entrega.js";
import { modeloExplicito, nivelDoModelo, type Especialista } from "./especialistas.js";
import { eventoFerramenta, resumoFerramenta, traduzirParada } from "./eventos.js";
import { nadaFeito, TOOL_PERGUNTAR } from "./ferramentas.js";
import { driverComReserva } from "./modelos.js";
import { TETOS } from "./niveis.js";
import { systemEspecialista } from "./prompt.js";
import { clip, type AgenteAtivo, type FerramentaDaConversa, type HostConversa, type MsgCtx, type OpcoesDelegacao, type ResultadoDelegacao } from "./tipos.js";

/** Os padrões de gravação de dois especialistas podem tocar o mesmo arquivo? (prefixos fixos que se contêm) */
export function areasSeCruzam(a: readonly string[], b: readonly string[]): boolean {
  const base = (p: string) => p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\*.*$/, "");
  return a.some((x) => b.some((y) => base(x).startsWith(base(y)) || base(y).startsWith(base(x))));
}

/** Delegação: confere o pedido e os tetos, espera a vez de escrever e roda o especialista. */
export class Delegacao {
  private h: HostConversa;
  /** escritores ativos (áreas), para não rodar dois especialistas que gravam no mesmo lugar ao mesmo tempo */
  private escritores = new Map<string, string[]>();
  private esperaEscrita: (() => void)[] = [];

  constructor(private n: Nucleo) {
    this.h = n.h;
  }

  /**
   * A chamada `delegar` do principal, ou uma automática do app (`automatico`: fora dos tetos da mensagem). Confere o
   * pedido e os tetos, roda o especialista e devolve a entrega; `texto` é o que volta ao principal.
   */
  async executar(args: Record<string, unknown>, ctx: MsgCtx, sig?: AbortSignal, o: OpcoesDelegacao = {}): Promise<ResultadoDelegacao> {
    const recusa = (texto: string): ResultadoDelegacao => ({ id: "", agente: typeof args.agente === "string" ? args.agente : "", texto, estado: "falhou", modelo: "", custoUsd: 0, turnos: 0, arquivos: [], feito: nadaFeito() });
    const todos = this.h.especialistas();
    const disponiveis = todos.filter((e) => !this.n.equipe.desligados.has(e.id));
    const pedido = lerPedido(args, todos.map((e) => e.id), (a) => todos.find((e) => e.id === a)?.escrita ?? []);
    if ("faltou" in pedido) {
      this.h.registro.disparo(ctx.raiz, `pedido recusado: falta ${pedido.faltou.join(", ")}`);
      return recusa(`erro: pedido recusado. Falta: ${pedido.faltou.join("; ")}. Corrija isso e mande de novo.`);
    }
    const esp = disponiveis.find((e) => e.id === pedido.agente);
    if (!esp) {
      this.h.registro.disparo(ctx.raiz, `disjuntor: ${pedido.agente} desligado`);
      return recusa(`erro: ${pedido.agente} está desligado nesta conversa porque falhou ${TETOS.falhasParaDesligar} vezes. Faça você mesmo ou use outro especialista.`);
    }
    if (!o.automatico) {
      if (ctx.delegacoes >= TETOS.delegacoesPorMensagem) {
        this.h.registro.disparo(ctx.raiz, "teto: delegações por mensagem");
        return recusa(`erro: teto de ${TETOS.delegacoesPorMensagem} delegações nesta mensagem. Responda ao usuário com o que você tem.`);
      }
      const chave = `${esp.id}|${pedido.tarefa.toLowerCase().replace(/\s+/g, " ").replace(/\(parte \d+\)/, "").trim()}`;
      const vezes = (ctx.porTarefa.get(chave) ?? 0) + 1;
      if (vezes > TETOS.mesmaTarefaMesmoEspecialista) {
        this.h.registro.disparo(ctx.raiz, `teto: mesma tarefa para ${esp.id}`);
        return recusa(`erro: esta tarefa já foi a ${esp.id} ${TETOS.mesmaTarefaMesmoEspecialista} vezes nesta mensagem. Mude o pedido, faça você mesmo ou responda ao usuário com o que travou.`);
      }
      if (ctx.custoEspecialistas >= TETOS.custoEspecialistasUsd) {
        this.h.registro.disparo(ctx.raiz, "teto: custo dos especialistas");
        return recusa(`erro: os especialistas já gastaram US$ ${ctx.custoEspecialistas.toFixed(2)} nesta mensagem (teto US$ ${TETOS.custoEspecialistasUsd}). Responda ao usuário com o que você tem.`);
      }
      ctx.porTarefa.set(chave, vezes);
      ctx.delegacoes++;
    }
    const grava = esp.escrita.length > 0;
    // dois especialistas que gravam em áreas que se cruzam não rodam juntos: o segundo espera
    const id = `d-${randomUUID()}`;
    if (grava) await this.esperarVezDeEscrever(id, esp.escrita, sig);
    if (sig?.aborted) {
      this.liberarEscrita(id);
      return recusa("erro: parado antes de começar");
    }
    try {
      const r = await this.rodarEspecialista(id, esp, pedido, ctx, sig, o.reserva === true);
      ctx.custoEspecialistas += r.custoUsd;
      if (grava && r.arquivos.length) {
        ctx.escreveu = true;
        ctx.revisado = false;
      }
      if (esp.id === "revisor-codigo" && r.estado !== "falhou") {
        ctx.revisado = true;
        ctx.houveRevisao = true;
        ctx.semRevisao = undefined;
        ctx.revisaoParcial = r.estado === "parcial";
      }
      return r;
    } finally {
      if (grava) this.liberarEscrita(id);
    }
  }

  /** O principal vai gravar em `caminho` (ausente = em qualquer lugar, caso do bash). Por enquanto está sempre livre. */
  vezDoChefe(_caminho?: string): { ok: true; soltar(): void } | { ok: false; quem: string; areas: readonly string[] } {
    return { ok: true, soltar: () => {} };
  }

  private async esperarVezDeEscrever(id: string, areas: string[], sig?: AbortSignal) {
    while ([...this.escritores.values()].some((a) => areasSeCruzam(a, areas))) {
      if (sig?.aborted) return;
      await new Promise<void>((ok) => {
        this.esperaEscrita.push(ok);
        sig?.addEventListener("abort", () => ok(), { once: true });
      });
    }
    this.escritores.set(id, areas);
  }

  private liberarEscrita(id: string) {
    this.escritores.delete(id);
    const fila = this.esperaEscrita;
    this.esperaEscrita = [];
    for (const f of fila) f();
  }

  private async rodarEspecialista(
    id: string,
    esp: Especialista,
    pedido: PedidoDelegacao,
    ctx: MsgCtx,
    sigPai: AbortSignal | undefined,
    forcarReserva: boolean,
  ): Promise<ResultadoDelegacao> {
    const ctrl = new AbortController();
    const onPai = () => ctrl.abort();
    sigPai?.addEventListener("abort", onPai, { once: true });
    const signal = ctrl.signal;
    const grava = esp.escrita.length > 0;
    const direta = esp.conversaDireta;
    const tier = nivelDoModelo(esp.modelo);
    const explicito = modeloExplicito(esp.modelo);
    const demoFalha = /\[demo:falha(-tudo)?\]/.test(pedido.tarefa);
    const demoFalhaTudo = /\[demo:falha-tudo\]/.test(pedido.tarefa);
    // preenchida lá embaixo: montar as ferramentas depende do modelo, que só o motorista sabe
    const ferramentas: string[] = [];
    const base = { agente: esp.id, papel: esp.papel, ferramentas, roteiro: (c: Context) => roteiroEspecialista(esp.id, c), afinidade: `conversa:${this.h.projeto}:${esp.id}` };
    const reservaSpec = esp.modeloReserva ? { ...base, tier: nivelDoModelo(esp.modeloReserva), ...(modeloExplicito(esp.modeloReserva) ? { modelo: modeloExplicito(esp.modeloReserva)! } : {}), ...(demoFalhaTudo ? { demoFalha: true } : {}) } : undefined;
    let principal: TurnDriver;
    let reserva: TurnDriver | undefined;
    try {
      principal = this.h.driver({ ...base, tier, ...(explicito ? { modelo: explicito } : {}), ...(demoFalha && !forcarReserva ? { demoFalha: true } : {}) });
      reserva = reservaSpec ? this.h.driver(reservaSpec) : undefined;
    } catch (e) {
      return this.falhaDeEspecialista(id, esp, `não consegui preparar o modelo: ${(e as Error).message}`);
    }
    if (forcarReserva && reserva) [principal, reserva] = [reserva, undefined];
    let trocouPara: string | undefined;
    const driver = driverComReserva(principal, reserva, (erro) => {
      trocouPara = reserva?.model;
      this.h.registro.disparo(id, `modelo de reserva: ${principal.model} falhou (${clip(erro, 160)}); seguiu com ${reserva?.model}`);
    }, { parado: () => signal.aborted });
    const ativo: AgenteAtivo = { id, agente: esp.id, nome: esp.nome, papel: esp.papel, estado: "working", tarefa: pedido.tarefa.replace(/\[[^\]]*\]/g, "").trim(), custoUsd: 0, ctrl };
    this.n.equipe.ativos.set(id, ativo);
    this.n.equipe.emitirEquipe();
    this.h.registro.abrir({ id, projeto: this.h.projeto, mensagem: ctx.id, pai: ctx.raiz, agente: esp.id, pedido, modelo: driver.model, inicio: Date.now() });
    const snapshot = grava ? await this.n.foto(() => this.h.snapshot(`antes: ${esp.nome}`)) : undefined;
    if (snapshot) this.h.registro.disparo(id, `snapshot antes: ${snapshot}`);
    const ws = this.n.workspace(signal, { nome: esp.nome, papel: esp.papel }, grava ? { writePaths: esp.escrita } : {});
    let feito = nadaFeito();
    const arquivos = new Set<string>();
    let entrega: Entrega | undefined;
    let devolvida = false;
    let conf: EvidenciasConferidas = { validas: [], antigas: [], descartadas: [] };
    let custo = 0;
    let turnos = 0;
    let input = 0;
    let output = 0;
    const prompt = [
      `Pedido do agente principal:\n${pedido.tarefa}`,
      pedido.contexto ? `Contexto:\n${pedido.contexto}` : "",
      pedido.arquivos?.length ? `Arquivos relevantes: ${pedido.arquivos.join(", ")}` : "",
      pedido.fora_do_escopo ? `Fora do escopo: ${pedido.fora_do_escopo}` : "",
      `Pronto quando: ${pedido.pronto_quando}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    const devolucoes = new Map<string, number>();
    /** o que foi medido, igual em qualquer jeito de terminar */
    const medido = () => ({ id, agente: esp.id, modelo: driver.model, custoUsd: custo, turnos, arquivos: [...arquivos], feito });
    const entregar: FerramentaDaConversa = {
      tool: TOOL_ENTREGAR,
      run: async (a) => {
        const e = lerEntrega(a);
        conf = conferirEvidencias(e, feito);
        const dev = devolvida ? null : devolucaoDaEntrega(e, conf, arquivos.size > 0);
        if (dev) {
          devolvida = true;
          this.h.registro.disparo(id, `entrega recusada: ok sem evidência (${conf.descartadas.length} descartada(s), ${conf.antigas.length} de antes da última gravação)`);
          return dev;
        }
        entrega = e;
        return { text: "ok: entrega registrada.", encerrar: true, ...(grava ? { verificarAntesDeEncerrar: true, cutucarUmaVez: true } : {}) } satisfies ToolOutput;
      },
    };
    const perguntar: FerramentaDaConversa = { tool: TOOL_PERGUNTAR, run: (a, x) => this.n.cartoes.perguntaDireta(esp, ativo, a, x.signal) };
    try {
      const conjunto = await this.n.caixa.montar({ quem: esp.nome, esp, ctx, ws, signal, modelo: driver.model, proprias: [entregar, ...(direta ? [perguntar] : [])] });
      feito = conjunto.feito;
      ferramentas.push(...conjunto.tools.map((t) => t.name));
      const r = await runAgentLoop(
        driver,
        {
          system: systemEspecialista(esp, direta, { dir: this.h.dir(), memoria: this.h.memoria(), carregarSkill: (s) => this.h.skills().carregar(s) }),
          prompt,
          tools: conjunto.tools,
          maxTurns: esp.maxTurnos,
          maxUsd: Infinity,
          repeatWindow: 3,
          truncateChars: 30_000,
          ...(grava ? { verifyBeforeStop: 3, requireWrite: false } : {}),
          pruneKeep: 0,
          pruneAboveTokens: 0,
          stablePrefix: true,
          // com reserva, o principal usa até 3 tentativas e sobram 2 para ela
          maxRetries: reserva ? 4 : 2,
          signal,
        },
        {
          exec: async (c, sig) => {
            const out = await conjunto.exec(c, sig);
            if (out === undefined) return `erro: ferramenta ${c.name} não está disponível para ${esp.nome}`;
            if (c.name === "write_file" || c.name === "edit_file") {
              const caminho = String((c.arguments as { path?: unknown } | undefined)?.path ?? "");
              const texto = typeof out === "string" ? out : out.text;
              if (/^ok/.test(texto)) arquivos.add(caminho.replace(/\\/g, "/"));
              if (/^erro: bloqueado/.test(texto)) this.h.registro.disparo(id, `gravação recusada fora da área: ${caminho}`);
            }
            return out;
          },
          onToolStart: (c) => eventoFerramenta(this.h, c, "running", undefined, undefined, ativo),
          onToolEnd: (c, out, ms) => {
            eventoFerramenta(this.h, c, undefined, out, ms, ativo);
            this.h.registro.ferramenta(id, { nome: c.name, resumo: resumoFerramenta(c), status: toolOutcome(c.name, out).status, ms });
          },
          onTurn: ({ message, usage }) => {
            custo += usage.costUsd;
            input += usage.input;
            output += usage.output;
            turnos++;
            ativo.custoUsd = custo;
            this.h.custo({ agente: esp.id, papel: esp.papel, modelo: driver.model, input: usage.input, output: usage.output, custoUsd: usage.costUsd, turnos: 1 });
            this.h.registro.uso(id, { input, output, custoUsd: custo, turnos, modelo: driver.model, ...(trocouPara ? { reserva: trocouPara } : {}) });
            const txt = message.content.map((p) => (p.type === "text" ? p.text : "")).join("").replace(/\s+/g, " ").trim();
            if (message.content.some((p) => p.type === "toolCall") && txt) this.h.evento({ type: "narration", bench: "conversa", agent: id, text: clip(txt, 400) });
          },
          review: async () => {
            if (!snapshot || !grava) return null;
            const patch = diffNasAreas((await this.h.diff(snapshot)) ?? "", esp.escrita);
            const p = patch.trim() ? portoesDoDiff(patch) : null;
            if (!p) return null;
            const n = (devolucoes.get("portão") ?? 0) + 1;
            devolucoes.set("portão", n);
            this.h.registro.disparo(id, `portão: ${clip(p, 300)}`);
            return n <= TETOS.devolucoesDePortao ? `[Armes] ${p}` : null;
          },
        },
      );
      ativo.estado = "done";
      const parouNoTeto = r.status === "stopped" ? traduzirParada(r.stopReason) : undefined;
      if (r.status === "aborted") {
        entrega ??= { estado: "parcial", resumo: "Parado pelo usuário antes de entregar.", evidencias: [], nao_conferido: [], pendente: [], perguntas: [] };
      } else if (!entrega) {
        entrega = parouNoTeto
          ? { estado: "parcial", resumo: r.text.trim() || "Parou no teto antes de entregar.", evidencias: [], nao_conferido: [], pendente: [`parou no teto: ${parouNoTeto}`], perguntas: [] }
          : { estado: "falhou", resumo: `Encerrou sem chamar entregar. Última resposta: ${clip(r.text.trim() || "(vazia)", 600)}`, evidencias: [], nao_conferido: [], pendente: [], perguntas: [] };
      }
      // portão ainda aberto depois das devoluções (ou de uma parada no teto): a entrega não vale como "ok"
      if (snapshot && r.status !== "aborted") {
        const patch = diffNasAreas((await this.h.diff(snapshot)) ?? "", esp.escrita);
        const portao = patch.trim() ? portoesDoDiff(patch) : null;
        if (portao) entrega = { ...entrega, estado: entrega.estado === "ok" ? "parcial" : entrega.estado, pendente: [...entrega.pendente, portao] };
      }
      if (entrega.estado === "falhou") this.n.equipe.contarFalha(esp);
      this.h.registro.fechar(id, { estado: r.status === "aborted" ? "parado" : entrega.estado, entrega: { ...entrega, arquivos: [...arquivos], evidenciasValidas: conf.validas, evidenciasAntigas: conf.antigas, evidenciasDescartadas: conf.descartadas } });
      return {
        ...medido(),
        texto: textoDaEntrega({ agente: esp.nome, entrega, conferidas: conf, arquivos: [...arquivos], custoUsd: custo, turnos, ...(parouNoTeto ? { parouNoTeto } : {}), ...(trocouPara ? { reserva: trocouPara } : {}) }),
        estado: entrega.estado,
        ...(r.status === "aborted" ? { parou: "usuario" as const } : r.stopReason === "maxTurns" ? { parou: "turnos" as const } : {}),
      };
    } catch (e) {
      ativo.estado = "error";
      const msg = e instanceof Error ? e.message : String(e);
      this.h.registro.fechar(id, { estado: signal.aborted ? "parado" : "falhou", entrega: { erro: msg } });
      if (signal.aborted) return { ...medido(), texto: `Entrega de ${esp.nome}: parcial (parado pelo usuário).`, estado: "parcial", parou: "usuario" };
      return { ...this.falhaDeEspecialista(id, esp, msg), ...medido() };
    } finally {
      sigPai?.removeEventListener("abort", onPai);
      // fica na equipe até a próxima mensagem (a tela ainda mostra as linhas dele com o nome certo)
      if (ativo.estado === "working" || ativo.estado === "waiting") ativo.estado = signal.aborted ? "error" : "done";
      this.n.equipe.emitirEquipe();
    }
  }

  private falhaDeEspecialista(id: string, esp: Especialista, erro: string): ResultadoDelegacao {
    this.n.equipe.contarFalha(esp);
    return { id, agente: esp.id, modelo: "", custoUsd: 0, turnos: 0, arquivos: [], feito: nadaFeito(), estado: "falhou", texto: `Entrega de ${esp.nome}: falhou. Motivo: ${clip(erro, 400)}. Não mande o mesmo pedido de novo: faça você mesmo ou explique ao usuário.` };
  }
}
