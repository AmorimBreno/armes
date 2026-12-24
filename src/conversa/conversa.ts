import { randomUUID } from "node:crypto";
import type { AssistantMessage, Context, ImageContent, Message, Tool, ToolCall } from "@earendil-works/pi-ai";
import { runAgentLoop, type ToolOutput, type TurnDriver, type TurnResult } from "../agent/loop.js";
import { matchWritePath, policyForMode, type AskRequest, type AuditLog } from "../agent/permissions.js";
import { buildAmbienteBlock, profileTools } from "../agent/profile.js";
import { Workspace } from "../agent/tools.js";
import { classificarComando } from "../core/loop/comando.js";
import { verificarIntegridadeDiff } from "../core/loop/integridade.js";
import { tocouSeguranca } from "../core/loop/seguranca.js";
import { detectarSlopNoDiff } from "../core/loop/slop.js";
import type { ExtraTool } from "../core/session.js";
import { summarizeArgs, toolOutcome, toolPath } from "../core/tool-events.js";
import { classifyFailure } from "../providers/failure.js";
import { ProviderError } from "../providers/types.js";
import type { PermissionMode, Tier, ToolName } from "../core/types.js";
import type { PapelBancada } from "../workbench/bancada.js";
import { ehLembrete, roteiroEspecialista, roteiroPrincipal } from "./demo.js";
import {
  conferirEvidencias,
  devolucaoDaEntrega,
  lerEntrega,
  lerPedido,
  textoDaEntrega,
  TOOL_DELEGAR,
  TOOL_ENTREGAR,
  type ComandoRodado,
  type Entrega,
  type PedidoDelegacao,
} from "./entrega.js";
import { modeloExplicito, nivelDoModelo, type Especialista } from "./especialistas.js";
import type { RegistroConversa } from "./registro.js";

/**
 * Chat simples do projeto (docs/PLANO-VERSAO-SIMPLES.md): um agente principal com as ferramentas de arquivo, bash,
 * perguntar, lista de tarefas, skills, MCP e `delegar`. Os especialistas começam com contexto limpo, gravam só nas
 * áreas deles, encerram com `entregar` (conferido pelo código) e não delegam de novo.
 */

export type NivelConversa = "economica" | "equilibrada" | "forte";

/** Pedido de um motorista de turnos (o anfitrião decide entre demo e modelo real). */
export interface SpecDriver {
  /** nome que aparece no registro (principal ou id do especialista) */
  agente: string;
  papel: PapelBancada | "chefe";
  tier: Tier;
  /** modelo explícito (`fornecedor/modelo`), quando o especialista fixa um ou o usuário escolhe um no chat */
  modelo?: string;
  /** esforço de raciocínio escolhido no chat (só vale em modelos que raciocinam) */
  esforco?: Esforco;
  ferramentas: string[];
  /** roteiro do modo demo */
  roteiro: (ctx: Context) => ReturnType<typeof roteiroPrincipal>;
  /** modo demo: este motorista falha (testes do modelo de reserva) */
  demoFalha?: boolean;
  afinidade?: string;
}

export const ESFORCOS = ["minimal", "low", "medium", "high"] as const;
export type Esforco = (typeof ESFORCOS)[number];
/** Modelo e esforço que o usuário escolheu na caixa de texto para o principal (vale da mensagem em diante). */
export interface EscolhaModelo {
  modelo?: string;
  esforco?: Esforco;
}

export interface CatalogoSkills {
  indice(): { name: string; description: string }[];
  carregar(nome: string): string;
}

/** Cartão aberto no chat (pergunta ou permissão). */
export interface CartaoConversa {
  id: string;
  q: string;
  opts: string[];
  recomendada?: string;
  kind: "question" | "permission";
  livre?: boolean;
  texto: string;
}

/** O especialista que fala numa mensagem: a tela mostra o nome e o rosto do papel dele. */
export interface AutorConversa {
  nome: string;
  papel: PapelBancada;
}

export interface HostConversa {
  projeto: string;
  dir(): string;
  nomeChefe(): string;
  modoPermissao(): PermissionMode;
  nivel(): NivelConversa;
  /** revisão em conselho no nível Forte ([MEDIR]) */
  conselho(): boolean;
  memoria(): string | undefined;
  driver(spec: SpecDriver): TurnDriver;
  especialistas(): Especialista[];
  skills(): CatalogoSkills;
  mcp(ids?: string[]): ExtraTool[];
  snapshot(label: string): Promise<string | undefined>;
  diff(snapshot: string): Promise<string | undefined>;
  comandosDeTeste(): string[];
  /** teto em US$ do agente principal por mensagem */
  limiteUsd(): number;
  /** motivo para não começar nada novo (teto de gasto do projeto), ou `undefined` */
  tetoAtingido?(): string | undefined;
  registro: RegistroConversa;
  audit?: AuditLog;
  askTimeoutMs?: number;
  /** grava e mostra uma mensagem no chat */
  mensagem(m: { id: string; from: "me" | "ai"; t: string; system?: boolean; queued?: boolean; discarded?: boolean; anexos?: string[]; quem?: AutorConversa; ask?: CartaoConversa }): void;
  /** fecha o cartão: `escolha` vira o "Você escolheu", `nota` vai no texto da mensagem, `texto` é a resposta escrita pelo usuário */
  fecharCartao(id: string, escolha: string, nota?: string, texto?: string): void;
  /** evento só para a tela (ferramenta, narração, texto ao vivo, equipe, estado) */
  evento(e: Record<string, unknown> & { type: string }): void;
  /** custo de um agente (medição do projeto) */
  custo(c: { agente: string; papel: string; modelo: string; input: number; output: number; custoUsd: number; turnos: number }): void;
  /** a conversa terminou uma mensagem (o anfitrião atualiza o projeto) */
  terminou?(): void;
}

/** Tetos de uma mensagem do usuário (regra 10 da seção 3.4). */
export const TETOS = {
  delegacoesPorMensagem: 8,
  mesmaTarefaMesmoEspecialista: 2,
  custoEspecialistasUsd: 3,
  falhasParaDesligar: 2,
  turnosPrincipal: 60,
  devolucoesDePortao: 2,
};

export const DEVOLVER = "Devolver ao chefe";

interface Tarefa {
  texto: string;
  estado: "falta" | "andamento" | "feito";
}

interface AgenteAtivo {
  id: string;
  agente: string;
  nome: string;
  papel: PapelBancada;
  estado: "working" | "waiting" | "done" | "error";
  tarefa: string;
  custoUsd: number;
  ctrl: AbortController;
}

/** Trabalho parado numa pergunta do chefe: a resposta continua com a mesma foto, os mesmos tetos e o mesmo gasto. */
interface Trabalho {
  ctx: MsgCtx;
  snapshot: string | undefined;
  turnos: number;
  custo: number;
  /** o que já tinha mudado quando a pergunta ficou esperando: se o diff for outro, alguém mexeu na pasta */
  patch?: string;
}

interface Mensagem {
  id: string;
  texto: string;
  /** id do cartão respondido: continua o trabalho que fez a pergunta */
  continua?: string;
  imagens?: ImageContent[];
  anexos?: string[];
}

/** marca de "conferido sem foto" em MsgCtx.conferido */
const SEM_FOTO = "sem foto";
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const textOfMsg = (m: Message): string =>
  typeof m.content === "string" ? m.content : (m.content as { type: string; text?: string }[]).map((c) => (c.type === "text" ? (c.text ?? "") : "")).join("");

/** Os padrões de gravação de dois especialistas podem tocar o mesmo arquivo? (prefixos fixos que se contêm) */
export function areasSeCruzam(a: readonly string[], b: readonly string[]): boolean {
  const base = (p: string) => p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\*.*$/, "");
  return a.some((x) => b.some((y) => base(x).startsWith(base(y)) || base(y).startsWith(base(x))));
}

