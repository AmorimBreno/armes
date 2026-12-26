import { randomUUID } from "node:crypto";
import { posix, relative, resolve } from "node:path";
import type { Context } from "@earendil-works/pi-ai";
import { AgentLoopError, runAgentLoop, type AgentLoopResult, type ToolOutput, type TurnDriver } from "../agent/loop.js";
import { estimarAgente, estimarTurno, LimiteMensalError } from "../core/conta-mes.js";
import { toolOutcome } from "../core/tool-events.js";
import { fabricanteDe } from "../projects/fases.js";
import type { Nucleo } from "./cartoes.js";
import { podeRodar } from "./condutor.js";
import { bashSoLe, diffNasAreas, portoesDoDiff } from "./conferencia.js";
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
import { aPartirDePadrao, dentroDasAreas, grupoPadrao, modeloExplicito, nivelDoModelo, type Especialista } from "./especialistas.js";
import { eventoFerramenta, resumoFerramenta, traduzirParada } from "./eventos.js";
import { especialistaIndisponivel, nadaFeito, TOOL_PERGUNTAR } from "./ferramentas.js";
import { gastoDaBusca } from "./ferramentas/web.js";
import { driverComReserva } from "./modelos.js";
import { podeChamar, TETOS } from "./niveis.js";
import { systemEspecialista } from "./prompt.js";
import { PAROU_MES, PAROU_TEMPO } from "./trabalho.js";
import { clip, type AgenteAtivo, type FeitoPeloAgente, type FerramentaDaConversa, type HostConversa, type MsgCtx, type OpcoesDelegacao, type ResultadoDelegacao, type SpecDriver } from "./tipos.js";

// ---------------------------------------------------------------- áreas de gravação

const semPonto = (p: string) => p.replace(/\\/g, "/").replace(/^(\.\/)+/, "");

/** Os padrões de gravação de dois especialistas podem tocar o mesmo arquivo? Na dúvida, sim: o segundo só espera. */
export function areasSeCruzam(a: readonly string[], b: readonly string[]): boolean {
  // a parte fixa de cada padrão; sem curinga, ele é um arquivo ou uma pasta, e `src/api` não é o começo de `src/api2`
  const base = (p: string) => ({ fixo: semPonto(p).replace(/\*.*$/, "").toLowerCase(), curinga: p.includes("*") });
  const contem = (x: ReturnType<typeof base>, y: ReturnType<typeof base>) =>
    y.fixo.startsWith(x.fixo) && (x.curinga || !x.fixo || x.fixo.endsWith("/") || y.fixo.length === x.fixo.length || y.fixo[x.fixo.length] === "/");
  return a.some((x) => b.some((y) => contem(base(x), base(y)) || contem(base(y), base(x))));
}

/**
 * Onde um especialista pode gravar nesta delegação. `src/api` num pedido vale também como `src/api/**`, porque não dá para
 * saber se é arquivo ou pasta (ela pode nem existir ainda), sem nunca passar das áreas do arquivo dele.
 */
export function areasDoPedido(escrita: readonly string[], gravaEm?: readonly string[]): string[] {
  if (!gravaEm?.length) return [...escrita];
  return gravaEm.flatMap((p) => {
    // a política compara com o caminho já limpo: `src//api` ou `./` nunca casariam
    const limpo = posix.normalize(semPonto(p));
    const area = limpo === "." || limpo === "./" ? "**" : limpo.replace(/\/$/, "/**");
    return area.includes("*") || !dentroDasAreas(`${area}/**`, escrita) ? [area] : [area, `${area}/**`];
  });
}

/** Endereço servido nesta máquina: só ele mostra o que mudou na pasta. */
export const ehLocal = (url: string) => URL.canParse(url) && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(url).hostname);

const arquivosDoDiff = (patch: string) => [...new Set([...patch.matchAll(/^diff --git a\/.+? b\/(.+)$/gm)].map((m) => m[1]))];

const algunsArquivos = (l: readonly string[]) => `${l.slice(0, 10).join(", ")}${l.length > 10 ? ` e mais ${l.length - 10}` : ""}`;

// ---------------------------------------------------------------- filas

/** Espera por uma vez, em ordem de chegada: quem ainda não cabe não é passado para trás por quem chegou depois dele. */
class Fila<T> {
  private esperando: { x: T; chamar(v: boolean): void }[] = [];

  /** `cabe(x, antes)`: `antes` são os que chegaram primeiro e continuam esperando */
  constructor(private cabe: (x: T, antes: readonly T[]) => boolean, private ocupar: (x: T) => void) {}

  /** Falso quando pararam antes da vez: nada ficou ocupado. */
  entrar(x: T, sig?: AbortSignal): Promise<boolean> {
    if (sig?.aborted) return Promise.resolve(false);
    return new Promise((ok) => {
      const desistir = () => {
        this.esperando = this.esperando.filter((e) => e !== eu);
        ok(false);
        this.andar();
      };
      const eu = {
        x,
        chamar: (v: boolean) => {
          sig?.removeEventListener("abort", desistir);
          ok(v);
        },
      };
      this.esperando.push(eu);
      sig?.addEventListener("abort", desistir, { once: true });
      this.andar();
    });
  }

  /** Alguém saiu: chama os que já cabem. */
  andar() {
    const antes: T[] = [];
    for (const e of [...this.esperando]) {
      if (!this.cabe(e.x, antes)) {
        antes.push(e.x);
        continue;
      }
      this.esperando = this.esperando.filter((y) => y !== e);
      this.ocupar(e.x);
      e.chamar(true);
    }
  }
}

/** A reserva pode ser de outro fabricante, e o texto de sistema muda com ele. Montado uma vez, para o cache dela valer. */
function comOTextoDele(d: TurnDriver, sistema: (modelo: string) => string): TurnDriver {
  let texto: string | undefined;
  return {
    get model() {
      return d.model;
    },
    turn: (ctx, t) => d.turn({ ...ctx, systemPrompt: (texto ??= sistema(d.model)) }, t),
  };
}

interface Escritor { id: string; nome: string; areas: readonly string[] }
/** Quem só lê e rodou um comando que pode ter gravado, ou quem grava. `sozinho` cai quando outro pode ter mexido na pasta no mesmo tempo. */
interface Vigia { foto?: string; sozinho: boolean }

const CHEFE = "chefe";

/** O que a revisão precisa saber além do contrato de `ResultadoDelegacao`. */
export interface Delegado extends ResultadoDelegacao {
  /** ele só lê e mudou a pasta. Com `encerrarCom` o Chefe não vê `texto`: quem chamou é que passa este aviso adiante */
  mexeu?: string;
  /** o modelo dele caiu, e o de reserva não podia entrar (`semFabricantes`) */
  semReserva?: boolean;
}

/** O que só o app pede, além de `OpcoesDelegacao`. */
export interface OpcoesDoApp extends OpcoesDelegacao {
  /** um item de uma lista, ou quem decide um desacordo: nada que grave é aceito, e a falha não conta para desligar o especialista */
  soLeitura?: boolean;
  /** o modelo de reserva dele não entra se for de um destes fabricantes */
  semFabricantes?: readonly string[];
}

// ---------------------------------------------------------------- delegação

/** Delegação: confere quem pode ser chamado e as cotas do nível, espera a vez, reserva o dinheiro e roda o especialista. */
export class Delegacao {
  private h: HostConversa;
  /** quem está gravando agora: dois que gravam no mesmo lugar não andam juntos */
  private escritores = new Map<string, Escritor>();
  private vezDeEscrever = new Fila<Escritor>(
    (x, antes) => ![...this.escritores.values(), ...antes].some((e) => areasSeCruzam(e.areas, x.areas)),
    (x) => this.ocupar(x),
  );
  private rodando = 0;
  /** cada um entra com o limite de simultâneos do nível do trabalho dele */
  private vagas = new Fila<number>((limite, antes) => !antes.length && this.rodando < limite, () => void this.rodando++);
  private vigias = new Set<Vigia>();
  /** Capturas do projeto rodando feitas depois da última gravação, pelo Chefe ou por quem ele chamou. A conversa zera a cada execução. */
  telas: FeitoPeloAgente["capturas"] = [];
  /** quantas vezes o comando de quem só lê mudou a pasta: o que mudou assim ninguém revisou */
  mudancasDeLeitor = 0;

  constructor(private n: Nucleo) {
    this.h = n.h;
  }