/** Só as partes do diff que estão nas áreas dadas (padrões de gravação). */
export function diffNasAreas(patch: string, areas: readonly string[]): string {
  if (!areas.length) return "";
  const blocos = patch.split(/(?=^diff --git )/m);
  return blocos
    .filter((b) => {
      const m = /^diff --git a\/(.+?) b\/(.+)$/m.exec(b);
      return m ? matchWritePath(m[2], areas) || matchWritePath(m[1], areas) : false;
    })
    .join("");
}

/** Corta o histórico: resultados antigos de ferramentas viram nota curta; rodadas antigas viram um resumo. */
export function podarHistorico(msgs: Message[], maxChars = 240_000): Message[] {
  const out = msgs.map((m) => ({ ...m })) as Message[];
  const tam = () => out.reduce((s, m) => s + JSON.stringify(m).length, 0);
  const recentes = 30;
  for (let i = 0; i < out.length - recentes; i++) {
    const m = out[i];
    if (m.role === "toolResult" && !/^\[resultado/.test(textOfMsg(m))) out[i] = { ...m, content: [{ type: "text", text: `[resultado de ${m.toolName} omitido do histórico]` }] };
  }
  if (tam() <= maxChars) return out;
  // rodadas: de uma fala da pessoa até antes da próxima
  const inicios = out.map((m, i) => (m.role === "user" && !ehLembrete(textOfMsg(m)) && !textOfMsg(m).startsWith("[Resumo") ? i : -1)).filter((i) => i >= 0);
  let corte = 0;
  const resumo: string[] = [];
  const tamDesde = (i: number) => out.slice(i).reduce((s, m) => s + JSON.stringify(m).length, 0);
  // um resumo anterior (do corte passado) entra no resumo novo
  if (textOfMsg(out[0] ?? ({ content: "" } as Message)).startsWith("[Resumo")) resumo.push(textOfMsg(out[0]).replace(/^\[Resumo[^\n]*\n/, ""));
  for (let k = 0; k < inicios.length - 1; k++) {
    const ini = inicios[k];
    const fim = inicios[k + 1];
    const pedido = textOfMsg(out[ini]);
    const ultimaResposta = [...out.slice(ini, fim)].reverse().find((m) => m.role === "assistant" && textOfMsg(m).trim());
    resumo.push(`- Pedido: ${clip(pedido.replace(/\s+/g, " "), 300)}${ultimaResposta ? `\n  Resposta: ${clip(textOfMsg(ultimaResposta).replace(/\s+/g, " "), 400)}` : ""}`);
    corte = fim;
    if (tamDesde(corte) <= maxChars * 0.8) break;
  }
  if (!corte) return out;
  const nota: Message = { role: "user", content: `[Resumo das mensagens anteriores, feito pelo Armes]\n${resumo.join("\n")}`, timestamp: Date.now() };
  const ok: Message = { role: "assistant", content: [{ type: "text", text: "Certo, sigo a partir daqui." }], api: "faux", provider: "armes", model: "resumo", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, stopReason: "stop", timestamp: Date.now() } as AssistantMessage;
  return [nota, ok, ...out.slice(corte)];
}

/** Falha passageira (rede, tempo esgotado, 429, 5xx): quem repete é o laço, no mesmo modelo. */
const passageira = (erro: string, e?: unknown) =>
  e instanceof ProviderError ? e.retryable || classifyFailure(erro, e.status) === "infra" : classifyFailure(erro) === "infra";

/**
 * Motorista com modelo de reserva. Passa para a reserva (até o fim da execução) quando o principal falha de um jeito
 * que repetir não resolve, ou depois de `repeticoes` falhas passageiras seguidas. `parado` diz se o usuário parou:
 * um turno cancelado sem isso é o laço desistindo de um modelo que não responde, e conta como falha passageira.
 */
export function driverComReserva(principal: TurnDriver, reserva: TurnDriver | undefined, aoTrocar: (erro: string) => void, o: { repeticoes?: number; parado?: () => boolean } = {}): TurnDriver & { usouReserva(): boolean } {
  const repeticoes = o.repeticoes ?? 2;
  let trocou = false;
  let seguidas = 0;
  const usar = () => (trocou && reserva ? reserva : principal);
  return {
    get model() {
      return usar().model;
    },
    usouReserva: () => trocou,
    async turn(ctx, t): Promise<TurnResult> {
      if (trocou || !reserva) return usar().turn(ctx, t);
      const parado = o.parado ?? (() => !!t.signal?.aborted);
      const trocar = (erro: string) => {
        trocou = true;
        aoTrocar(erro);
      };
      try {
        const r = await principal.turn(ctx, t);
        if (parado()) return r;
        const mudo = !!t.signal?.aborted;
        if (!mudo && r.message.stopReason !== "error") {
          seguidas = 0;
          return r;
        }
        const erro = mudo ? "sem resposta do modelo" : (r.message.errorMessage ?? "erro do provedor");
        if ((mudo || passageira(erro)) && ++seguidas <= repeticoes) return r;
        trocar(erro);
        // o pedido deste turno já foi cancelado: o laço repete, agora na reserva
        if (mudo) return r;
      } catch (e) {
        if (parado()) throw e;
        const mudo = !!t.signal?.aborted;
        const erro = mudo ? "sem resposta do modelo" : e instanceof Error ? e.message : String(e);
        if ((mudo || passageira(erro, e)) && ++seguidas <= repeticoes) throw e;
        trocar(erro);
        if (mudo) throw e;
      }
      return reserva.turn(ctx, t);
    },
  };
}

const TOOL_PERGUNTAR: Tool = {
  name: "perguntar",
  description:
    "Faz UMA pergunta ao usuário, com 2 a 4 opções curtas e a que você recomenda. Use só para o que só o usuário decide e que muda o resultado. O usuário também pode responder com texto livre.",
  parameters: {
    type: "object",
    properties: {
      pergunta: { type: "string" },
      opcoes: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 4 },
      recomendada: { type: "string", description: "uma das opções" },
      porque: { type: "string", description: "por que você recomenda essa (uma frase)" },
    },
    required: ["pergunta", "opcoes", "recomendada"],
  } as never,
};

const TOOL_TAREFAS: Tool = {
  name: "tarefas",
  description:
    "Mostra ao usuário a sua lista de tarefas deste pedido (substitui a lista inteira). Use quando o pedido tiver 3 passos ou mais; atualize ao começar e ao terminar cada passo. Estados: falta, andamento, feito.",
  parameters: {
    type: "object",
    properties: { itens: { type: "array", items: { type: "object", properties: { texto: { type: "string" }, estado: { type: "string", enum: ["falta", "andamento", "feito"] } }, required: ["texto", "estado"] } } },
    required: ["itens"],
  } as never,
};

const TOOL_SKILL = (indice: { name: string; description: string }[]): Tool => ({
  name: "usar_skill",
  description: `Carrega o texto completo de uma skill (guia de como fazer algo bem). Carregue só a que serve para o passo atual.\nSkills:\n${indice.map((s) => `- ${s.name}: ${s.description}`).join("\n")}`,
  parameters: { type: "object", properties: { nome: { type: "string", enum: indice.map((s) => s.name) } }, required: ["nome"] } as never,
});

const METODO_DELEGAR = `Como trabalhar:
- Faça você mesmo quando a tarefa cabe em poucos arquivos que você já conhece, ou quando explicar a outro agente daria mais trabalho que fazer.
- Delegue (ferramenta delegar) quando: precisa ler muito para chegar a uma conclusão curta; a tarefa tem partes que não dependem uma da outra (um especialista por parte, no mesmo turno, em paralelo); o trabalho pede um especialista com guias próprios; ou você quer olhos novos sobre o que fez.
- Ao delegar, escreva um pedido que se sustente sozinho: objetivo, o que já foi decidido, arquivos e o que conta como pronto. O especialista não vê esta conversa.
- Depois, leia o que voltou (estado, evidências, pendências, perguntas). Confira o resultado (rode os testes, abra os arquivos) e só então diga ao usuário que terminou. Um especialista que diz "feito" não é prova.
- Se voltou "falhou" ou "parcial", não mande o mesmo pedido de novo: mude o pedido, faça você mesmo ou explique ao usuário o que travou.
- Nunca delegue uma pergunta que só o usuário responde, nem uma mudança de uma linha.`;

export class Conversa {
  private ocupado = false;
  private fila: Mensagem[] = [];
  private pendentes = new Map<string, Trabalho>();
  /** modelo e esforço escolhidos no chat para o principal (padrão: o nível médio do projeto) */
  private escolha: EscolhaModelo = {};
  private ctrl?: AbortController;
  private ativos = new Map<string, AgenteAtivo>();
  private tarefas: Tarefa[] = [];
  private cartoes = new Map<string, { resolver: (r: { escolha: string; texto: string }) => void; tipo: "permissao" | "especialista" | "principal"; q: string }>();
  private falhas = new Map<string, number>();
  private desligados = new Set<string>();
  /** escritores ativos (áreas), para não rodar dois especialistas que gravam no mesmo lugar ao mesmo tempo */
  private escritores = new Map<string, string[]>();
  private esperaEscrita: (() => void)[] = [];
  private filaSnapshot: Promise<unknown> = Promise.resolve();

  constructor(private h: HostConversa) {
    h.registro.fecharAbertos(h.projeto);
  }

  get estaOcupada() {
    return this.ocupado;
  }

  /** Estado para a tela: tarefas e especialistas ativos. */
  estado() {
    return {
      ocupada: this.ocupado,
      tarefas: this.tarefas,
      agentes: [...this.ativos.values()].map((a) => ({ id: a.id, agente: a.agente, nome: a.nome, papel: a.papel, estado: a.estado, tarefa: a.tarefa, custoUsd: a.custoUsd })),
      desligados: [...this.desligados],
    };
  }

  /** Nome e papel dos especialistas, inclusive os desligados (a árvore das delegações mostra os nomes). */
  nomesDosEspecialistas(): Record<string, AutorConversa> {
    return Object.fromEntries(this.h.especialistas().map((e) => [e.id, { nome: e.nome, papel: e.papel }]));
  }

  private emitirEquipe() {
    const agentes = [...this.ativos.values()].map((a) => ({ id: a.id, role: a.papel, state: a.estado, task: `${a.nome}: ${clip(a.tarefa, 80)}`, nome: a.nome }));
    this.h.evento({ type: "equipe", ocupada: this.ocupado, tarefas: this.tarefas.map((t) => ({ t: t.texto, done: t.estado === "feito", now: t.estado === "andamento" })), agentes });
  }

  // ---------------------------------------------------------------- entrada

  /** Mensagem do usuário. Ocupada: entra na fila; um especialista em conversa direta esperando recebe como resposta. */
  enviar(texto: string, extra: { imagens?: ImageContent[]; anexos?: string[]; escolha?: EscolhaModelo; continua?: string } = {}): { ok: true; queued?: boolean; position?: number; resposta?: boolean } {
    if (extra.escolha) this.escolha = { ...extra.escolha };
    const direta = [...this.cartoes.entries()].find(([, c]) => c.tipo === "especialista");
    if (direta) {
      const [id, c] = direta;
      const mid = randomUUID();
      this.h.mensagem({ id: mid, from: "me", t: texto, ...(extra.anexos?.length ? { anexos: extra.anexos } : {}) });
      this.cartoes.delete(id);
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
  responder(id: string, escolhas: string[], texto: string): boolean {
    const c = this.cartoes.get(id);
    if (!c) return false;
    this.cartoes.delete(id);
    const escolha = escolhas[0] ?? "";
    // só texto escrito: fecha como "Outra resposta" e guarda o que a pessoa escreveu (a tela mostra entre aspas)
    this.h.fecharCartao(id, escolha || (texto ? "Outra resposta" : "—"), undefined, texto || undefined);
    c.resolver({ escolha, texto });
    return true;
  }

  /** Responder este cartão começa uma execução nova, paga? (pergunta do chefe, ou cartão de uma execução que já acabou) */
  abreExecucao(id: string, tipo: string | undefined): boolean {
    const c = this.cartoes.get(id);
    return c ? c.tipo === "principal" : tipo === "question";
  }

  /** Cartão de pergunta do principal: a resposta vira a próxima mensagem. */
  private abrirPerguntaDoPrincipal(q: string, opts: string[], recomendada: string, porque: string): string {
    const id = `cq-${randomUUID()}`;
    this.cartoes.set(id, {
      tipo: "principal",
      q,
      resolver: ({ escolha, texto }) => {
        const resp = [escolha, texto].filter(Boolean).join(". ");
        this.enviar(`Resposta à pergunta “${q}”: ${resp || "(sem resposta)"}`, { continua: id });
      },
    });
    this.h.mensagem({ id, from: "ai", t: porque ? `${q}\n\n_Recomendo “${recomendada}”: ${porque}_` : q, ask: { id, q, opts, recomendada, kind: "question", livre: true, texto: q } });
    return id;
  }

  /** Para tudo: o principal, os especialistas e a fila. */
  parar(): { discarded: number } {
    this.ctrl?.abort();
    for (const a of this.ativos.values()) a.ctrl.abort();
    for (const [id, c] of this.cartoes) {
      this.h.fecharCartao(id, "parado");
      // a pergunta do principal só fecha (a execução dela já acabou); as outras destravam quem espera
      if (c.tipo !== "principal") c.resolver({ escolha: c.tipo === "permissao" ? "Negar" : DEVOLVER, texto: "" });
    }
    this.cartoes.clear();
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
      const texto = await this.delegar(args, ctx, ctrl.signal, { automatico: true });
      this.h.registro.fechar(raiz, { estado: /^erro/.test(texto) ? "falhou" : "ok", entrega: { texto } });
      return { texto, raiz };
    } catch (e) {
      this.h.registro.fechar(raiz, { estado: "falhou", entrega: { erro: (e as Error).message } });
      throw e;
    }
  }

  /** Para um especialista só (o resto segue). */
  pararAgente(id: string): boolean {
    const a = this.ativos.get(id);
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
    this.tarefas = [];
    for (const [id, a] of this.ativos) if (a.estado !== "working" && a.estado !== "waiting") this.ativos.delete(id);
    this.ctrl = new AbortController();
    const signal = this.ctrl.signal;
    const raiz = `p-${m.id}`;
    const especialistas = this.h.especialistas().filter((e) => !this.desligados.has(e.id));
    const skills = this.h.skills().indice();
    const mcp = this.h.mcp();
    const nomes: ToolName[] = ["read_file", "write_file", "edit_file", "list_dir", "bash"];
    const tools: Tool[] = [...profileTools(nomes, { richTools: true, parity: true }), TOOL_PERGUNTAR, TOOL_TAREFAS, ...(skills.length ? [TOOL_SKILL(skills)] : []), ...(especialistas.length ? [TOOL_DELEGAR(especialistas)] : []), ...mcp.map((x) => x.tool)];
    const driver = this.h.driver({ agente: "principal", papel: "chefe", tier: "medium", ...(this.escolha.modelo ? { modelo: this.escolha.modelo } : {}), ...(this.escolha.esforco ? { esforco: this.escolha.esforco } : {}), ferramentas: tools.map((t) => t.name), roteiro: roteiroPrincipal, afinidade: `conversa:${this.h.projeto}` });
    this.h.registro.abrir({ id: raiz, projeto: this.h.projeto, mensagem: m.id, pai: "", agente: "principal", pedido: { texto: m.texto }, modelo: driver.model, inicio: Date.now() });
    this.emitirEquipe();
    // a foto de antes da pergunta só vale se ninguém mexeu na pasta: senão o que o usuário fez seria cobrado do agente
    const intacta = !!anterior?.snapshot && anterior.patch !== undefined && (await this.h.diff(anterior.snapshot)) === anterior.patch;
    const snapshot = intacta ? anterior!.snapshot : await this.serializarSnapshot(() => this.h.snapshot(`antes: ${clip(m.texto.replace(/\s+/g, " "), 60)}`));
    const msgCtx: MsgCtx = anterior ? { ...anterior.ctx, id: m.id, raiz, pedido: `${anterior.ctx.pedido}\n${m.texto}`, conferido: undefined, pendencias: [] } : novoCtx(m.id, raiz, m.texto);
    if (anterior && !intacta && anterior.patch?.trim() && !anterior.ctx.revisado) msgCtx.ficouSemRevisao = true;
    const ws = this.workspace(signal, { nome: "Chefe" });
    const vivo = this.textoAoVivo();
    const historico = this.h.registro.historico(this.h.projeto);
    const conteudo: Message = m.imagens?.length
      ? { role: "user", content: [{ type: "text", text: m.texto }, ...m.imagens], timestamp: Date.now() }
      : { role: "user", content: m.texto, timestamp: Date.now() };
    const system = this.systemPrincipal(especialistas, skills.length > 0);
    let custo = 0;
    let turnos = 0;
    let respostaFinal = "";
    let encerrouPerguntando = false;
    let cartaoDaPergunta = "";
    let emendando = false;
    try {
      const r = await runAgentLoop(
        driver,
        {
          system,
          prompt: m.texto,
          resume: { messages: [...historico, conteudo], turn: anterior?.turnos ?? 0 },
          tools,
          maxTurns: TETOS.turnosPrincipal,
          maxUsd: Math.max(0, this.h.limiteUsd() - (anterior?.custo ?? 0)),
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
          exec: async (c, sig) => {
            if (c.name === "perguntar") {
              const a = (c.arguments ?? {}) as Record<string, unknown>;
              const opts = Array.isArray(a.opcoes) ? a.opcoes.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 4) : [];
              if (typeof a.pergunta !== "string" || !a.pergunta.trim() || opts.length < 2) return "erro: perguntar precisa de pergunta e de 2 a 4 opções";
              if (cartaoDaPergunta) return "erro: já há uma pergunta esperando resposta; faça uma por vez";
              const rec = typeof a.recomendada === "string" && opts.includes(a.recomendada) ? a.recomendada : opts[0];
              cartaoDaPergunta = this.abrirPerguntaDoPrincipal(a.pergunta.trim(), opts, rec, typeof a.porque === "string" ? a.porque.trim() : "");
              encerrouPerguntando = true;
              return { text: "ok: pergunta enviada. Encerre agora; a resposta chega como a próxima mensagem do usuário.", encerrar: true } satisfies ToolOutput;
            }
            if (c.name === "tarefas") return this.atualizarTarefas(c.arguments as Record<string, unknown>);
            if (c.name === "usar_skill") {
              try {
                return this.h.skills().carregar(String((c.arguments as { nome?: unknown }).nome ?? ""));
              } catch (e) {
                return `erro: ${(e as Error).message}`;
              }
            }
            if (c.name === "delegar") return this.delegar(c.arguments as Record<string, unknown>, msgCtx, sig);
            const x = mcp.find((e) => e.tool.name === c.name);
            if (x) return this.rodarExtra(x, c, ws, "Chefe", sig);
            if (!nomes.includes(c.name as ToolName)) return `erro: ferramenta ${c.name} não existe`;
            const out = await ws.execAsync(c.name, (c.arguments ?? {}) as Record<string, unknown>, { signal: sig });
            if ((c.name === "write_file" || c.name === "edit_file" || c.name === "bash") && !/^erro/.test(out)) {
              if (c.name !== "bash" || !bashSoLe(String((c.arguments as { command?: unknown }).command ?? ""))) msgCtx.escreveu = true;
              msgCtx.revisado = false;
            }
            return out;
          },
          onToolStart: (c) => this.eventoFerramenta(c, "running", undefined, undefined),
          onToolEnd: (c, out, ms) => {
            this.eventoFerramenta(c, undefined, out, ms);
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
      const notas = await this.fecharConferencias(snapshot, msgCtx, signal, { parado: r.status === "aborted", perguntou: encerrouPerguntando, antesDoFim: r.status !== "done" });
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
      const notas = await this.fecharConferencias(snapshot, msgCtx, signal, { parado: signal.aborted }).catch(() => ["Não conferido: a conferência também falhou."]);
      this.h.registro.fechar(raiz, { estado: signal.aborted ? "parado" : "falhou", entrega: { erro: msg, ...(notas.length ? { emAberto: notas } : {}) } });
      this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: [signal.aborted ? "Parado." : `Não consegui terminar: ${clip(msg, 300)}`, emAberto(notas)].filter(Boolean).join("\n\n") });
    } finally {
      vivo.descartar();
      for (const [id, c] of this.cartoes) if (c.tipo === "permissao") { this.cartoes.delete(id); this.h.fecharCartao(id, "Negar", "a execução terminou"); }
      this.ocupado = false;
      this.ctrl = undefined;
      if (this.tarefas.length && this.tarefas.every((t) => t.estado === "feito")) this.tarefas = [];
      this.emitirEquipe();
      this.h.terminou?.();
      const prox = this.fila.shift();
      if (prox) {
        this.h.mensagem({ id: prox.id, from: "me", t: prox.texto, ...(prox.anexos ? { anexos: prox.anexos } : {}) });
        void this.rodar(prox);
      }
    }
  }

  /**
   * Texto do principal enquanto o modelo escreve: uma bolha na tela (`delta` com `target: "message"`). Só no fim do turno
   * se sabe o que ele era: resposta (a mensagem gravada usa o mesmo id e toma o lugar da bolha) ou narração (a bolha sai).
   */
  private textoAoVivo() {
    let id = "";
    let texto = "";
    const limpar = () => {
      const era = id;
      id = "";
      texto = "";
      return era || undefined;
    };
    return {
      escrever: (t: string) => {
        texto += t;
        if (id) this.h.evento({ type: "delta", target: "message", id, text: t });
        else if (texto.trim()) {
          id = randomUUID();
          this.h.evento({ type: "delta", target: "message", id, text: texto.trimStart(), start: true });
        }
      },
      /** a resposta vai ser gravada: devolve o id da bolha */
      fechar: limpar,
      descartar: () => {
        const era = limpar();
        if (era) this.h.evento({ type: "delta", target: "message", id: era, text: "", cancel: true });
      },
      /** parado no meio: o que a pessoa já leu fica na conversa */
      guardar: () => {
        const t = texto.trim();
        const era = limpar();
        if (era && t) this.h.mensagem({ id: era, from: "ai", t: `${t}\n\n_(interrompido)_` });
      },
    };
  }

  private systemPrincipal(esp: Especialista[], temSkills: boolean): string {
    const memoria = this.h.memoria()?.trim();
    return [
      `Você é ${this.h.nomeChefe()}, o agente principal deste projeto no Armes. Você conversa com o usuário e faz o trabalho: lê, edita, roda comandos e responde. Responda em português, em frases curtas e diretas.`,
      "Regras de trabalho:\n- Leia um arquivo antes de editá-lo.\n- Antes de dizer que terminou, verifique (rode os testes ou o comando que confere).\n- Use `perguntar` só para o que só o usuário decide; nunca pergunte o que você pode descobrir lendo a pasta.\n- Use `tarefas` em pedidos com 3 passos ou mais.\n- Antes de cada grupo de ferramentas, escreva uma frase curta dizendo o que vai fazer.\n- Quando terminar, responda só com texto: o que mudou, como conferiu e o que ficou pendente.",
      esp.length ? `${METODO_DELEGAR}\n\nEspecialistas disponíveis:\n${esp.map((e) => `- ${e.id} (${e.nome}): ${e.quandoUsar}`).join("\n")}` : "",
      temSkills ? "Skills: use `usar_skill` para carregar um guia quando ele servir ao passo atual." : "",
      buildAmbienteBlock(this.h.dir()).trim(),
      memoria ?? "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  private atualizarTarefas(a: Record<string, unknown>): string {
    const itens = Array.isArray(a.itens) ? a.itens : [];
    const lista: Tarefa[] = [];
    for (const it of itens.slice(0, 20)) {
      if (!it || typeof it !== "object") continue;
      const t = String((it as Record<string, unknown>).texto ?? "").trim();
      const e = String((it as Record<string, unknown>).estado ?? "falta");
      if (t) lista.push({ texto: clip(t, 120), estado: e === "feito" || e === "andamento" ? e : "falta" });
    }
    if (!lista.length) return "erro: mande ao menos um item com texto e estado";
    this.tarefas = lista;
    this.emitirEquipe();
    return `ok: lista com ${lista.length} item(ns) na tela.`;
  }

  /**
   * Conferências sobre o que mudou desde a foto: portões do diff e testes do projeto. Não chama modelo. O que ficou em
   * aberto fica em `ctx.pendencias`, para o usuário saber mesmo quando nada volta ao agente.
   */
  private async conferir(snapshot: string | undefined, ctx: MsgCtx, signal: AbortSignal, o: { semComandos?: boolean } = {}): Promise<{ patch?: string; portao?: string; testes?: string }> {
    ctx.pendencias = [];
    ctx.conferido = undefined;
    const patch = snapshot ? await this.h.diff(snapshot) : undefined;
    if (patch === undefined ? !ctx.escreveu : !patch.trim()) {
      ctx.conferido = patch ?? SEM_FOTO;
      return { patch };
    }
    if (patch === undefined) ctx.pendencias.push("Não conferido: sem a foto de antes, não deu para olhar o que mudou (segredo no código e testes adulterados).");
    const portao = patch ? portoesDoDiff(patch) : null;
    if (portao) ctx.pendencias.push(`Não concluído. ${portao}`);
    let testes: string | undefined;
    const querTestes = this.h.nivel() !== "economica" && this.h.comandosDeTeste().length > 0;
    if (querTestes && !o.semComandos && !signal.aborted) {
      const t = await this.rodarTestes(ctx, signal);
      if (t.falha) {
        testes = `Os testes do projeto falharam (\`${t.falha.comando}\`). Corrija a causa e confira de novo.\n\n${t.falha.saida.slice(-3000)}`;
        ctx.pendencias.push(`Testes falhando: \`${t.falha.comando}\`.`);
      }
      for (const c of t.naoRodaram) ctx.pendencias.push(`Testes não conferidos: \`${c}\` não rodou (sem aprovação, ou bloqueado pelo modo de permissão).`);
    }
    if (querTestes && (o.semComandos || signal.aborted)) ctx.pendencias.push("Testes não conferidos: você parou antes de terminarem.");
    // os testes podem gravar arquivos: o que vale como conferido é o estado depois deles
    if (!o.semComandos && !signal.aborted) ctx.conferido = (snapshot ? await this.h.diff(snapshot) : undefined) ?? patch ?? SEM_FOTO;
    return { patch, ...(portao ? { portao } : {}), ...(testes ? { testes } : {}) };
  }

  /** Conferências do fim de cada mensagem (seção 3.6): portões do diff, testes (Equilibrada) e Revisor (Forte). */
  private async revisarFim(snapshot: string | undefined, ctx: MsgCtx, signal: AbortSignal): Promise<string | null> {
    if (signal.aborted) return null;
    const c = await this.conferir(snapshot, ctx, signal);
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
    // sem a foto não há diff para listar os arquivos, mas a revisão obrigatória continua valendo se algo foi gravado
    const mudou = c.patch === undefined ? ctx.escreveu : !!c.patch.trim();
    if (this.h.nivel() !== "forte" || !mudou || ctx.revisado || ctx.devolucoes.get("revisor")) return null;
    const revisores = this.h.especialistas().filter((e) => e.id === "revisor-codigo" && !this.desligados.has(e.id));
    if (!revisores.length) {
      ctx.semRevisao = this.desligados.has("revisor-codigo") ? "o Revisor está desligado nesta conversa porque falhou" : "não há Revisor instalado";
      return null;
    }
    ctx.devolucoes.set("revisor", 1);
    const arquivos = [...new Set([...(c.patch ?? "").matchAll(/^diff --git a\/.+? b\/(.+)$/gm)].map((x) => x[1]))].slice(0, 30);
    const pedido = { agente: "revisor-codigo", tarefa: "Revise as mudanças feitas para este pedido do usuário e aponte só defeitos reais.", contexto: `Pedido do usuário: ${clip(ctx.pedido, 1500)}`, arquivos, pronto_quando: "lista de defeitos com arquivo e linha, ou 'nenhum defeito'" };
    const r1 = this.executarDelegacao(pedido, ctx, signal, { automatico: true });
    const r2 = this.h.conselho() ? this.executarDelegacao(pedido, ctx, signal, { automatico: true, reserva: true }) : undefined;
    const [a, b] = await Promise.all([r1, r2]);
    if (signal.aborted) return null;
    if (![a, b].some((x) => x && x.estado !== "falhou")) {
      ctx.semRevisao = "o Revisor não conseguiu terminar";
      return null;
    }
    const texto = b ? `Revisão em conselho (nível Forte): dois revisores de modelos diferentes olharam a mesma mudança, sem ver um ao outro.\n\nRevisor 1:\n${a.texto}\n\nRevisor 2:\n${b.texto}\n\nJunte o que os dois acharam e marque o que só um viu.` : `Revisão do nível Forte:\n${a.texto}`;
    return `[Armes] ${texto}\n\nCorrija o que for defeito real, ou explique ao usuário por que não é. Depois responda ao usuário.`;
  }

  /**
   * O laço pode sair sem passar pelas conferências (teto, pergunta, erro, Parar): confere o que faltou e devolve o que
   * ficou em aberto. Parado pelo usuário, não roda comandos nem chama modelo.
   */
  private async fecharConferencias(snapshot: string | undefined, ctx: MsgCtx, signal: AbortSignal, o: { parado?: boolean; perguntou?: boolean; antesDoFim?: boolean }): Promise<string[]> {
    const atual = snapshot ? await this.h.diff(snapshot) : undefined;
    if (ctx.conferido !== (atual ?? SEM_FOTO)) await this.conferir(snapshot, ctx, signal, { semComandos: !!o.parado });
    const notas = [...ctx.pendencias];
    const mudou = atual === undefined ? ctx.escreveu : !!atual.trim();
    if (this.h.nivel() !== "forte") return notas;
    if (ctx.ficouSemRevisao) notas.push("Não revisado: o que foi feito antes da pergunta ficou fora, porque a pasta mudou enquanto ela esperava.");
    if (!mudou) return notas;
    if (ctx.semRevisao) notas.push(`Não revisado: ${ctx.semRevisao}.`);
    else if (!ctx.houveRevisao)
      notas.push(o.perguntou ? "Ainda não revisado: a revisão vem quando o trabalho terminar, depois da sua resposta." : `Não revisado: ${signal.aborted ? "você parou antes" : "parei antes de chamar o Revisor"}.`);
    else if ((o.antesDoFim || signal.aborted) && !o.perguntou && !ctx.revisado) notas.push("O que mudou depois da revisão não foi revisado.");
    else if (ctx.revisaoParcial) notas.push("Revisão incompleta: o Revisor parou antes de terminar.");
    return notas;
  }

  private async rodarTestes(ctx: MsgCtx, signal: AbortSignal): Promise<{ falha?: { comando: string; saida: string }; naoRodaram: string[] }> {
    // quem chama vê `signal.aborted` e diz que os testes não foram conferidos
    const ws = this.workspace(signal, { nome: "Armes (conferência)" });
    const naoRodaram: string[] = [];
    for (const comando of this.h.comandosDeTeste()) {
      if (!ctx.recusados.has(comando)) {
        const saida = await ws.execAsync("bash", { command: comando, timeout_ms: 300_000 }, { signal });
        if (signal.aborted) break;
        const cls = classificarComando("bash", { command: comando }, saida, { forcarVerificacao: true });
        if (cls.resultado === "falhou" || cls.resultado === "tempo") return { falha: { comando, saida }, naoRodaram };
        if (cls.resultado !== "recusado") continue;
        ctx.recusados.add(comando);
      }
      naoRodaram.push(comando);
    }
    return { naoRodaram };
  }

  // ---------------------------------------------------------------- ferramentas e tela

  private workspace(signal: AbortSignal, quem: { nome: string; papel?: PapelBancada }, writePaths?: string[]) {
    return new Workspace(this.h.dir(), {
      policy: { ...policyForMode(this.h.modoPermissao()), ...(writePaths ? { writePaths } : {}) },
      ...(this.h.audit ? { audit: this.h.audit } : {}),
      ...(this.h.askTimeoutMs !== undefined ? { askTimeoutMs: this.h.askTimeoutMs } : {}),
      onAsk: (r, sig) => this.pedirPermissao(r, sig, quem, signal),
    });
  }

  private pedirPermissao(r: AskRequest, sig: AbortSignal, quem: { nome: string; papel?: PapelBancada }, execSignal: AbortSignal): Promise<"allow" | "deny"> {
    const id = `perm-${r.id}`;
    const a = r.args as { path?: unknown; command?: unknown };
    const what = a.path ? `${r.tool} em ${String(a.path)}` : a.command ? `${r.tool}: ${clip(String(a.command), 120)}` : r.tool;
    return new Promise((ok) => {
      const fim = (v: "allow" | "deny", nota?: string) => {
        if (!this.cartoes.delete(id)) return;
        this.h.fecharCartao(id, v === "allow" ? "Permitir" : "Negar", nota);
        ok(v);
      };
      this.cartoes.set(id, { tipo: "permissao", q: what, resolver: ({ escolha }) => ok(escolha === "Permitir" ? "allow" : "deny") });
      this.h.mensagem({ id, from: "ai", t: `${quem.nome} pede permissão (${r.reason}).`, ...(quem.papel ? { quem: { nome: quem.nome, papel: quem.papel } } : {}), ask: { id, q: `Permitir ${what}?`, opts: ["Permitir", "Negar"], kind: "permission", texto: what } });
      sig.addEventListener("abort", () => fim("deny", "sem resposta a tempo: negado"), { once: true });
      execSignal.addEventListener("abort", () => fim("deny", "parado"), { once: true });
    });
  }

  private async rodarExtra(x: ExtraTool, c: ToolCall, ws: Workspace, quem: string, sig?: AbortSignal): Promise<string | ToolOutput> {
    try {
      return await x.run((c.arguments ?? {}) as Record<string, unknown>, {
        ...(sig ? { signal: sig } : {}),
        agent: quem,
        permissionMode: this.h.modoPermissao(),
        autorizar: async (a, d) => {
          const r = await ws.autorizar(c.name, a, d, sig);
          return { ok: r.ok, humano: r.by === "human", ...(r.erro ? { erro: r.erro } : {}) };
        },
      });
    } catch (e) {
      return `erro: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  private eventoFerramenta(c: ToolCall, status: "running" | undefined, out: string | undefined, ms: number | undefined, quem?: AgenteAtivo) {
    if (status === "running") return;
    const o = toolOutcome(c.name, out ?? "");
    const args = (c.arguments ?? {}) as Record<string, unknown>;
    const path = toolPath(c.name, args);
    const cmd = c.name === "bash" && typeof args.command === "string" ? clip(String(args.command).replace(/\s+/g, " ").trim(), 160) : undefined;
    const falha = o.status === "error" && out ? clip(out.trim().split(/\r?\n/).filter((l) => l.trim()).pop() ?? "", 200) : undefined;
    this.h.evento({
      type: "tool",
      ...(quem ? { bench: "conversa", agent: quem.id } : {}),
      name: c.name,
      status: o.status,
      ...(path ? { path } : {}),
      ...(cmd ? { cmd } : {}),
      ...(falha ? { out: falha } : {}),
      ...(ms !== undefined ? { ms } : {}),
      ...(out !== undefined ? { outputChars: out.length } : {}),
    });
  }

  private serializarSnapshot<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.filaSnapshot.then(fn, fn);
    this.filaSnapshot = p.catch(() => undefined);
    return p;
  }

  // ---------------------------------------------------------------- delegação

  /** Executa `delegar`: confere o pedido e os tetos, roda o especialista e devolve a entrega em texto. */
  private async delegar(args: Record<string, unknown>, ctx: MsgCtx, sig?: AbortSignal, o: { automatico?: boolean; reserva?: boolean } = {}): Promise<string> {
    return (await this.executarDelegacao(args, ctx, sig, o)).texto;
  }

  private async executarDelegacao(args: Record<string, unknown>, ctx: MsgCtx, sig?: AbortSignal, o: { automatico?: boolean; reserva?: boolean } = {}): Promise<{ texto: string; estado: Entrega["estado"] }> {
    const recusa = (texto: string) => ({ texto, estado: "falhou" as const });
    const todos = this.h.especialistas();
    const disponiveis = todos.filter((e) => !this.desligados.has(e.id));
    const pedido = lerPedido(args, todos.map((e) => e.id));
    if ("faltou" in pedido) {
      this.h.registro.disparo(ctx.raiz, `pedido recusado: falta ${pedido.faltou.join(", ")}`);
      return recusa(`erro: pedido recusado. Falta: ${pedido.faltou.join("; ")}. Mande de novo com tarefa e pronto_quando preenchidos.`);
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
      ctx.custoEspecialistas += r.custo;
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
      return { texto: r.texto, estado: r.estado };
    } finally {
      if (grava) this.liberarEscrita(id);
    }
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

  private systemEspecialista(esp: Especialista, conversaDireta: boolean): string {
    const skills = esp.skills
      .map((s) => {
        try {
          return `<skill nome="${s}">\n${this.h.skills().carregar(s)}\n</skill>`;
        } catch {
          return "";
        }
      })
      .filter(Boolean);
    const memoria = this.h.memoria()?.trim();
    return [
      esp.instrucao,
      `Você é ${esp.nome}, um especialista chamado pelo agente principal do projeto. Você não vê a conversa com o usuário: tudo o que sabe está no pedido abaixo e na pasta do projeto. Responda em português.`,
      `Áreas de gravação: ${esp.escrita.length ? esp.escrita.map((a) => `\`${a}\``).join(", ") : "nenhuma (você só lê)"}. Gravar fora delas é recusado.`,
      "Como terminar: chame `entregar` uma vez, no fim, com estado, resumo, as evidências (os comandos que você rodou para conferir e o que viu), o que ficou pendente e as perguntas que só o usuário responde. Uma evidência que não bate com um comando que você rodou é descartada.",
      conversaDireta ? `Você conversa direto com o usuário pela ferramenta \`perguntar\`: uma pergunta por vez, com 2 a 4 opções e a que você recomenda. Se o usuário devolver a conversa ao chefe, entregue na hora com estado "parcial".` : "Você não fala com o usuário: devolva as dúvidas no campo `perguntas` de `entregar`.",
      "Antes de cada grupo de ferramentas, escreva uma frase curta dizendo o que vai fazer.",
      skills.length ? `Guias que você deve seguir:\n${skills.join("\n\n")}` : "",
      buildAmbienteBlock(this.h.dir()).trim(),
      memoria ?? "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  private async rodarEspecialista(
    id: string,
    esp: Especialista,
    pedido: PedidoDelegacao,
    ctx: MsgCtx,
    sigPai: AbortSignal | undefined,
    forcarReserva: boolean,
  ): Promise<{ texto: string; custo: number; arquivos: string[]; estado: Entrega["estado"] }> {
    const ctrl = new AbortController();
    const onPai = () => ctrl.abort();
    sigPai?.addEventListener("abort", onPai, { once: true });
    const signal = ctrl.signal;
    const grava = esp.escrita.length > 0;
    const direta = esp.conversaDireta;
    const nomes = esp.ferramentas as ToolName[];
    const mcp = esp.mcp.length ? this.h.mcp(esp.mcp) : [];
    const tools: Tool[] = [...profileTools(nomes, { richTools: true, parity: true }), TOOL_ENTREGAR, ...(direta ? [TOOL_PERGUNTAR] : []), ...mcp.map((x) => x.tool)];
    const tier = nivelDoModelo(esp.modelo);
    const explicito = modeloExplicito(esp.modelo);
    const demoFalha = /\[demo:falha(-tudo)?\]/.test(pedido.tarefa);
    const demoFalhaTudo = /\[demo:falha-tudo\]/.test(pedido.tarefa);
    const base = { agente: esp.id, papel: esp.papel, ferramentas: tools.map((t) => t.name), roteiro: (c: Context) => roteiroEspecialista(esp.id, c), afinidade: `conversa:${this.h.projeto}:${esp.id}` };
    const reservaSpec = esp.modeloReserva ? { ...base, tier: nivelDoModelo(esp.modeloReserva), ...(modeloExplicito(esp.modeloReserva) ? { modelo: modeloExplicito(esp.modeloReserva)! } : {}), ...(demoFalhaTudo ? { demoFalha: true } : {}) } : undefined;
    let principal: TurnDriver;
    let reserva: TurnDriver | undefined;
    try {
      principal = this.h.driver({ ...base, tier, ...(explicito ? { modelo: explicito } : {}), ...(demoFalha && !forcarReserva ? { demoFalha: true } : {}) });
      reserva = reservaSpec ? this.h.driver(reservaSpec) : undefined;
    } catch (e) {
      return this.falhaDeEspecialista(esp, `não consegui preparar o modelo: ${(e as Error).message}`);
    }
    if (forcarReserva && reserva) [principal, reserva] = [reserva, undefined];
    let trocouPara: string | undefined;
    const driver = driverComReserva(principal, reserva, (erro) => {
      trocouPara = reserva?.model;
      this.h.registro.disparo(id, `modelo de reserva: ${principal.model} falhou (${clip(erro, 160)}); seguiu com ${reserva?.model}`);
    }, { parado: () => signal.aborted });
    const ativo: AgenteAtivo = { id, agente: esp.id, nome: esp.nome, papel: esp.papel, estado: "working", tarefa: pedido.tarefa.replace(/\[[^\]]*\]/g, "").trim(), custoUsd: 0, ctrl };
    this.ativos.set(id, ativo);
    this.emitirEquipe();
    this.h.registro.abrir({ id, projeto: this.h.projeto, mensagem: ctx.id, pai: ctx.raiz, agente: esp.id, pedido, modelo: driver.model, inicio: Date.now() });
    const snapshot = grava ? await this.serializarSnapshot(() => this.h.snapshot(`antes: ${esp.nome}`)) : undefined;
    if (snapshot) this.h.registro.disparo(id, `snapshot antes: ${snapshot}`);
    const ws = this.workspace(signal, { nome: esp.nome, papel: esp.papel }, grava ? esp.escrita : undefined);
    const rodados: ComandoRodado[] = [];
    const arquivos = new Set<string>();
    let entrega: Entrega | undefined;
    let devolvida = false;
    let conf = { validas: [] as Entrega["evidencias"], descartadas: [] as Entrega["evidencias"] };
    let custo = 0;
    let turnos = 0;
    let input = 0;
    let output = 0;
    const prompt = [
      `Pedido do agente principal:\n${pedido.tarefa}`,
      pedido.contexto ? `Contexto:\n${pedido.contexto}` : "",
      pedido.arquivos?.length ? `Arquivos relevantes: ${pedido.arquivos.join(", ")}` : "",
      `Pronto quando: ${pedido.pronto_quando}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    const devolucoes = new Map<string, number>();
    try {
      const r = await runAgentLoop(
        driver,
        {
          system: this.systemEspecialista(esp, direta),
          prompt,
          tools,
          maxTurns: esp.maxTurnos,
          maxUsd: esp.tetoUsd,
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
            const a = (c.arguments ?? {}) as Record<string, unknown>;
            if (c.name === "entregar") {
              const e = lerEntrega(a);
              conf = conferirEvidencias(e, rodados);
              const dev = devolvida ? null : devolucaoDaEntrega(e, conf, arquivos.size > 0);
              if (dev) {
                devolvida = true;
                this.h.registro.disparo(id, `entrega recusada: ok sem evidência (${conf.descartadas.length} descartada(s))`);
                return dev;
              }
              entrega = e;
              return { text: "ok: entrega registrada.", encerrar: true, ...(grava ? { verificarAntesDeEncerrar: true, cutucarUmaVez: true } : {}) } satisfies ToolOutput;
            }
            if (c.name === "perguntar" && direta) return this.perguntaDireta(esp, ativo, a, sig);
            const x = mcp.find((e) => e.tool.name === c.name);
            if (x) return this.rodarExtra(x, c, ws, esp.nome, sig);
            if (!nomes.includes(c.name as ToolName)) return `erro: ferramenta ${c.name} não está disponível para ${esp.nome}`;
            const out = await ws.execAsync(c.name, a, { signal: sig });
            if (c.name === "bash") rodados.push({ comando: String(a.command ?? ""), saida: out, ok: !/^erro: (bloqueado|requer aprovação)/.test(out) && !/\[interrompido\]/.test(out) });
            if ((c.name === "write_file" || c.name === "edit_file") && /^ok/.test(out)) arquivos.add(String(a.path ?? "").replace(/\\/g, "/"));
            if ((c.name === "write_file" || c.name === "edit_file") && /^erro: bloqueado/.test(out)) this.h.registro.disparo(id, `gravação recusada fora da área: ${String(a.path ?? "")}`);
            return out;
          },
          onToolStart: (c) => this.eventoFerramenta(c, "running", undefined, undefined, ativo),
          onToolEnd: (c, out, ms) => {
            this.eventoFerramenta(c, undefined, out, ms, ativo);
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
        entrega ??= { estado: "parcial", resumo: "Parado pelo usuário antes de entregar.", evidencias: [], pendente: [], perguntas: [] };
      } else if (!entrega) {
        entrega = parouNoTeto
          ? { estado: "parcial", resumo: r.text.trim() || "Parou no teto antes de entregar.", evidencias: [], pendente: [`parou no teto: ${parouNoTeto}`], perguntas: [] }
          : { estado: "falhou", resumo: `Encerrou sem chamar entregar. Última resposta: ${clip(r.text.trim() || "(vazia)", 600)}`, evidencias: [], pendente: [], perguntas: [] };
      }
      // portão ainda aberto depois das devoluções (ou de uma parada no teto): a entrega não vale como "ok"
      if (snapshot && r.status !== "aborted") {
        const patch = diffNasAreas((await this.h.diff(snapshot)) ?? "", esp.escrita);
        const portao = patch.trim() ? portoesDoDiff(patch) : null;
        if (portao) entrega = { ...entrega, estado: entrega.estado === "ok" ? "parcial" : entrega.estado, pendente: [...entrega.pendente, portao] };
      }
      if (entrega.estado === "falhou") this.contarFalha(esp);
      this.h.registro.fechar(id, { estado: r.status === "aborted" ? "parado" : entrega.estado, entrega: { ...entrega, arquivos: [...arquivos], evidenciasValidas: conf.validas, evidenciasDescartadas: conf.descartadas } });
      return {
        texto: textoDaEntrega({ agente: esp.nome, entrega, validas: conf.validas, descartadas: conf.descartadas, arquivos: [...arquivos], custoUsd: custo, turnos, ...(parouNoTeto ? { parouNoTeto } : {}), ...(trocouPara ? { reserva: trocouPara } : {}) }),
        custo,
        arquivos: [...arquivos],
        estado: entrega.estado,
      };
    } catch (e) {
      ativo.estado = "error";
      const msg = e instanceof Error ? e.message : String(e);
      this.h.registro.fechar(id, { estado: signal.aborted ? "parado" : "falhou", entrega: { erro: msg } });
      if (signal.aborted) return { texto: `Entrega de ${esp.nome}: parcial (parado pelo usuário).`, custo, arquivos: [...arquivos], estado: "parcial" };
      const f = this.falhaDeEspecialista(esp, msg);
      return { ...f, custo, arquivos: [...arquivos] };
    } finally {
      sigPai?.removeEventListener("abort", onPai);
      // fica na equipe até a próxima mensagem (a tela ainda mostra as linhas dele com o nome certo)
      if (ativo.estado === "working" || ativo.estado === "waiting") ativo.estado = signal.aborted ? "error" : "done";
      this.emitirEquipe();
    }
  }

  private contarFalha(esp: Especialista) {
    const n = (this.falhas.get(esp.id) ?? 0) + 1;
    this.falhas.set(esp.id, n);
    if (n >= TETOS.falhasParaDesligar && !this.desligados.has(esp.id)) {
      this.desligados.add(esp.id);
      this.h.mensagem({ id: randomUUID(), from: "ai", system: true, t: `${esp.nome} falhou ${n} vezes nesta conversa e foi desligado até ela recomeçar. O chefe segue sem ele.` });
    }
  }

  private falhaDeEspecialista(esp: Especialista, erro: string): { texto: string; custo: number; arquivos: string[]; estado: "falhou" } {
    this.contarFalha(esp);
    return { texto: `Entrega de ${esp.nome}: falhou. Motivo: ${clip(erro, 400)}. Não mande o mesmo pedido de novo: faça você mesmo ou explique ao usuário.`, custo: 0, arquivos: [], estado: "falhou" };
  }

  /** Pergunta de um especialista em conversa direta: abre o cartão e espera a resposta (ou o "Devolver ao chefe"). */
  private perguntaDireta(esp: Especialista, ativo: AgenteAtivo, a: Record<string, unknown>, sig?: AbortSignal): Promise<string> {
    const opts = Array.isArray(a.opcoes) ? a.opcoes.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 4) : [];
    if (typeof a.pergunta !== "string" || !a.pergunta.trim() || opts.length < 2) return Promise.resolve("erro: perguntar precisa de pergunta e de 2 a 4 opções");
    const q = a.pergunta.trim();
    const rec = typeof a.recomendada === "string" && opts.includes(a.recomendada) ? a.recomendada : opts[0];
    const id = `ce-${randomUUID()}`;
    ativo.estado = "waiting";
    this.emitirEquipe();
    const porque = typeof a.porque === "string" && a.porque.trim() ? `\n\n_Recomendo “${rec}”: ${a.porque.trim()}_` : "";
    return new Promise<string>((ok) => {
      const fim = (r: { escolha: string; texto: string }) => {
        ativo.estado = "working";
        this.emitirEquipe();
        if (r.escolha === DEVOLVER) ok("O usuário devolveu a conversa ao chefe. Chame entregar agora, com estado \"parcial\" e o que você tem.");
        else ok(`Resposta do usuário: ${[r.escolha, r.texto].filter(Boolean).join(". ") || "(vazia)"}`);
      };
      this.cartoes.set(id, { tipo: "especialista", q, resolver: fim });
      this.h.mensagem({ id, from: "ai", t: `**${esp.nome}** está conversando com você.\n\n${q}${porque}`, quem: { nome: esp.nome, papel: esp.papel }, ask: { id, q, opts: [...opts, DEVOLVER], recomendada: rec, kind: "question", livre: true, texto: q } });
      sig?.addEventListener(
        "abort",
        () => {
          if (!this.cartoes.delete(id)) return;
          this.h.fecharCartao(id, "parado");
          ok("Parado pelo usuário.");
        },
        { once: true },
      );
    });
  }
}

interface MsgCtx {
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
}

/**
 * Comando de bash que reconhecidamente só lê. Só importa sem a foto, quando não há diff para dizer o que mudou:
 * na dúvida, conta como gravação e as conferências rodam.
 */
function bashSoLe(comando: string): boolean {
  const c = comando.replace(/\d?>\s*&\d|\d?>\s*\/dev\/null/g, "");
  if (/[>`]|\$\(|-delete\b|-exec|-fprint/.test(c)) return false;
  return c.split(/&&|\|\||[;|&\n]/).every((p) => !p.trim() || /^\s*(ls|dir|cat|head|tail|grep|rg|find|pwd|cd|wc|which|type|stat|file|du|tree|echo|sort|uniq|cut|true|git\s+(status|log|diff|show|ls-files|rev-parse|blame))(\s|$)/.test(p));
}

function novoCtx(id: string, raiz: string, pedido: string): MsgCtx {
  return { id, raiz, pedido, delegacoes: 0, porTarefa: new Map(), custoEspecialistas: 0, revisado: false, escreveu: false, devolucoes: new Map(), pendencias: [], recusados: new Set(), houveRevisao: false };
}

/** Lista do que não passou ou não foi conferido, para juntar à resposta. */
const emAberto = (notas: string[]) => (notas.length ? `**Ficou em aberto:**\n${notas.map((n) => `- ${n}`).join("\n")}` : "");

/** Portões do diff (seção 3.6): segredo, integridade dos testes e slop duro. Devolve o motivo ou null. */
export function portoesDoDiff(patch: string): string | null {
  const seg = tocouSeguranca(patch);
  if (seg.bloqueia) return `Portão de segurança: segredo no que foi gravado (${seg.segredos.map((x) => x.arquivo).join(", ")}). Tire o segredo do arquivo e use uma variável de ambiente.`;
  const integ = verificarIntegridadeDiff(patch);
  if (integ.bloqueia) return `Portão de integridade dos testes: ${integ.duros.map((x) => x.mensagem).join("; ")}. Desfaça isso.`;
  const slop = detectarSlopNoDiff(patch).filter((a) => a.severidade === "duro");
  if (slop.length) return `Portão de qualidade: ${slop.slice(0, 5).map((a) => `${a.arquivo}:${a.linha} ${a.mensagem}`).join("; ")}. Corrija.`;
  return null;
}

function resumoFerramenta(c: ToolCall): string {
  const { args } = summarizeArgs((c.arguments ?? {}) as Record<string, unknown>);
  const a = args as Record<string, unknown>;
  if (c.name === "bash") return String(a.command ?? "");
  if (typeof a.path === "string") return a.path;
  if (c.name === "delegar") return `${String(a.agente ?? "")}: ${clip(String(a.tarefa ?? ""), 200)}`;
  return clip(JSON.stringify(args), 200);
}

function traduzirParada(motivo: string): string {
  if (motivo === "maxTurns") return "limite de turnos";
  if (motivo === "orçamento") return "limite de gasto";
  return motivo;
}