  /**
   * A chamada `delegar` do Chefe, ou uma automática do app (`automatico`: fora das cotas do nível). Confere o pedido, roda o
   * especialista e devolve a entrega; `texto` é o que volta ao Chefe. Uma recusa volta com `id` vazio.
   */
  async executar(args: Record<string, unknown>, ctx: MsgCtx, sig?: AbortSignal, o: OpcoesDoApp = {}): Promise<Delegado> {
    const recusa = (texto: string, disparo?: string): ResultadoDelegacao => {
      if (disparo) this.h.registro.disparo(ctx.raiz, disparo);
      return { id: "", agente: typeof args.agente === "string" ? args.agente : "", texto: `erro: ${texto}`, estado: "falhou", modelo: "", custoUsd: 0, turnos: 0, arquivos: [], feito: nadaFeito() };
    };
    const todos = this.h.especialistas();
    const pedido = lerPedido(args, todos.map((e) => e.id), (a) => todos.find((e) => e.id === a)?.escrita ?? []);
    if ("faltou" in pedido) return recusa(`pedido recusado. Falta: ${pedido.faltou.join("; ")}. Corrija isso e mande de novo.`, `pedido recusado: falta ${pedido.faltou.join(", ")}`);
    const esp = todos.find((e) => e.id === pedido.agente)!;
    const desligado = () =>
      this.n.equipe.desligados.has(esp.id) ? recusa(`${esp.id} está desligado nesta conversa porque falhou ${TETOS.falhasParaDesligar} vezes. Faça você mesmo ou use outro especialista.`, `disjuntor: ${esp.id} desligado`) : undefined;
    const simplificou = () =>
      !o.automatico && ctx.trabalho?.simplificar ? recusa("o usuário pediu para terminar mais simples: sem novas delegações. Feche com o que já está feito.", "terminar mais simples: delegação recusada") : undefined;
    const noTeto = () => {
      const teto = this.h.tetoAtingido?.();
      return teto ? recusa(`${teto}. Nada novo começa: responda ao usuário com o que você tem.`, `teto: ${clip(teto, 200)}`) : undefined;
    };
    const cedo = desligado() ?? simplificou();
    if (cedo) return cedo;
    const falta = especialistaIndisponivel(this.h, esp);
    if (falta) return recusa(`${esp.id} não está disponível nesta instalação: ${falta}. Siga sem ele e diga ao usuário o que ficou sem conferir.`, `indisponível: ${esp.id} ${falta}`);

    let desfazer = () => {};
    if (!o.automatico) {
      const r = this.contar(esp, pedido, ctx, o.doPlano);
      if ("recusa" in r) return recusa(r.recusa, r.disparo);
      desfazer = r.desfazer;
    }
    /** o que pode ter mudado enquanto ele esperava na fila; confere de novo antes de começar */
    const impedido = () => {
      const r = desligado() ?? simplificou() ?? noTeto();
      if (r) desfazer();
      return r;
    };
    const antes = impedido();
    if (antes) return antes;

    const parado = (): ResultadoDelegacao => {
      desfazer();
      return { ...recusa("parado antes de começar"), parou: "usuario" };
    };
    const id = `d-${randomUUID()}`;
    const areas = esp.escrita.length ? areasDoPedido(esp.escrita, pedido.grava_em) : [];
    // a vez, a vaga e só então o dinheiro: ninguém segura saldo parado na fila
    if (areas.length && !(await this.vezDeEscrever.entrar({ id, nome: esp.nome, areas }, sig))) return parado();
    try {
      if (!(await this.vagas.entrar(ctx.regras?.simultaneos ?? Infinity, sig))) return parado();
      try {
        if (sig?.aborted) return parado();
        const agora = impedido();
        if (agora) return agora;
        const mudancas = this.mudancasDeLeitor;
        // chamado antes de alguém gravar, ele leu o projeto, e não a mudança. Olha enquanto ele começa, para não atrasá-lo
        const haviaMudanca = esp.id === "revisor-codigo" ? this.haMudanca(ctx) : undefined;
        const r = await this.rodarEspecialista(id, esp, pedido, areas, ctx, sig, o);
        if (!r.id) desfazer();
        ctx.custoEspecialistas += r.custoUsd;
        if (r.arquivos.length) {
          ctx.escreveu = true;
          ctx.revisado = false;
        }
        // parado antes do primeiro turno, ele não olhou nada
        if (r.estado !== "falhou" && r.turnos > 0 && (await haviaMudanca)) {
          // o que um comando dele mudou na pasta ele não revisou
          ctx.revisado = this.mudancasDeLeitor === mudancas;
          ctx.houveRevisao = true;
          ctx.semRevisao = undefined;
          ctx.revisaoParcial = r.estado === "parcial";
        }
        return r;
      } finally {
        this.rodando--;
        this.vagas.andar();
      }
    } finally {
      if (areas.length) this.soltar(id);
    }
  }

  /** Este trabalho já mudou a pasta? Sem a foto, vale o que se sabe dele. */
  private async haMudanca(ctx: MsgCtx): Promise<boolean> {
    const foto = ctx.trabalho?.foto;
    const patch = foto ? await this.h.diff(foto).catch(() => undefined) : undefined;
    return patch === undefined ? ctx.escreveu : !!patch.trim();
  }

  /** Os modelos do arquivo dele, como o motorista os resolve hoje. Sem o especialista ou sem a chave, vazio. */
  modelosDe(agente: string): { principal?: string; reserva?: string } {
    const esp = this.h.especialistas().find((e) => e.id === agente);
    const ver = (modelo: string | undefined) => {
      if (!esp || !modelo) return undefined;
      const explicito = modeloExplicito(modelo);
      if (explicito) return explicito;
      try {
        return this.h.driver({ agente, papel: esp.papel, tier: nivelDoModelo(modelo), ferramentas: [], roteiro: () => "" }).model;
      } catch {
        return undefined;
      }
    };
    const [principal, reserva] = [ver(esp?.modelo), ver(esp?.modeloReserva)];
    return { ...(principal ? { principal } : {}), ...(reserva ? { reserva } : {}) };
  }

  /**
   * Quem o Chefe pode chamar, e quantas vezes (seções 5.2 e 5.3 do plano). Conta a chamada; `desfazer` devolve a conta quando
   * ela não chega a começar.
   */
  private contar(esp: Especialista, pedido: PedidoDelegacao, ctx: MsgCtx, doPlano = false): { desfazer: () => void } | { recusa: string; disparo: string } {
    const { regras } = ctx;
    const citado = ctx.chamadosComArroba?.get(esp.id);
    const comArroba = citado !== undefined && citado < TETOS.chamadasPorArroba;
    const grupo = grupoPadrao(esp);
    if (regras && !comArroba && !podeChamar(regras.id, { grupo, aPartirDe: esp.aPartirDe ?? aPartirDePadrao(grupo) })) {
      const jaUsou = citado !== undefined ? `, e as ${TETOS.chamadasPorArroba} chamadas do @${esp.id} já foram usadas` : "";
      return {
        recusa: `no nível ${regras.nome} você não pode chamar ${esp.id}${jaUsou}. Faça você mesmo ou use quem o estado do Armes lista. Se só ele resolve, diga ao usuário: ele pode escrever @${esp.id} na mensagem ou subir o nível.`,
        disparo: `nível ${regras.id}: ${esp.id} recusado`,
      };
    }
    // uma parte do plano tem as tentativas contadas pelo condutor, e o pedido pode ser o mesmo
    const chave = `${esp.id}|${pedido.tarefa.toLowerCase().replace(/\s+/g, " ").replace(/\(parte \d+\)/, "").trim()}`;
    const vezes = ctx.porTarefa.get(chave) ?? 0;
    if (!doPlano && vezes >= TETOS.mesmaTarefaMesmoEspecialista)
      return { recusa: `esta tarefa já foi a ${esp.id} ${TETOS.mesmaTarefaMesmoEspecialista} vezes neste trabalho. Mude o pedido, faça você mesmo ou responda ao usuário com o que travou.`, disparo: `teto: mesma tarefa para ${esp.id}` };
    if (!comArroba) {
      const cota = regras ? regras.delegacoes * (ctx.trabalho?.contadores.cotas ?? 1) : Infinity;
      if (ctx.delegacoes >= cota) {
        ctx.faltouDelegacao = true;
        return { recusa: `as ${cota} delegações deste trabalho acabaram. Siga você mesmo com o que falta, ou responda ao usuário com o que você tem.`, disparo: "teto: delegações por mensagem" };
      }
    }

    const somar = (d: 1 | -1) => {
      ctx.porTarefa.set(chave, (ctx.porTarefa.get(chave) ?? 0) + d);
      if (comArroba) ctx.chamadosComArroba!.set(esp.id, (ctx.chamadosComArroba!.get(esp.id) ?? 0) + d);
      else ctx.delegacoes += d;
    };
    somar(1);
    return { desfazer: () => somar(-1) };
  }

  /**
   * O Chefe vai gravar em `caminho` (ausente = em qualquer lugar, caso do bash). Livre: ocupa a área até `soltar()`. Ocupada:
   * recusa em vez de esperar, porque a delegação só termina depois do turno em que ele está.
   */
  vezDoChefe(caminho?: string): { ok: true; soltar(): void } | { ok: false; quem: string; areas: readonly string[] } {
    const areas = [caminho === undefined ? "**" : this.relativo(caminho)];
    const outro = [...this.escritores.values()].find((e) => !e.id.startsWith(CHEFE) && areasSeCruzam(e.areas, areas));
    if (outro) return { ok: false, quem: outro.nome, areas: outro.areas };
    const id = `${CHEFE}-${randomUUID()}`;
    this.ocupar({ id, nome: "Chefe", areas });
    return { ok: true, soltar: () => this.soltar(id) };
  }

  /** Caminho a partir da pasta do projeto, como as áreas. Fora dela a gravação é recusada adiante; aqui vale como qualquer lugar. */
  relativo(caminho: string): string {
    const raiz = this.h.dir();
    const r = relative(raiz, resolve(raiz, caminho)).replace(/\\/g, "/");
    return !r || r.startsWith("..") || /^([a-z]:|\/)/i.test(r) ? "**" : r;
  }

  private ocupar(e: Escritor) {
    this.escritores.set(e.id, e);
    for (const v of this.vigias) v.sozinho = false;
  }

  private soltar(id: string) {
    if (this.escritores.delete(id)) this.vezDeEscrever.andar();
  }

  /** Foto antes do primeiro comando de um leitor que pode gravar: o diff dela diz se ele mudou a pasta. */
  private async vigiar(esp: Especialista): Promise<Vigia> {
    const v: Vigia = { sozinho: !this.escritores.size && !this.vigias.size };
    for (const outro of this.vigias) outro.sozinho = false;
    this.vigias.add(v);
    const foto = await this.n.foto(() => this.h.snapshot(`antes: ${esp.nome}`)).catch(() => undefined);
    if (foto) v.foto = foto;
    return v;
  }

  private async rodarEspecialista(
    id: string,
    esp: Especialista,
    pedido: PedidoDelegacao,
    areas: readonly string[],
    ctx: MsgCtx,
    sigPai: AbortSignal | undefined,
    o: OpcoesDoApp,
  ): Promise<Delegado> {
    const { mes } = this.h;
    const ctrl = new AbortController();
    const onPai = () => ctrl.abort();
    sigPai?.addEventListener("abort", onPai, { once: true });
    const signal = ctrl.signal;
    const grava = areas.length > 0;
    const direta = esp.conversaDireta;
    /** só a que foi aberta aqui; a que veio em `o.reservaMes` é de quem chamou */
    let reservaPropria: string | undefined;
    let ativo: AgenteAtivo | undefined;
    let vigia: Vigia | undefined;
    /** a pasta antes de quem grava começar */
    let snapshot: string | undefined;
    /** quem grava rodou um comando que pode ter mudado a pasta por fora de write_file e edit_file */
    let podeTerGravado = false;
    /** ou uma ferramenta de fora, que também não passa pelas áreas dele */
    let usouMcp = false;
    let semReserva = false;
    let feito = nadaFeito();
    const arquivos = new Set<string>();
    let custo = 0;
    let turnos = 0;
    let modeloEmUso = () => "";
    /** o que foi medido, igual em qualquer jeito de terminar */
    const medido = () => ({ id, agente: esp.id, modelo: modeloEmUso(), custoUsd: custo, turnos, arquivos: [...arquivos], feito });
    const patchDele = async () => (snapshot ? await this.h.diff(snapshot) : undefined);
    /** Anota o que ele mudou, também pelo bash; `patch` ausente = não deu para olhar. Só lista o que está nas áreas dele. */
    const anotarMudancas = (patch: string | undefined) => {
      for (const a of arquivosDoDiff(diffNasAreas(patch ?? "", areas))) arquivos.add(a);
      if (patch === undefined ? !podeTerGravado : !patch.trim()) return;
      ctx.escreveu = true;
      ctx.revisado = false;
    };
    /** O que mudou fora das áreas dele enquanto só ele gravava: `write_file` não deixa, mas um comando sim. */
    const mudouFora = (patch: string | undefined): string[] => {
      if (!grava || !vigia?.sozinho || !(podeTerGravado || usouMcp) || !patch) return [];
      const dele = new Set(arquivosDoDiff(diffNasAreas(patch, areas)));
      const fora = arquivosDoDiff(patch).filter((a) => !dele.has(a));
      if (fora.length) this.h.registro.disparo(id, `mudou fora das áreas dele: ${algunsArquivos(fora)}`);
      return fora;
    };
    const semSaldo = (motivo: string): ResultadoDelegacao => {
      this.h.registro.disparo(ctx.raiz, `limite do mês: ${esp.id} não começou`);
      return { ...medido(), id: "", estado: "falhou", parou: "mes", texto: `erro: ${esp.nome} não começou. ${motivo} Não chame outros: responda ao usuário com o que você tem.` };
    };
    try {
      if (mes && !o.reservaMes) {
        // a estimativa depende do modelo, que só o motorista sabe, e o motorista precisa da reserva: abre zerada e cresce logo abaixo
        const r = mes.reservar({ usd: 0, agente: esp.id, projeto: this.h.projeto });
        if (!r.ok) return semSaldo(r.motivo);
        reservaPropria = r.id;
      }
      const reservaMes = o.reservaMes ?? reservaPropria;
      const demoFalha = /\[demo:falha(-tudo)?\]/.test(pedido.tarefa);
      const demoFalhaTudo = /\[demo:falha-tudo\]/.test(pedido.tarefa);
      // preenchida lá embaixo: montar as ferramentas depende do modelo, que só o motorista sabe
      const ferramentas: string[] = [];
      const base = { agente: esp.id, papel: esp.papel, ferramentas, roteiro: (c: Context) => roteiroEspecialista(esp.id, c), afinidade: `conversa:${this.h.projeto}:${esp.id}`, ...(reservaMes ? { reservaMes } : {}) };
      const spec = (modelo: string, esforco: SpecDriver["esforco"], falha: boolean): SpecDriver => {
        const explicito = modeloExplicito(modelo);
        return { ...base, tier: nivelDoModelo(modelo), ...(explicito ? { modelo: explicito } : {}), ...(esforco ? { esforco } : {}), ...(falha ? { demoFalha: true } : {}) };
      };
      const esforco = o.modelo?.esforco ?? esp.esforco;
      let principal: TurnDriver;
      let reserva: TurnDriver | undefined;
      try {
        principal = this.h.driver(spec(o.modelo?.modelo ?? esp.modelo, esforco, demoFalha && !o.reserva));
        reserva = esp.modeloReserva ? this.h.driver(spec(esp.modeloReserva, esp.esforco, demoFalhaTudo)) : undefined;
      } catch (e) {
        return this.falhaDeEspecialista(id, esp, `não consegui preparar o modelo: ${(e as Error).message}`, o);
      }
      if (reserva && o.semFabricantes?.includes(fabricanteDe(reserva.model))) {
        reserva = undefined;
        semReserva = true;
      }
      if (o.reserva && reserva) [principal, reserva] = [reserva, undefined];
      if (mes && reservaPropria && !mes.garantir(reservaPropria, estimarAgente(this.h.preco?.(principal.model), esp.maxTurnos)))
        return semSaldo(mes.motivoParaNaoComecar() ?? "O que resta do limite do mês não cobre mais um especialista.");
      let trocouPara: string | undefined;
      const sistema = (modelo: string) => this.textoDeSistema(esp, pedido, modelo, o.encerrarCom?.name);
      const driver = driverComReserva(principal, reserva && comOTextoDele(reserva, sistema), (erro) => {
        trocouPara = reserva?.model;
        this.h.registro.disparo(id, `modelo de reserva: ${principal.model} falhou (${clip(erro, 160)}); seguiu com ${reserva?.model}`);
      }, { parado: () => signal.aborted });
      modeloEmUso = () => driver.model;
      const eu: AgenteAtivo = { id, agente: esp.id, nome: esp.nome, papel: esp.papel, estado: "working", tarefa: pedido.tarefa.replace(/\[[^\]]*\]/g, "").trim(), custoUsd: 0, ctrl };
      ativo = eu;
      this.n.equipe.ativos.set(id, eu);
      this.n.equipe.emitirEquipe();
      this.h.registro.abrir({ id, projeto: this.h.projeto, mensagem: ctx.id, pai: ctx.raiz, agente: esp.id, pedido, modelo: driver.model, inicio: Date.now(), ...(ctx.regras ? { nivel: ctx.regras.id } : {}), ...(esforco ? { esforco } : {}) });
      if (grava) {
        vigia = { sozinho: this.escritores.size === 1 && !this.vigias.size };
        this.vigias.add(vigia);
      }
      snapshot = grava ? await this.n.foto(() => this.h.snapshot(`antes: ${esp.nome}`)) : undefined;
      if (snapshot) this.h.registro.disparo(id, `snapshot antes: ${snapshot}`);
      const ws = this.n.workspace(signal, { nome: esp.nome, papel: esp.papel }, { rede: "perguntar", ...(grava ? { writePaths: areas } : {}) });
      let entrega: Entrega | undefined;
      let relato: Record<string, unknown> | undefined;
      let devolvida = false;
      let conf: EvidenciasConferidas = { validas: [], antigas: [], descartadas: [] };
      let input = 0;
      let output = 0;
      let cacheRead = 0;
      let cacheWrite = 0;
      let ultimoTurno = 0;
      const anotarUso = () => this.h.registro.uso(id, { input, output, cacheRead, cacheWrite, custoUsd: custo, turnos, modelo: driver.model, ...(trocouPara ? { reserva: trocouPara } : {}) });
      const prompt = [
        `Pedido do agente principal:\n${pedido.tarefa}`,
        pedido.contexto ? `Contexto:\n${pedido.contexto}` : "",
        pedido.arquivos?.length ? `Arquivos relevantes: ${pedido.arquivos.join(", ")}` : "",
        pedido.fora_do_escopo ? `Fora do escopo: ${pedido.fora_do_escopo}` : "",
        `Pronto quando: ${pedido.pronto_quando}`,
      ]
        .filter(Boolean)
        .join("\n\n");
      const encerrar = (): ToolOutput => ({ text: "ok: entrega registrada.", encerrar: true, ...(grava ? { verificarAntesDeEncerrar: true, cutucarUmaVez: true } : {}) });
      const entregar: FerramentaDaConversa = o.encerrarCom
        ? {
            tool: o.encerrarCom,
            run: async (a) => {
              relato = a;
              // só o que serve a qualquer relato; o conteúdo, quem chamou valida. A pessoa lê este resumo no painel Agentes
              entrega = { ...lerEntrega({ estado: a.estado ?? "ok", nao_conferido: a.nao_conferido }), resumo: "Terminou e entregou o que achou." };
              return encerrar();
            },
          }
        : {
            tool: TOOL_ENTREGAR,
            run: async (a) => {
              const e = lerEntrega(a);
              conf = conferirEvidencias(e, feito);
              const dev = devolvida ? null : devolucaoDaEntrega(e, conf, arquivos.size > 0 || (podeTerGravado && !!diffNasAreas((await patchDele()) ?? "", areas)));
              if (dev) {
                devolvida = true;
                this.h.registro.disparo(id, `entrega recusada: ok sem evidência (${conf.descartadas.length} descartada(s), ${conf.antigas.length} de antes da última gravação)`);
                return dev;
              }
              entrega = e;
              return encerrar();
            },
          };
      const perguntar: FerramentaDaConversa = { tool: TOOL_PERGUNTAR, run: (a, x) => this.n.cartoes.perguntaDireta(esp, eu, a, x.signal) };
      let devolucoesDePortao = 0;
      /** segredo, teste adulterado e enchimento no que ELE gravou: o que outro fez ao lado não é cobrado dele */
      const portao = (patch: string | undefined) => {
        const dele = diffNasAreas(patch ?? "", areas);
        return dele.trim() ? portoesDoDiff(dele) : null;
      };
      const conjunto = await this.n.caixa.montar({ quem: esp.nome, esp, ctx, ws, signal, modelo: () => driver.model, proprias: [entregar, ...(direta ? [perguntar] : [])], aoGastar: (usd) => {
        eu.custoUsd = custo += usd;
        this.h.custo(gastoDaBusca(esp.id, esp.papel, usd));
        anotarUso();
      } });
      feito = conjunto.feito;
      ferramentas.push(...conjunto.tools.map((t) => t.name));
      const r = await runAgentLoop(
        driver,
        {
          system: sistema(principal.model),
          prompt,
          tools: conjunto.tools,
          maxTurns: esp.maxTurnos,
          maxUsd: Infinity,
          repeatWindow: 3,
          truncateChars: 30_000,
          // uma vez basta: a entrega de quem gravou já exige um comando rodado depois da última gravação
          ...(grava ? { verifyBeforeStop: 1, requireWrite: false } : {}),
          pruneKeep: 0,
          pruneAboveTokens: 0,
          stablePrefix: true,
          // com reserva, o principal usa até 3 tentativas e sobram 2 para ela
          maxRetries: reserva ? 4 : 2,
          signal,
        },
        {
          // antes de cada turno: o relógio é o do trabalho inteiro, e o dinheiro é o do mês
          check: () => {
            if (ctx.tempoEsgotado?.()) return PAROU_TEMPO;
            if (mes && reservaMes && !mes.garantir(reservaMes, estimarTurno(this.h.preco?.(driver.model), ultimoTurno))) return PAROU_MES;
            return null;
          },
          exec: async (c, sig) => {
            const a = (c.arguments ?? {}) as { path?: unknown; command?: unknown };
            if (o.soLeitura && (c.name === "write_file" || c.name === "edit_file" || c.name.startsWith("mcp__") || (c.name === "bash" && !bashSoLe(String(a.command ?? ""))))) {
              this.h.registro.disparo(id, `só leitura: ${c.name === "bash" ? "comando que pode gravar recusado" : "gravação recusada"}`);
              return "erro: neste trabalho você só lê. Siga com o que dá para ler, e diga em nao_conferido o que faltou.";
            }
            if (c.name === "bash" && !bashSoLe(String(a.command ?? ""))) {
              // a mesma porta do Chefe: sem ela, quem só lê gravaria por comando antes do combinado
              const pode = ctx.regras?.plano && ctx.trabalho ? podeRodar(ctx.trabalho, String(a.command ?? "")) : undefined;
              if (pode && !pode.ok) return `erro: ${pode.motivo}. Siga lendo, e diga em nao_conferido o que precisava deste comando.`;
              if (!pode && !o.automatico && ctx.regras?.contrato && !ctx.trabalho?.contrato) return "erro: antes de o Chefe registrar o contrato só rodam comandos de leitura. Siga lendo, e diga em nao_conferido o que precisava deste comando.";
              if (grava) podeTerGravado = true;
              else vigia ??= await this.vigiar(esp);
            }
            if (c.name.startsWith("mcp__")) usouMcp = true;
            const vistas = feito.capturas.length;
            const out = await conjunto.exec(c, sig);
            if (c.name === "write_file" || c.name === "edit_file" || c.name.startsWith("mcp__") || (grava && c.name === "bash" && !bashSoLe(String(a.command ?? "")))) this.telas = [];
            else if (c.name === "capturar_tela" && (this.h.veImagem?.(driver.model) ?? true)) this.telas.push(...feito.capturas.slice(vistas).filter((t) => ehLocal(t.url)));
            if (out === undefined) return `erro: ferramenta ${c.name} não está disponível para ${esp.nome}`;
            if (c.name === "write_file" || c.name === "edit_file") {
              const caminho = String(a.path ?? "");
              const texto = typeof out === "string" ? out : out.text;
              // caminho absoluto dentro da pasta também vale: na lista ele sai como os do diff
              const rel = this.relativo(caminho);
              if (/^ok/.test(texto)) arquivos.add(rel === "**" ? posix.normalize(caminho.replace(/\\/g, "/")) : rel);
              if (/^erro: bloqueado/.test(texto)) this.h.registro.disparo(id, `gravação recusada fora da área: ${caminho}`);
            }
            return out;
          },
          onToolStart: (c) => eventoFerramenta(this.h, c, "running", undefined, undefined, eu),
          onToolEnd: (c, out, ms) => {
            eventoFerramenta(this.h, c, undefined, out, ms, eu);
            this.h.registro.ferramenta(id, { nome: c.name, resumo: resumoFerramenta(c), status: toolOutcome(c.name, out).status, ms });
          },
          onTurn: ({ message, usage }) => {
            custo += usage.costUsd;
            ultimoTurno = usage.costUsd;
            input += usage.input;
            output += usage.output;
            cacheRead += usage.cacheRead;
            cacheWrite += usage.cacheWrite;
            turnos++;
            eu.custoUsd = custo;
            this.h.custo({ agente: esp.id, papel: esp.papel, modelo: driver.model, input: usage.input, output: usage.output, custoUsd: usage.costUsd, turnos: 1, cacheRead: usage.cacheRead, cacheWrite: usage.cacheWrite, ...(usage.costSource ? { fonte: usage.costSource } : {}) });
            anotarUso();
            const txt = message.content.map((p) => (p.type === "text" ? p.text : "")).join("").replace(/\s+/g, " ").trim();
            if (message.content.some((p) => p.type === "toolCall") && txt) this.h.evento({ type: "narration", bench: "conversa", agent: id, quem: eu.nome, text: clip(txt, 400) });
          },
          review: async () => {
            const p = portao(await patchDele());
            if (!p) return null;
            this.h.registro.disparo(id, `portão: ${clip(p, 300)}`);
            return ++devolucoesDePortao <= TETOS.devolucoesDePortao ? `[Armes] ${p}` : null;
          },
        },
      ).catch((e: unknown): AgentLoopResult => {
        // o saldo acabou no meio de um turno: é parada, com o que já foi feito, e não falha dele
        if (e instanceof AgentLoopError && e.cause instanceof LimiteMensalError) return { ...e.partial, status: "stopped", stopReason: PAROU_MES };
        throw e;
      });
      eu.estado = "done";
      const parouNoTeto = r.status === "stopped" ? traduzirParada(r.stopReason) : undefined;
      const semEntregar = (estado: Entrega["estado"], resumo: string, pendente: string[] = []): Entrega => ({ estado, resumo, evidencias: [], nao_conferido: [], pendente, perguntas: [] });
      let final: Entrega =
        entrega ??
        (r.status === "aborted"
          ? semEntregar("parcial", "Parado pelo usuário antes de entregar.")
          : parouNoTeto
            ? semEntregar("parcial", r.text.trim() || "Parou no teto antes de entregar.", [`parou no teto: ${parouNoTeto}`])
            : semEntregar("falhou", `Parou sem entregar. Última resposta: ${clip(r.text.trim() || "(vazia)", 600)}`));
      // ele entregou, mas o laço ainda pedia uma conferência quando parou: ninguém viu como ficou
      if (r.status !== "done" && final.estado === "ok") final = { ...final, estado: "parcial", pendente: [...final.pendente, parouNoTeto ? `parou no teto: ${parouNoTeto}` : "parado pelo usuário antes da última conferência"] };
      const patch = r.status === "aborted" ? undefined : await patchDele();
      anotarMudancas(patch);
      // portão ainda aberto depois das devoluções (ou de uma parada no teto): a entrega não vale como "ok"
      const aberto = portao(patch);
      if (aberto) final = { ...final, estado: final.estado === "ok" ? "parcial" : final.estado, pendente: [...final.pendente, aberto] };
      const fora = mudouFora(patch);
      const mexeu = vigia && !grava ? await this.oQueOLeitorMudou(esp, vigia, ctx) : undefined;
      if (mexeu) {
        this.h.registro.disparo(id, mexeu);
        final = { ...final, pendente: [...final.pendente, mexeu] };
      }
      if (final.estado === "falhou" && !o.doPlano && !o.soLeitura) this.n.equipe.contarFalha(esp);
      this.h.registro.fechar(id, {
        estado: r.status === "aborted" ? "parado" : final.estado,
        entrega: { ...final, arquivos: [...arquivos], evidenciasValidas: conf.validas, evidenciasAntigas: conf.antigas, evidenciasDescartadas: conf.descartadas, ...(relato ? { relato } : {}) },
      });
      const parou = r.status === "aborted" ? "usuario" : r.stopReason === "maxTurns" ? "turnos" : r.stopReason === PAROU_TEMPO ? "tempo" : r.stopReason === PAROU_MES ? "mes" : undefined;
      return {
        ...medido(),
        texto: textoDaEntrega({ agente: esp.nome, entrega: final, conferidas: conf, arquivos: [...arquivos], ...(fora.length ? { fora: algunsArquivos(fora) } : {}), custoUsd: custo, turnos, ...(parouNoTeto ? { parouNoTeto } : {}), ...(trocouPara ? { reserva: trocouPara } : {}) }),
        estado: final.estado,
        ...(relato ? { relato } : {}),
        ...(parou ? { parou } : {}),
        ...(mexeu ? { mexeu } : {}),
      };
    } catch (e) {
      if (ativo) ativo.estado = "error";
      const msg = e instanceof Error ? e.message : String(e);
      // falhou, mas o que ele já tinha gravado continua na pasta
      const patch = signal.aborted ? undefined : await patchDele().catch(() => undefined);
      anotarMudancas(patch);
      const fora = mudouFora(patch);
      const mexeu = vigia && !grava ? await this.oQueOLeitorMudou(esp, vigia, ctx).catch(() => undefined) : undefined;
      if (mexeu) this.h.registro.disparo(id, mexeu);
      this.h.registro.fechar(id, { estado: signal.aborted ? "parado" : "falhou", entrega: { erro: msg, ...(arquivos.size ? { arquivos: [...arquivos] } : {}) } });
      if (signal.aborted) return { ...medido(), texto: `Entrega de ${esp.nome}: parcial (parado pelo usuário).`, estado: "parcial", parou: "usuario" };
      const falha = this.falhaDeEspecialista(id, esp, msg, o);
      const ficou = mexeu ?? [arquivos.size ? `Antes de falhar ele mudou: ${[...arquivos].join(", ")}. Confira como ficou.` : "", fora.length ? `Mudou também, fora das áreas dele: ${algunsArquivos(fora)}.` : ""].filter(Boolean).join(" ");
      return { ...falha, ...medido(), texto: [falha.texto, ficou].filter(Boolean).join(" "), ...(semReserva ? { semReserva } : {}) };
    } finally {
      sigPai?.removeEventListener("abort", onPai);
      if (vigia) this.vigias.delete(vigia);
      if (reservaPropria) mes?.soltar(reservaPropria);
      // fica na equipe até a próxima mensagem (a tela ainda mostra as linhas dele com o nome certo)
      if (ativo) {
        if (ativo.estado === "working" || ativo.estado === "waiting") ativo.estado = signal.aborted ? "error" : "done";
        this.n.equipe.emitirEquipe();
      }
    }
  }

  /** O texto de sistema dele, num lugar só: `modelo` é o que vai rodar, e `ferramentaFinal`, a que encerra no lugar de `entregar`. */
  private textoDeSistema(esp: Especialista, pedido: PedidoDelegacao, modelo: string, ferramentaFinal?: string): string {
    return systemEspecialista({ ...esp, escrita: pedido.grava_em ?? esp.escrita }, esp.conversaDireta, {
      dir: this.h.dir(),
      memoria: this.h.memoria(),
      carregarSkill: (s) => this.h.skills().carregar(s),
      modelo,
      testes: this.h.comandosDeTeste(),
      ...(ferramentaFinal ? { encerrarCom: ferramentaFinal } : {}),
    });
  }

  /** O aviso de que quem só lê mudou a pasta. Com outro gravando ao mesmo tempo não dá para saber quem foi: não acusa ninguém. */
  private async oQueOLeitorMudou(esp: Especialista, v: Vigia, ctx: MsgCtx): Promise<string | undefined> {
    const patch = v.foto ? await this.h.diff(v.foto) : undefined;
    if (patch !== undefined && !patch.trim()) return undefined;
    // sem a foto não dá para saber: conta como mudança, e as conferências do trabalho rodam
    ctx.escreveu = true;
    ctx.revisado = false;
    this.mudancasDeLeitor++;
    this.telas = [];
    if (!patch || !v.sozinho) return undefined;
    const mudados = arquivosDoDiff(patch);
    return `${esp.nome} só lê, mas um comando dele mudou a pasta: ${algunsArquivos(mudados)}. Confira se isso devia ficar.`;
  }

  private falhaDeEspecialista(id: string, esp: Especialista, erro: string, o: OpcoesDoApp): ResultadoDelegacao {
    if (!o.doPlano && !o.soLeitura) this.n.equipe.contarFalha(esp);
    return { id, agente: esp.id, modelo: "", custoUsd: 0, turnos: 0, arquivos: [], feito: nadaFeito(), estado: "falhou", texto: `Entrega de ${esp.nome}: falhou. Motivo: ${clip(erro, 400)}.${o.doPlano || o.soLeitura ? "" : " Não mande o mesmo pedido de novo: faça você mesmo ou explique ao usuário."}` };
  }
}
