import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ExtraTool } from "../core/session.js";
import type { AgenteDef, BancadaDef, FaseDef } from "../workbench/bancada.js";
import { regraPlataformasTexto, PLATAFORMAS_PROJETO, type PlataformaProjeto } from "../workbench/plataformas.js";
import type { ItemEntregue, ItemPendente, TentativaFalha } from "./handoff.js";
import type { CustoSeErrado } from "./decisoes.js";
import {
  formatarParecerEstruturado,
  precisaRodadaCorrecao,
  type ParecerEstruturado,
  type RespostaItemParecer,
} from "./parecer.js";

/**
 * Descoberta em fases (docs/BANCADAS.md, "Descoberta em fases"). Uma bancada com `fases` não roda o agente principal de
 * uma vez: cada fase tem o seu agente e anda em PASSOS, um por execução.
 *
 * - O agente da fase (autor) trabalha e termina perguntando (`perguntar`) ou entregando para aprovação (`concluir_fase`);
 *   as duas ferramentas encerram a execução na hora (ToolOutput.encerrar). A resposta do usuário começa o passo seguinte.
 * - O plano do projeto (arquivo `plano` da definição, no formato de `modeloPlano`) é a memória entre execuções: o pedido
 *   de cada passo manda o agente relê-lo, e leva as decisões, a fase e os guias da fase.
 * - Fases com `verificar` passam a entrega pelo verificador da bancada antes de chegar ao usuário: "corrigir" devolve ao
 *   autor com o parecer (até MAX_RODADAS correções), "aprovado" (ou rodadas esgotadas) mostra o cartão da fase.
 * - Fases de implementação rodam as tarefas registradas com `definir_tarefas`, uma por execução, cada uma com o seu foco.
 *
 * Aqui fica a parte pura (estado, decisões de fluxo, texto dos pedidos, ferramentas); o ProjectManager cola no núcleo.
 */

export const MAX_RODADAS = 2;
export const OPC_APROVAR = "Aprovar e seguir";
export const OPC_AJUSTE = "Pedir ajuste";
export const OPC_ACEITAR_ASSIM = "Aceitar assim";
export const OPC_PULAR = "Pular para a implementação";
export const LIMITES_PERGUNTA = { pergunta: 500, opcao: 120, opcoesMin: 2, opcoes: 4, resumo: 2000, texto: 2000, tarefas: 12, titulo: 120, foco: 600 } as const;

export type EstadoTarefa = "aberta" | "aprovada" | "aceita-com-pendencias" | "reprovada" | "inconclusiva";

export const TIPOS_TAREFA = ["nova", "correcao", "alteracao", "refatoracao", "visual", "documento"] as const;
export type TipoTarefa = (typeof TIPOS_TAREFA)[number];

export const PARADAS_IMPLEMENTACAO = ["destrutiva", "seguranca", "efeito_externo", "plano_impossivel"] as const;
export type ParadaImplementacao = (typeof PARADAS_IMPLEMENTACAO)[number];

export interface VerificacaoTarefa {
  tipo: "comando" | "documento" | "reconciliacao" | "manual";
  valor?: string;
  fonte?: string;
  esperado?: string;
}

export interface TarefaFase {
  id: string;
  fase: string;
  titulo: string;
  foco: string;
  tipo?: TipoTarefa;
  aceite?: string[];
  verificacao?: VerificacaoTarefa;
  arquivos?: string[];
  dependencias?: string[];
  consome?: string[];
  produz?: string[];
  espelhar?: string;
  feita: boolean;
  /** estado estruturado da tarefa (INC-06); projetos antigos derivam de `feita` via `estadoDaTarefa` */
  estado?: EstadoTarefa;
  /** parecer final do verificador (resumo) */
  parecer?: string;
  /** evidência executável registrada em concluir_tarefa (EXEC-07) */
  evidencia?: string;
}

export interface DuvidaConstrutor {
  pergunta: string;
  por_que_muda_o_plano: string;
  importancia: "alta" | "media" | "baixa";
}

const ESTADOS_TAREFA: readonly EstadoTarefa[] = ["aberta", "aprovada", "aceita-com-pendencias", "reprovada", "inconclusiva"];

/** Estado ausente ou desconhecido (ex.: `pendente`, gravado por uma versão anterior) vem de `feita`: tarefa por fazer nunca some. */
export function estadoDaTarefa(t: TarefaFase): EstadoTarefa {
  return t.estado && ESTADOS_TAREFA.includes(t.estado) ? t.estado : t.feita ? "aprovada" : "aberta";
}

/** Um passo = uma execução: o autor da fase (ou da tarefa), a checagem do construtor ou o verificador conferindo a entrega. */
export interface Passo {
  tipo: "autor" | "checar" | "verificar";
  fase: string;
  agente: string;
  tarefa?: string;
  /** 0 = primeira entrega; 1..MAX_RODADAS = correções pedidas pelo verificador */
  rodada: number;
  /** parecer do verificador que o autor precisa corrigir */
  parecer?: string;
  /** parecer estruturado capturado via relatar_parecer (VERI-02) */
  parecerEstruturado?: ParecerEstruturado;
  /** respostas do autor ao parecer na rodada de correção via responder_parecer (EXEC-15) */
  respostasParecer?: RespostaItemParecer[];
  /** dúvidas levantadas na checagem do construtor (DESC-10) */
  duvidas?: DuvidaConstrutor[];
  /** motivo de parada explícito em fase de implementação (DESC-18) */
  parada?: ParadaImplementacao;
  /** o autor perguntou ao usuário nesta execução (a bancada espera a resposta) */
  perguntou?: boolean;
  /** o autor entregou a fase (concluir_fase) ou tarefa (concluir_tarefa) com este resumo */
  concluiu?: string;
  /** a execução anterior deste passo parou antes de entregar (motivo); a próxima continua de onde ela parou */
  interrompido?: string;
  /** quantas vezes o app já retomou este passo sozinho depois do limite de turnos */
  retomadas?: number;
}

/** Turnos por execução nas bancadas com fases: quem desenha revisa com capturas e precisa de folga; o verificador só lê. */
export const TURNOS_AUTOR = 60;
export const TURNOS_VERIFICADOR = 30;
/** O app retoma sozinho um passo que bateu no limite de turnos no máximo esta quantidade de vezes. */
export const MAX_RETOMADAS = 1;
/** A execução parou no limite de turnos do agente (texto de parada da sessão). */
export const parouPorTurnos = (motivo?: string) => /limite de \d+ turnos/.test(motivo ?? "");

/** Estado da descoberta na instância projeto × bancada (BenchRow.fase). */
export interface EstadoFases {
  /** id da fase atual ("" = todas aprovadas) */
  atual: string;
  aprovadas: string[];
  /** fases de descoberta puladas pelo usuário */
  puladas?: string[];
  tarefas?: TarefaFase[];
  /** passo em andamento (ou o último que rodou) */
  passo?: Passo;
  /** entrega da fase guardada enquanto o verificador confere (vira o cartão da fase) */
  entrega?: string;
  /** relatório de passagem do último `concluir_fase` (pendências, tentativas): vira o handoff quando a bancada termina */
  passagem?: Omit<ConcluirFaseArgs, "resumo">;
  /** último parecer do verificador nesta fase (vai no cartão) */
  parecer?: string;
  /** último parecer estruturado do verificador nesta fase (VERI-02) */
  parecerEstruturado?: ParecerEstruturado;
  /** veredito unificado do último parecer nesta fase (INC-05) */
  parecerVeredito?: VereditoParecer;
  /** avisos do último parecer (ex.: nota < 4, SLOP junto de aprovado, ou achados menores) */
  parecerAvisos?: string[];
  /** id da última fase que já passou pela checagem do construtor (DESC-10: uma passada só, sem laço) */
  checagemFeita?: string;
  /**
   * snapshot de antes da primeira execução de cada entrega em aberto (id da tarefa, ou da fase sem tarefas): base do
   * diff dos portões e do verificador. Correções não movem a base, então um problema reprovado não some do diff.
   */
  bases?: Record<string, string>;
  /** nome da fase atual (para o front, que não conhece a definição) */
  atualNome?: string;
  /** modelos escolhidos nesta instância por agente (ex.: verificador de outro provedor); não mexe na definição */
  modelos?: Record<string, string>;
}

export const temFases = (def: BancadaDef) => !!def.fases?.length;
export const faseDe = (def: BancadaDef, id: string): FaseDef | undefined => def.fases?.find((f) => f.id === id);

export function estadoInicial(def: BancadaDef): EstadoFases {
  return { atual: def.fases?.[0]?.id ?? "", aprovadas: [] };
}

/** Primeira fase que não foi aprovada nem pulada ("" = acabou). */
export function proximaFase(def: BancadaDef, e: EstadoFases): string {
  const feitas = new Set([...e.aprovadas, ...(e.puladas ?? [])]);
  return def.fases?.find((f) => !feitas.has(f.id))?.id ?? "";
}

/** Agente verificador da fase (o da fase, senão verificador, senão revisor — VERI-05). */
export function verificadorDe(def: BancadaDef, f: FaseDef): AgenteDef | undefined {
  return (
    (f.verificador && def.agentes.find((a) => a.id === f.verificador)) ||
    def.agentes.find((a) => a.papel === "verificador") ||
    def.agentes.find((a) => a.papel === "revisor")
  );
}

/** Agente que realiza a checagem do construtor (DESC-10): revisor, verificador ou outro agente distinto do autor. */
export function checadorDe(def: BancadaDef, f: FaseDef): AgenteDef | undefined {
  return (
    def.agentes.find((a) => a.papel === "revisor" && a.id !== f.agente) ||
    def.agentes.find((a) => a.papel === "verificador" && a.id !== f.agente) ||
    def.agentes.find((a) => a.id !== f.agente)
  );
}

/** Passo que começa a fase atual: o autor (descoberta), a próxima tarefa aberta (implementação) ou null (fase sem trabalho). */
export function passoInicial(def: BancadaDef, e: EstadoFases): Passo | null {
  const f = faseDe(def, e.atual);
  if (!f) return null;
  if (f.tipo === "implementacao") {
    const daFase = (e.tarefas ?? []).filter((t) => t.fase === f.id);
    if (daFase.length) {
      const t = daFase.find((x) => estadoDaTarefa(x) === "aberta");
      return t ? { tipo: "autor", fase: f.id, agente: f.agente, tarefa: t.id, rodada: 0 } : null;
    }
  }
  return { tipo: "autor", fase: f.id, agente: f.agente, rodada: 0 };
}

/** Etapas da bancada (b.steps): uma por fase; nas de implementação com tarefas, uma por tarefa. */
export function passosDaBancada(def: BancadaDef, e: EstadoFases): { t: string; done: boolean }[] {
  const ok = new Set([...e.aprovadas, ...(e.puladas ?? [])]);
  const out: { t: string; done: boolean }[] = [];
  for (const f of def.fases ?? []) {
    const ts = (e.tarefas ?? []).filter((t) => t.fase === f.id);
    if (f.tipo === "implementacao" && ts.length)
      for (const t of ts) {
        const st = estadoDaTarefa(t);
        const okTarefa = st === "aprovada" || st === "aceita-com-pendencias";
        out.push({ t: `${f.nome}: ${t.titulo}${st === "reprovada" ? " (reprovada)" : ""}`, done: okTarefa || ok.has(f.id) });
      }
    else out.push({ t: f.nome, done: ok.has(f.id) });
  }
  return out;
}

export type VereditoParecer = "aprovado" | "corrigir" | "inconclusivo";

export interface ResultadoParecer {
  veredito: VereditoParecer;
  aprovado: boolean;
  resumo: string;
  avisos: string[];
}

/** Itens escritos na seção CORRIGIR do parecer em texto ("nenhum" e vazio não contam). */
function itensACorrigir(t: string): string[] {
  const linhas = t.split(/\r?\n/);
  const i = linhas.findIndex((l) => /^[\s>#*_-]*CORRIGIR[\s*_]*:/.test(l));
  if (i < 0) return [];
  const itens = [linhas[i].replace(/^[^:]*:/, "")];
  for (const l of linhas.slice(i + 1)) {
    if (/^[\s>#*_-]*[A-ZÀ-Ú][A-ZÀ-Ú ]{2,}[\s*_]*:/.test(l)) break;
    itens.push(l);
  }
  return itens.map((l) => l.replace(/^[\s>*_`\-\d.)]+|[\s*_`]+$/g, "")).filter((l) => l && !/^(?:nenhum|nenhuma|nada|sem|zero|n\/a)\b/i.test(l));
}

/**
 * Leitura única do parecer do verificador (INC-05).
 * Fail-closed: exige a linha `VEREDITO: aprovado | corrigir`. Sem ela, citada no meio de uma frase, com dois vereditos
 * diferentes ou aprovando com itens em CORRIGIR, devolve `inconclusivo` (nunca aprova).
 * Nota abaixo de 4 ou SLOP presente junto de `aprovado` gera aviso visível no cartão.
 */
export function lerParecer(text: string): ResultadoParecer {
  const t = (text ?? "").trim();
  const ditos = new Set([...t.matchAll(/^[\s>#*_`-]*VEREDITO[\s*_]*:[\s*_`]*(?:(aprovado)[\s*_`.!]*$|(corrigir)\b)/gim)].map((m) => (m[1] ?? m[2]).toLowerCase() as "aprovado" | "corrigir"));
  const pendentes = itensACorrigir(t);
  const avisos: string[] = [];
  let veredito: VereditoParecer = ditos.size === 1 ? [...ditos][0] : "inconclusivo";
  if (ditos.size > 1) avisos.push("o parecer aprova e pede correção ao mesmo tempo");
  if (veredito === "aprovado" && pendentes.length) {
    veredito = "inconclusivo";
    avisos.push(`o parecer aprova, mas lista o que corrigir (${clip(pendentes.slice(0, 3).join("; "), 200)})`);
  }
  if (veredito === "aprovado") {
    const notasBaixas = [...t.matchAll(/([a-záàâãéêíóôõúç][^,\n:]*?)\s+([0-3])\s*\/\s*5\b/gi)].map((x) => `${x[1].trim()} ${x[2]}/5`);
    if (notasBaixas.length) avisos.push(`nota abaixo de 4 junto de aprovado (${notasBaixas.slice(0, 4).join(", ")})`);
    const slop = /SLOP\s*:\s*([^\n]+)/i.exec(t)?.[1]?.trim();
    if (slop && !/^(nenhum|nenhuma|nada|sem|zero|0|n\/a|-)\.?$/i.test(slop)) {
      avisos.push(`SLOP apontado junto de aprovado: ${clip(slop, 160)}`);
    }
  }
  return { veredito, aprovado: veredito === "aprovado", resumo: t.slice(0, 4000), avisos };
}

/** O que fazer quando um passo termina (o ProjectManager executa). */
export type DepoisDoPasso =
  | { acao: "esperar" }
  | { acao: "rodar"; passo: Passo }
  | { acao: "avancar"; fase: string; resumo: string; proximo: Passo | null; fim: boolean }
  | { acao: "cartao"; fase: string; resumo: string; parecer?: string; veredito?: VereditoParecer; avisos?: string[]; temReprovadas?: boolean; checkpoint: boolean }
  | { acao: "parar" };

export interface OpcoesDepoisDoPasso {
  /** limite de rodadas de correção pedidas pelo verificador (vem de politicaDe(nivel), padrão MAX_RODADAS) */
  maxRodadas?: number;
  /** se true, pula o verificador LLM neste passo (ex.: nível Econômica ou Equilibrada em tarefa individual) */
  pularVerificador?: boolean;
  /** se true, pula a checagem do construtor (DESC-10) neste passo */
  pularChecagem?: boolean;
  /** revisor que confere a fase inteira depois da última tarefa (nível que revisa "ao fim de cada etapa") */
  revisorDaFase?: AgenteDef;
  /** revisor de código das fases de implementação que não pedem `verificar` na definição (VERI-05) */
  revisorDeCodigo?: AgenteDef;
  /** para fases de implementação: se false, mostra aviso/avança sem cartão bloqueante quando não há reprovadas */
  cartaoImplementacaoBloqueia?: boolean;
}

/** Fecha a fase sem cartão e aponta o começo da próxima (ou o fim da bancada). */
function avancarFase(def: BancadaDef, e: EstadoFases, f: FaseDef, resumo: string): DepoisDoPasso {
  if (!e.aprovadas.includes(f.id)) e.aprovadas.push(f.id);
  e.tarefas = (e.tarefas ?? []).map((t) =>
    t.fase === f.id && estadoDaTarefa(t) === "aberta" ? { ...t, feita: true, estado: "aprovada" as const } : t,
  );
  delete e.entrega;
  e.atual = proximaFase(def, e);
  if (!e.atual) return { acao: "avancar", fase: f.id, resumo, proximo: null, fim: true };
  const prox = passoInicial(def, e) ?? { tipo: "autor", fase: e.atual, agente: faseDe(def, e.atual)!.agente, rodada: 0 };
  return { acao: "avancar", fase: f.id, resumo, proximo: prox, fim: false };
}

/** Uma tarefa acabou: a próxima aberta da fase, ou o fechamento da fase (com cartão ou direto). */
function proximaTarefaOuCartao(def: BancadaDef, e: EstadoFases, f: FaseDef, revisorDaFase?: AgenteDef): DepoisDoPasso {
  const prox = passoInicial(def, e);
  if (prox && prox.tarefa) return { acao: "rodar", passo: prox };
  const reprov = (e.tarefas ?? []).some((t) => t.fase === f.id && estadoDaTarefa(t) === "reprovada");
  const resumo = resumoDasTarefas(e, f.id);
  if (revisorDaFase && !reprov) {
    e.entrega = resumo;
    return { acao: "rodar", passo: { tipo: "verificar", fase: f.id, agente: revisorDaFase.id, rodada: 0 } };
  }
  if (f.cartao === false && !reprov) return avancarFase(def, e, f, resumo);
  return {
    acao: "cartao",
    fase: f.id,
    resumo,
    ...(e.parecer ? { parecer: e.parecer } : {}),
    ...(e.parecerVeredito ? { veredito: e.parecerVeredito } : {}),
    ...(e.parecerAvisos?.length ? { avisos: e.parecerAvisos } : {}),
    ...(reprov ? { temReprovadas: true } : {}),
    checkpoint: true,
  };
}

/**
 * O usuário aceitou a entrega do passo atual com a conferência falhando ("Aceitar assim"): vale só para a tarefa (ou
 * fase) do cartão; o resto da bancada continua por fazer. Muda `e` e devolve o próximo movimento.
 */
export function aceitarPasso(def: BancadaDef, e: EstadoFases, p: Passo): DepoisDoPasso {
  const f = faseDe(def, p.fase);
  if (!f) return { acao: "parar" };
  if (p.tarefa) {
    marcarEstadoTarefa(e, p.tarefa, "aceita-com-pendencias");
    return proximaTarefaOuCartao(def, e, f);
  }
  const resumo = p.concluiu ?? e.entrega ?? "Entrega aceita com a conferência automática falhando.";
  e.entrega = resumo;
  if (f.cartao === false) return avancarFase(def, e, f, resumo);
  return { acao: "cartao", fase: f.id, resumo, checkpoint: f.tipo === "implementacao" };
}

/** Entregas fechadas (tarefa aprovada ou aceita, fase aprovada) não precisam mais da base do diff. */
export function limparBases(e: EstadoFases) {
  if (!e.bases) return;
  const fechadas = new Set([
    ...e.aprovadas,
    ...(e.puladas ?? []),
    ...(e.tarefas ?? []).filter((t) => ["aprovada", "aceita-com-pendencias"].includes(estadoDaTarefa(t))).map((t) => t.id),
  ]);
  const vivas = Object.entries(e.bases).filter(([k]) => !fechadas.has(k));
  if (vivas.length) e.bases = Object.fromEntries(vivas);
  else delete e.bases;
}

/**
 * Decide o próximo movimento depois de um passo. Muda `e` (estado da tarefa, entrega e parecer guardados).
 * `saida` é o texto final do agente (o parecer, no caso do verificador).
 */
export function depoisDoPasso(
  def: BancadaDef,
  e: EstadoFases,
  p: Passo,
  status: string,
  saida: string,
  opts: OpcoesDepoisDoPasso = {},
): DepoisDoPasso {
  if (status !== "done") return { acao: "parar" };
  const f = faseDe(def, p.fase);
  if (!f) return { acao: "parar" };
  const maxRodadas = opts.maxRodadas ?? MAX_RODADAS;
  const avancarSemCartao = (resumo: string) => avancarFase(def, e, f, resumo);
  const proxTarefaOuCartao = () => proximaTarefaOuCartao(def, e, f, opts.revisorDaFase);
  const revisor = () => (opts.pularVerificador ? undefined : f.verificar ? verificadorDe(def, f) : f.tipo === "implementacao" ? opts.revisorDeCodigo : undefined);
  if (p.tipo === "autor") {
    if (p.perguntou) return { acao: "esperar" };
    const ver = revisor();
    if (f.tipo === "descoberta" || !p.tarefa) {
      const entrega = p.concluiu ?? clip(saida, LIMITES_PERGUNTA.resumo);
      e.entrega = entrega;
      // DESC-10: checagem do construtor uma única vez depois de concluir_fase em fases com checar: true
      if (f.tipo === "descoberta" && f.checar && !opts.pularChecagem && e.checagemFeita !== f.id && p.concluiu) {
        const chec = checadorDe(def, f);
        if (chec) {
          return { acao: "rodar", passo: { tipo: "checar", fase: f.id, agente: chec.id, rodada: 0 } };
        }
      }
      if (ver) return { acao: "rodar", passo: { tipo: "verificar", fase: f.id, agente: ver.id, rodada: p.rodada } };
      if (f.cartao === false) return avancarSemCartao(entrega);
      return { acao: "cartao", fase: f.id, resumo: entrega, checkpoint: f.tipo === "implementacao" };
    }
    if (ver) return { acao: "rodar", passo: { tipo: "verificar", fase: f.id, agente: ver.id, tarefa: p.tarefa, rodada: p.rodada } };
    marcarEstadoTarefa(e, p.tarefa, "aprovada");
    return proxTarefaOuCartao();
  }
  if (p.tipo === "checar") {
    // DESC-10: uma passada só, sem laço. Se houve dúvidas relevantes, devolve para triagem do autor; senão segue ao verificador/cartão.
    e.checagemFeita = f.id;
    const relevantes = (p.duvidas ?? []).filter((d) => d.importancia === "alta" || d.importancia === "media");
    if (relevantes.length > 0) {
      return { acao: "rodar", passo: { tipo: "autor", fase: f.id, agente: f.agente, rodada: 0, duvidas: relevantes } };
    }
    const ver = f.verificar && !opts.pularVerificador ? verificadorDe(def, f) : undefined;
    if (ver) return { acao: "rodar", passo: { tipo: "verificar", fase: f.id, agente: ver.id, rodada: 0 } };
    if (f.cartao === false) return avancarSemCartao(e.entrega ?? "");
    return { acao: "cartao", fase: f.id, resumo: e.entrega ?? "", checkpoint: f.tipo === "implementacao" };
  }
  // verificador: usa parecer estruturado (VERI-02) quando presente; fallback para lerParecer em texto legado
  let v: ResultadoParecer;
  let pedeCorrecao: boolean;
  if (p.parecerEstruturado) {
    const pe = p.parecerEstruturado;
    e.parecerEstruturado = pe;
    pedeCorrecao = precisaRodadaCorrecao(pe);
    const menores = pe.achados.filter((a) => a.severidade === "menor").map((a) => `[menor] ${a.onde}: ${a.falha}`);
    const naoVerif = (pe.nao_verificavel ?? []).map((x) => `Não verificável: ${x}`);
    const foraEscopo = (pe.fora_do_escopo ?? []).map((x) => `Fora do escopo da correção: ${x}`);
    const veredito: VereditoParecer = pedeCorrecao
      ? "corrigir"
      : pe.veredito_spec === "inconclusivo" || pe.veredito_qualidade === "inconclusivo"
        ? "inconclusivo"
        : "aprovado";
    v = {
      veredito,
      aprovado: veredito === "aprovado",
      resumo: formatarParecerEstruturado(pe),
      avisos: [...menores, ...naoVerif, ...foraEscopo],
    };
  } else {
    delete e.parecerEstruturado;
    v = lerParecer(saida);
    pedeCorrecao = v.veredito === "corrigir";
  }
  e.parecer = v.resumo;
  e.parecerVeredito = v.veredito;
  e.parecerAvisos = v.avisos;
  if (pedeCorrecao && p.rodada < maxRodadas) {
    return {
      acao: "rodar",
      passo: {
        tipo: "autor",
        fase: f.id,
        agente: f.agente,
        rodada: p.rodada + 1,
        parecer: v.resumo,
        ...(p.parecerEstruturado ? { parecerEstruturado: p.parecerEstruturado } : {}),
        ...(p.tarefa ? { tarefa: p.tarefa } : {}),
      },
    };
  }
  if (p.tarefa) {
    // INC-06: tarefa reprovada no teto de rodadas (ou parecer inconclusivo) nunca vira `aprovada`
    const estado: EstadoTarefa = v.veredito === "aprovado" ? "aprovada" : "reprovada";
    marcarEstadoTarefa(e, p.tarefa, estado, v.resumo);
    return proxTarefaOuCartao();
  }
  if (f.cartao === false && v.veredito === "aprovado") return avancarSemCartao(e.entrega ?? "");
  return {
    acao: "cartao",
    fase: f.id,
    resumo: e.entrega ?? "",
    parecer: v.resumo,
    veredito: v.veredito,
    ...(v.avisos.length ? { avisos: v.avisos } : {}),
    checkpoint: f.tipo === "implementacao",
  };
}

function marcarEstadoTarefa(e: EstadoFases, id: string, estado: EstadoTarefa, parecer?: string) {
  const feita = estado === "aprovada" || estado === "aceita-com-pendencias";
  e.tarefas = (e.tarefas ?? []).map((t) =>
    t.id === id ? { ...t, feita, estado, ...(parecer ? { parecer: clip(parecer, 600) } : {}) } : t,
  );
}

export function resumoDasTarefas(e: EstadoFases, fase: string): string {
  const ts = (e.tarefas ?? []).filter((t) => t.fase === fase);
  if (!ts.length) return "Fase concluída.";
  const aprovadas = ts.filter((t) => estadoDaTarefa(t) === "aprovada");
  const pendencias = ts.filter((t) => estadoDaTarefa(t) === "aceita-com-pendencias");
  const reprovadas = ts.filter((t) => estadoDaTarefa(t) === "reprovada");
  const abertas = ts.filter((t) => estadoDaTarefa(t) === "aberta");
  const partes: string[] = [];
  if (aprovadas.length) partes.push(`Tarefas aprovadas:\n${aprovadas.map((t) => `- ${t.titulo}`).join("\n")}`);
  if (pendencias.length) partes.push(`Tarefas aceitas com pendências:\n${pendencias.map((t) => `- ${t.titulo}`).join("\n")}`);
  if (reprovadas.length) partes.push(`Tarefas reprovadas (rodadas esgotadas):\n${reprovadas.map((t) => `- ${t.titulo}`).join("\n")}`);
  if (abertas.length) partes.push(`Tarefas em aberto:\n${abertas.map((t) => `- ${t.titulo}`).join("\n")}`);
  return partes.join("\n\n");
}

/** Resposta ao cartão da fase. Muda `e` e devolve o passo seguinte (null = a bancada terminou). */
export function decidirFase(def: BancadaDef, e: EstadoFases, fase: string, opcao: string, texto?: string): { passo: Passo | null; fim: boolean } {
  const f = faseDe(def, fase);
  delete e.entrega;
  delete e.parecer;
  delete e.parecerEstruturado;
  delete e.parecerVeredito;
  delete e.parecerAvisos;
  if (!f) {
    // cartão de uma fase que saiu da definição (projeto antigo): segue na próxima fase que ainda existe
    if (!faseDe(def, e.atual)) e.atual = proximaFase(def, e);
    if (!e.atual) return { passo: null, fim: true };
    return { passo: passoInicial(def, e) ?? { tipo: "autor", fase: e.atual, agente: faseDe(def, e.atual)!.agente, rodada: 0 }, fim: false };
  }
  if (opcao === OPC_AJUSTE) {
    delete e.checagemFeita;
    // ajuste: se há tarefas reprovadas na fase, reabre essas tarefas; senão o autor da fase refaz com o pedido
    e.atual = f.id;
    const temReprov = (e.tarefas ?? []).some((t) => t.fase === f.id && estadoDaTarefa(t) === "reprovada");
    if (temReprov) {
      e.tarefas = (e.tarefas ?? []).map((t) => (t.fase === f.id && estadoDaTarefa(t) === "reprovada" ? { ...t, feita: false, estado: "aberta" as const } : t));
      const prox = passoInicial(def, e);
      return { passo: prox ?? { tipo: "autor", fase: f.id, agente: f.agente, rodada: 0 }, fim: false };
    }
    return { passo: { tipo: "autor", fase: f.id, agente: f.agente, rodada: 0 }, fim: false };
  }
  if (opcao === OPC_PULAR) {
    const pular = (def.fases ?? []).filter((x) => x.tipo === "descoberta" && !e.aprovadas.includes(x.id)).map((x) => x.id);
    e.puladas = [...new Set([...(e.puladas ?? []), ...pular])];
  } else {
    if (!e.aprovadas.includes(f.id)) e.aprovadas.push(f.id);
    // "Aceitar assim" marca reprovadas como aceitas com pendências; aprovar fecha abertas como aprovadas
    e.tarefas = (e.tarefas ?? []).map((t) => {
      if (t.fase !== f.id) return t;
      const st = estadoDaTarefa(t);
      if (st === "reprovada" || (opcao === OPC_ACEITAR_ASSIM && st !== "aprovada")) return { ...t, feita: true, estado: "aceita-com-pendencias" as const };
      return { ...t, feita: true, estado: st === "aberta" ? ("aprovada" as const) : st };
    });
  }
  void texto;
  e.atual = proximaFase(def, e);
  if (!e.atual) return { passo: null, fim: true };
  return { passo: passoInicial(def, e) ?? { tipo: "autor", fase: e.atual, agente: faseDe(def, e.atual)!.agente, rodada: 0 }, fim: false };
}

/** Opções do cartão da fase: havendo tarefa reprovada, "Pedir ajuste" (recomendada) / "Aceitar assim"; senão Aprovar / Pedir ajuste. */
export const opcoesDoCartao = (_f: FaseDef, temReprovadas = false) =>
  temReprovadas ? [OPC_AJUSTE, OPC_ACEITAR_ASSIM] : [OPC_APROVAR, OPC_AJUSTE];

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ---------------------------------------------------------------- pedido de cada passo

export interface PedidoFase {
  projeto: string;
  tipoTxt: string;
  /** tipo do projeto: diz a plataforma (web = tela de computador, mobile = tela de celular) */
  tipo?: string;
  /** plataformas selecionadas/descobertas do produto (substitui tipo único quando presente) */
  plataformas?: PlataformaProjeto[];
  resumo?: string;
  def: BancadaDef;
  e: EstadoFases;
  passo: Passo;
  decisoes: string[];
  /** a resposta do usuário ou o pedido livre que começou este passo */
  extra: string;
  planoExiste: boolean;
  /** texto do modelo do plano (só vai quando o plano ainda não existe ou na fase de resumo) */
  modelo?: string;
  /** guias da fase: [caminho, texto] */
  guias: [string, string][];
  /** só no verificador: artefatos e arquivos da bancada para conferir */
  artefatos?: string[];
  arquivos?: string[];
  gravarEm?: string[];
  /** o verificador consegue capturar telas (ponte do desktop) */
  captura?: boolean;
  /** VERI-04: pacote de revisão pré-montado a partir do diff dos snapshots (substitui resumo do autor e lista solta) */
  pacoteRevisao?: string;
  /** limite de rodadas de correção para exibir no texto */
  maxRodadas?: number;
  /** EXEC-05: restrições globais literais extraídas do plano */
  restricoesGlobais?: string;
  /** EXEC-05: nomes e caminhos produzidos pelas tarefas anteriores desta fase (sem colar código) */
  produzidoAntes?: string[];
  /** EXEC-15: respostas do autor ao parecer anterior na releitura */
  respostasParecer?: RespostaItemParecer[];
  /** VERI-02: quando true, orienta o verificador a chamar relatar_parecer em vez de texto livre */
  usarRelatarParecer?: boolean;
}

export function planoDe(def: BancadaDef) {
  return def.plano ?? `plano/${def.id}.md`;
}

/** A plataforma do projeto, dita com todas as letras: o artefato e as capturas ficam só nela. */
export function plataformaDoProjeto(tipo?: string): string {
  if (tipo === "web")
    return "Plataforma: WEB, para a tela de computador. Desenhe os artefatos (direções, design system, animações) e capture as telas só em desktop. Não faça versão, amostra nem captura de celular, a não ser que o usuário peça.";
  if (tipo === "mobile")
    return "Plataforma: APP DE CELULAR. Desenhe os artefatos (direções, design system, animações) como telas de celular e capture só em celular. Não faça versão de computador, a não ser que o usuário peça.";
  return "";
}

/**
 * EXEC-05: Monta o brief da tarefa de implementação com bloco fixo de guias ANTES da parte variável
 * (estável para cache de prefixo entre tarefas seguidas da mesma fase) e sem mandar reler o plano inteiro.
 */
export function briefDaTarefa(o: PedidoFase): { prefixoFixo: string; corpoVariavel: string; completo: string } {
  const { def, e, passo } = o;
  const f = faseDe(def, passo.fase)!;
  const tarefa = passo.tarefa ? e.tarefas?.find((t) => t.id === passo.tarefa) : undefined;
  const daFase = (e.tarefas ?? []).filter((t) => t.fase === f.id);
  const idx = tarefa ? daFase.findIndex((t) => t.id === tarefa.id) : -1;
  const guias = o.guias.map(([p, t]) => `### ${p}\n${t.trim()}`).join("\n\n");
  const ehVisual = o.captura || def.id === "front-end" || def.id === "produto";
  const platTxt = ehVisual
    ? o.plataformas?.length
      ? regraPlataformasTexto(o.plataformas)
      : plataformaDoProjeto(o.tipo)
    : "";

  // Bloco fixo (byte-idêntico entre duas tarefas seguidas da mesma fase)
  const prefixoFixo = [
    `Bancada ${def.nome} do projeto “${o.projeto}” (${o.tipoTxt}).`,
    platTxt,
    o.resumo ? `Resumo do projeto: ${o.resumo}` : "",
    `Fase atual: ${f.nome}.\nObjetivo: ${f.objetivo}${f.entrega ? `\nEntrega: ${f.entrega}` : ""}`,
    o.gravarEm?.length ? `Grave só nos caminhos permitidos: ${o.gravarEm.join(", ")}.` : "",
    guias ? `Guias da fase (bloco fixo):\n\n${guias}` : "",
    "Como encerrar esta tarefa: execute a verificação aplicável e chame `concluir_tarefa` com o resumo (e eventuais desvios). O Armes marca o progresso no plano automaticamente; não edite `plano/**`. Para decisão técnica comum use `registrar_suposicao`; só chame `perguntar` com `parada` válida (destrutiva, seguranca, efeito_externo ou plano_impossivel).",
  ]
    .filter(Boolean)
    .join("\n\n");

  // Bloco variável (posição, tarefa literal, restrições, produzido antes, decisões e correções)
  const maxRod = o.maxRodadas ?? MAX_RODADAS;
  const nomeVerificador = f.nomeDoVerificador ?? (def.id === "front-end" ? "verificador de design" : "verificador");
  const linhasTarefa: string[] = [];
  if (tarefa) {
    if (idx >= 0) linhasTarefa.push(`Posição: tarefa ${idx + 1} de ${daFase.length} na fase “${f.nome}”.`);
    linhasTarefa.push(`Tarefa: ${tarefa.titulo}\nFoco: ${tarefa.foco}`);
    if (tarefa.tipo) linhasTarefa.push(`Tipo: ${tarefa.tipo}`);
    if (tarefa.arquivos?.length) linhasTarefa.push(`Arquivos: ${tarefa.arquivos.join(", ")}`);
    if (tarefa.aceite?.length) linhasTarefa.push(`Critérios de aceite: ${tarefa.aceite.join(", ")}`);
    if (tarefa.verificacao) {
      const v = tarefa.verificacao;
      linhasTarefa.push(
        `Verificação esperada (${v.tipo}): ${v.valor ?? (v.fonte ? `reconciliar ${v.fonte} = ${v.esperado ?? ""}` : "conferir antes de concluir")}`,
      );
    }
    if (tarefa.consome?.length) linhasTarefa.push(`Consome: ${tarefa.consome.join("; ")}`);
    if (tarefa.produz?.length) linhasTarefa.push(`Produz: ${tarefa.produz.join("; ")}`);
    if (tarefa.espelhar) linhasTarefa.push(`Espelhar padrão: ${tarefa.espelhar}`);
  }

  const corpoVariavel = [
    o.restricoesGlobais ? `Restrições globais:\n${o.restricoesGlobais}` : "",
    linhasTarefa.join("\n"),
    o.produzidoAntes?.length ? `Produzido pelas tarefas anteriores (caminhos/símbolos):\n${o.produzidoAntes.map((x) => `- ${x}`).join("\n")}` : "",
    passo.interrompido && passo.tipo === "autor"
      ? `Continuação: a execução anterior deste passo parou antes de entregar (${passo.interrompido}). O que ela gravou continua na pasta: veja o que já existe, termine o que falta e conclua.`
      : "",
    passo.parecer
      ? `Rodada de correção ${passo.rodada} de ${maxRod}: o ${nomeVerificador} apontou os itens abaixo. Corrija ou conteste com evidência usando \`responder_parecer\` antes de \`concluir_tarefa\`:\n${passo.parecer}`
      : "",
    o.decisoes.length ? `Decisões relevantes:\n${o.decisoes.join("\n")}` : "",
    o.extra || "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return { prefixoFixo, corpoVariavel, completo: `${prefixoFixo}\n\n${corpoVariavel}` };
}

/** Texto do pedido de um passo (autor, checagem do construtor ou verificador). */
export function pedidoDoPasso(o: PedidoFase): string {
  const { def, e, passo } = o;
  const f = faseDe(def, passo.fase)!;
  const plano = planoDe(def);
  const ok = new Set([...e.aprovadas, ...(e.puladas ?? [])]);
  const lista = (def.fases ?? []).map((x, i) => `${i + 1}. ${x.nome}${ok.has(x.id) ? ` (${(e.puladas ?? []).includes(x.id) ? "pulada" : "aprovada"})` : x.id === f.id ? " ← atual" : ""}`).join("\n");
  const tarefa = passo.tarefa ? e.tarefas?.find((t) => t.id === passo.tarefa) : undefined;
  const guias = o.guias.map(([p, t]) => `### ${p}\n${t.trim()}`).join("\n\n");
  // DESC-02a: plataforma só vai em bancadas visuais (com captura ou front-end/produto)
  const ehVisual = o.captura || def.id === "front-end" || def.id === "produto";
  const platTxt = ehVisual
    ? o.plataformas?.length
      ? regraPlataformasTexto(o.plataformas)
      : plataformaDoProjeto(o.tipo)
    : "";
  const cab = [
    `Bancada ${def.nome} do projeto “${o.projeto}” (${o.tipoTxt}).`,
    platTxt,
    o.resumo ? `Resumo do projeto: ${o.resumo}` : "",
    `Fases:\n${lista}`,
  ];
  const nomeVerificador = f.nomeDoVerificador ?? (def.id === "front-end" ? "verificador de design" : "verificador");
  const registraTarefas = f.registraTarefas ?? (f.id === "resumo" || f.id === "d2-contrato-tarefas");

  // DESC-10: checagem do construtor (somente leitura, uma passada só)
  if (passo.tipo === "checar") {
    return [
      ...cab,
      `Checagem do construtor para a fase “${f.nome}”. Leia \`${plano}\` sob a ótica de quem vai construir.`,
      e.entrega ? `Resumo entregue pelo autor:\n${e.entrega}` : "",
      o.decisoes.length ? `Decisões do projeto:\n${o.decisoes.join("\n")}` : "",
      "Chame `listar_duvidas` apontando apenas lacunas ou ambiguidades reais que mudam o plano ou travam a construção (com importancia alta/media/baixa), ou marque `nada_importante: true` se estiver claro. Não grave arquivos.",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  if (passo.tipo === "verificar") {
    const crits = f.criterios;
    const leiaSecoes = f.leiaNoPlano?.length ? f.leiaNoPlano.join(", ") : def.id === "front-end" ? "design system aprovado, nível de animação, fluxo" : "escopo, decisões e critérios";
    const releituraBloco =
      passo.rodada > 0 && e.parecerEstruturado
        ? [
            `Releitura (rodada ${passo.rodada}): responda item por item em \`itens_anteriores\` (procede/nao_procede) avaliando APENAS os achados anteriores e o diff desta correção. Problemas novos fora deste diff vão em \`fora_do_escopo\` sem reabrir o laço.`,
            `Achados anteriores:\n${e.parecerEstruturado.achados.map((a) => `- [${a.id}] (${a.severidade}) ${a.onde}: ${a.falha}`).join("\n")}`,
            o.respostasParecer?.length
              ? `Respostas do autor (\`responder_parecer\`):\n${o.respostasParecer.map((r) => `- [${r.id}] ${r.status}: ${r.evidencia}`).join("\n")}`
              : "",
          ]
            .filter(Boolean)
            .join("\n\n")
        : "";
    const instrucaoFim = o.usarRelatarParecer
      ? "Chame `relatar_parecer` com veredito_spec, veredito_qualidade e achados ancorados em arquivo/linha ou medida do pacote. Não grave arquivos."
      : "Responda SOMENTE com o parecer, no formato do seu papel (VEREDITO, NOTAS, CORRIGIR, SLOP). Não grave arquivos.";
    return [
      ...cab,
      `Confira a entrega da fase “${f.nome}”${tarefa ? `, tarefa “${tarefa.titulo}” (foco: ${tarefa.foco})` : ""}${passo.rodada ? ` (depois de ${passo.rodada} ${passo.rodada === 1 ? "correção" : "correções"})` : ""}.`,
      crits?.length ? `Critérios específicos desta fase (avalie por estes critérios e não cobre itens de fases futuras):\n${crits.map((c) => `- ${c}`).join("\n")}` : "",
      tarefa?.aceite?.length ? `Critérios de aceite da tarefa: ${tarefa.aceite.join(", ")}.` : "",
      `Plano: \`${plano}\` (leia: ${leiaSecoes}).`,
      releituraBloco,
      o.pacoteRevisao
        ? `Pacote de revisão (gerado por código a partir dos snapshots):\n${o.pacoteRevisao}`
        : [
            e.entrega ? `Resumo do autor:\n${e.entrega}` : "",
            o.arquivos?.length ? `Arquivos da bancada:\n${o.arquivos.slice(-40).map((a) => `- ${a}`).join("\n")}` : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
      o.artefatos?.length ? `Artefatos da bancada (artefatos/<id>/index.html):\n${o.artefatos.map((a) => `- ${a}`).join("\n")}` : "",
      ehVisual
        ? o.captura
          ? `Capture a entrega INTEIRA com capturar_tela${o.tipo === "mobile" ? ", em celular" : o.tipo === "web" ? ", em desktop" : ""} (a ferramenta devolve todas as partes da página), e olhe todas as partes antes de dar a nota.`
          : "Não há captura de tela nesta execução: avalie pelo código (HTML/CSS) e diga isso no parecer."
        : "",
      o.decisoes.length ? `Decisões do usuário:\n${o.decisoes.join("\n")}` : "",
      guias ? `Guias:\n\n${guias}` : "",
      instrucaoFim,
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  // EXEC-05: tarefas de implementação usam briefDaTarefa com bloco fixo de guias no prefixo
  if (f.tipo === "implementacao" && tarefa) {
    return briefDaTarefa(o).completo;
  }

  const maxRod = o.maxRodadas ?? MAX_RODADAS;
  const fim =
    f.tipo === "descoberta"
      ? `Como terminar esta execução: (a) para perguntar ao usuário, deixe a pergunta por último: primeiro avance tudo o que não depende da resposta e conte em 1 ou 2 frases o que fez e o que achou; aí chame perguntar; ou (b) quando a entrega da fase estiver pronta, atualize o plano e chame concluir_fase com um resumo curto. Se a entrega tem artefato, apresente-o por último, depois de revisar e atualizar o plano: apresentar_artefato é a penúltima chamada e concluir_fase (ou perguntar) vem logo em seguida, para o artefato ficar junto do cartão de aprovação, no fim da conversa. As duas encerram a execução: não escreva nada depois.${registraTarefas ? " Antes de concluir esta fase, registre as tarefas de cada fase de implementação com definir_tarefas (uma chamada por fase)." : ""}`
      : `Faça só ${tarefa ? "esta tarefa" : "o trabalho desta fase"}, no foco dela. O Armes atualiza o status no plano automaticamente; não edite \`plano/**\`. Se precisar de uma decisão técnica, use registrar_suposicao; só chame perguntar com \`parada\` válida (destrutiva, seguranca, efeito_externo ou plano_impossivel).`;
  const triagemBloco = passo.duvidas?.length
    ? `Triagem da checagem do construtor (DESC-10): o leitor técnico levantou as dúvidas abaixo. Resolva o que for técnico no plano (ou via \`registrar_suposicao\`), pergunte ao usuário uma por vez o que mudar o produto, e depois chame \`concluir_fase\`:\n${passo.duvidas.map((d, i) => `${i + 1}. [${d.importancia}] ${d.pergunta} — motivo: ${d.por_que_muda_o_plano}`).join("\n")}`
    : "";
  return [
    ...cab,
    `Plano: \`${plano}\`. ${o.planoExiste ? "Leia o plano antes de tudo: ele é a memória entre as execuções." : "O plano ainda não existe: crie-o agora a partir do modelo abaixo, preenchendo a Visão com o resumo do projeto."}`,
    `Fase atual: ${f.nome}.\nObjetivo: ${f.objetivo}${f.entrega ? `\nEntrega: ${f.entrega}` : ""}`,
    triagemBloco,
    passo.interrompido && passo.tipo === "autor"
      ? `Continuação: a execução anterior deste passo parou antes de entregar (${passo.interrompido}). O que ela gravou continua na pasta: comece vendo o que já existe (o plano e os arquivos da entrega, como artefatos/), termine o que falta e entregue. Não recomece do zero e não refaça o que já está pronto.`
      : "",
    passo.parecer ? `Rodada de correção ${passo.rodada} de ${maxRod}: o ${nomeVerificador} pediu as correções abaixo. Corrija só estes pontos, sem mudar o resto:\n${passo.parecer}` : "",
    o.decisoes.length ? `Decisões já tomadas:\n${o.decisoes.join("\n")}` : "",
    o.extra ? o.extra : f.tipo === "descoberta" ? "Comece a fase." : "",
    fim,
    guias ? `Guias da fase:\n\n${guias}` : "",
    o.modelo && (!o.planoExiste || registraTarefas) ? `Modelo do plano:\n\n${o.modelo.trim()}` : "",
    o.gravarEm?.length ? `Grave só nos caminhos permitidos: ${o.gravarEm.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---------------------------------------------------------------- ferramentas da fase

export interface PerguntaArgs {
  pergunta: string;
  opcoes: string[];
  recomendada?: string;
  multipla?: boolean;
  livre: boolean;
  anexos?: boolean;
  /** DESC-03: tipo, o que muda no produto, tema do catálogo e justificativa */
  tipo?: "escolha" | "intencao" | "conteudo";
  muda?: string;
  tema?: string;
  porQueRecomendo?: string;
  /** DESC-18: parada obrigatória durante fase de implementação */
  parada?: ParadaImplementacao;
  /** aviso não-bloqueante quando padrão de pergunta de processo é detectado */
  avisoProcesso?: string;
}

export interface DesvioTarefa {
  tema?: string;
  descricao: string;
  motivo?: string;
  custoSeErrado?: CustoSeErrado;
}

export interface ConcluirTarefaArgs {
  resumo: string;
  desvios?: DesvioTarefa[];
}

export interface SuposicaoArgs {
  tema: string;
  suposicao: string;
  alternativas?: string[];
  motivo: string;
  custoSeErrado: CustoSeErrado;
  mudaProduto: boolean;
  ondeVale?: string;
}

export interface ConcluirFaseArgs {
  resumo: string;
  entregue?: ItemEntregue[];
  pendente?: ItemPendente[];
  naoFuncionou?: TentativaFalha[];
  aprendido?: string[];
}

export interface InfraestruturaArgs {
  nivel: string;
  porQue: string;
  bancadasNecessarias: string[];
}

export interface PlataformasArgs {
  plataformas: PlataformaProjeto[];
  designSystemCompartilhado?: boolean;
  motivo?: string;
}

export interface FerramentasFaseCb {
  perguntar(a: PerguntaArgs): string | null;
  concluir(resumo: string, handoff?: Omit<ConcluirFaseArgs, "resumo">): string | null;
  concluirTarefa?(a: ConcluirTarefaArgs): Promise<string | null> | string | null;
  definirTarefas(fase: string, tarefas: Omit<TarefaFase, "fase" | "feita">[]): string | null;
  registrarSuposicao?(s: SuposicaoArgs): string | null;
  definirInfraestrutura?(i: InfraestruturaArgs): string | null;
  definirPlataformas?(p: PlataformasArgs): string | null;
}

const PADRAO_PERGUNTA_PROCESSO = /\b(onde\s+(eu\s+)?salvo|posso\s+(seguir|continuar|prosseguir|comecar)|qual\s+pasta\s+uso|devo\s+rodar\s+os?\s+testes?)\b/i;

const asStr = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

/** Valida os argumentos de `perguntar` (INC-52 + DESC-03 + DESC-18: parada obrigatória na implementação). */
export function validarPergunta(
  args: Record<string, unknown>,
  opts: { estrito?: boolean; emImplementacao?: boolean } = {},
): PerguntaArgs | string {
  const L = LIMITES_PERGUNTA;
  const pergunta = asStr(args.pergunta);
  if (!pergunta || pergunta.length > L.pergunta) return `pergunta precisa ter de 1 a ${L.pergunta} caracteres`;
  const opcoes = Array.isArray(args.opcoes) ? args.opcoes.map(asStr).filter(Boolean) : [];
  if (opcoes.length < L.opcoesMin || opcoes.length > L.opcoes) return `opcoes precisa ser uma lista de ${L.opcoesMin} a ${L.opcoes} textos (envie entre ${L.opcoesMin} e ${L.opcoes} opções distintas)`;
  if (opcoes.some((x) => x.length > L.opcao)) return `cada opção tem no máximo ${L.opcao} caracteres`;
  if (new Set(opcoes).size !== opcoes.length) return "opções repetidas";
  const recomendada = asStr(args.recomendada) || undefined;
  if (!recomendada) return `recomendada é obrigatória: informe uma das opções (${opcoes.join(", ")})`;
  if (!opcoes.includes(recomendada)) return `recomendada precisa ser exatamente uma das opções (${opcoes.join(", ")})`;
  const tipoRaw = asStr(args.tipo);
  const tipo = tipoRaw === "escolha" || tipoRaw === "intencao" || tipoRaw === "conteudo" ? tipoRaw : undefined;
  if (tipoRaw && !tipo) return "tipo precisa ser escolha, intencao ou conteudo";
  const paradaRaw = asStr(args.parada);
  const parada = (PARADAS_IMPLEMENTACAO as readonly string[]).includes(paradaRaw)
    ? (paradaRaw as ParadaImplementacao)
    : undefined;
  if (paradaRaw && !parada) {
    return `parada inválida: use uma de ${PARADAS_IMPLEMENTACAO.join(", ")}`;
  }
  if (opts.emImplementacao && !parada) {
    return `em fase de implementação, perguntar exige parada (${PARADAS_IMPLEMENTACAO.join(", ")}); para decisão técnica que não trava o plano, use registrar_suposicao em vez de perguntar`;
  }
  const muda = asStr(args.muda).slice(0, 300) || undefined;
  const tema = asStr(args.tema).toLowerCase().slice(0, 60) || undefined;
  const porQueRecomendo = asStr(args.por_que_recomendo ?? args.porQueRecomendo).slice(0, 300) || undefined;
  if (opts.estrito && !muda) return "muda é obrigatório: diga em uma frase o que muda no produto conforme a resposta do usuário (se nada muda no produto, use registrar_suposicao em vez de perguntar)";
  const avisoProcesso = PADRAO_PERGUNTA_PROCESSO.test(pergunta)
    ? "esta pergunta parece de processo; prefira perguntar apenas o que muda o produto"
    : undefined;
  return {
    pergunta,
    opcoes,
    recomendada,
    ...(args.multipla === true ? { multipla: true } : {}),
    livre: args.textoLivre !== false,
    ...(args.anexos === true ? { anexos: true } : {}),
    ...(tipo ? { tipo } : {}),
    ...(muda ? { muda } : {}),
    ...(tema ? { tema } : {}),
    ...(porQueRecomendo ? { porQueRecomendo } : {}),
    ...(parada ? { parada } : {}),
    ...(avisoProcesso ? { avisoProcesso } : {}),
  };
}

/**
 * DESC-11: Valida tarefas no formato v2 (tipo, aceite, verificacao, arquivos, dependencias, consome, produz, espelhar).
 * Quando `estrito` é false e nenhum campo v2 foi informado, mantém compatibilidade com o formato v1 (titulo + foco).
 */
export function validarTarefasV2(
  fase: string,
  rawTarefas: unknown,
  opts: {
    estrito?: boolean;
    dirProjeto?: string;
    contratosExistentes?: string[];
    aceitesP0Obrigatorios?: string[];
  } = {},
): Omit<TarefaFase, "fase" | "feita">[] | string {
  const L = LIMITES_PERGUNTA;
  if (!Array.isArray(rawTarefas) || !rawTarefas.length || rawTarefas.length > L.tarefas) {
    return `tarefas precisa ser uma lista de 1 a ${L.tarefas}`;
  }
  const vistos = new Set<string>();
  const produzidos = new Set<string>(opts.contratosExistentes ?? []);
  const out: Omit<TarefaFase, "fase" | "feita">[] = [];
  const p0Cobertos = new Set<string>();

  for (const [i, t0] of rawTarefas.entries()) {
    const t = (t0 ?? {}) as Record<string, unknown>;
    const titulo = asStr(t.titulo);
    const foco = asStr(t.foco);
    if (!titulo || titulo.length > L.titulo) return `tarefas[${i}].titulo precisa ter de 1 a ${L.titulo} caracteres`;
    if (!foco || foco.length > L.foco) return `tarefas[${i}].foco precisa ter de 1 a ${L.foco} caracteres`;
    let id = asStr(t.id).toLowerCase();
    if (!ID.test(id)) id = `${fase}-${i + 1}`;
    if (vistos.has(id)) id = `${id}-${i + 1}`;
    vistos.add(id);

    const arquivos = Array.isArray(t.arquivos)
      ? t.arquivos.map(asStr).filter((x) => x && !x.includes("..")).slice(0, 20)
      : [];
    const tipoRaw = asStr(t.tipo);
    let tipo: TipoTarefa | undefined;
    if (tipoRaw) {
      if (!(TIPOS_TAREFA as readonly string[]).includes(tipoRaw)) {
        return `tarefas[${i}].tipo inválido: use ${TIPOS_TAREFA.join(", ")}`;
      }
      tipo = tipoRaw as TipoTarefa;
    }

    const aceite = Array.isArray(t.aceite)
      ? t.aceite.map((x) => asStr(x).toUpperCase()).filter((x) => /^AC-\d{1,4}$/.test(x))
      : undefined;
    for (const ac of aceite ?? []) p0Cobertos.add(ac);

    let verificacao: VerificacaoTarefa | undefined;
    if (t.verificacao !== undefined && t.verificacao !== null) {
      if (typeof t.verificacao === "string") {
        const val = asStr(t.verificacao);
        if (val) verificacao = { tipo: val === "documento" ? "documento" : "comando", ...(val !== "documento" ? { valor: val } : {}) };
      } else if (typeof t.verificacao === "object") {
        const vo = t.verificacao as Record<string, unknown>;
        const vt = asStr(vo.tipo);
        if (vt !== "comando" && vt !== "documento" && vt !== "reconciliacao" && vt !== "manual") {
          return `tarefas[${i}].verificacao.tipo inválido (use comando, documento, reconciliacao ou manual)`;
        }
        const valor = asStr(vo.valor ?? vo.comando ?? vo.motivo) || undefined;
        const fonte = asStr(vo.fonte) || undefined;
        const esperado = asStr(vo.esperado) || undefined;
        if (vt === "comando" && !valor) return `tarefas[${i}].verificacao do tipo comando exige valor (o comando a rodar)`;
        if (vt === "manual" && !valor) return `tarefas[${i}].verificacao manual exige motivo em valor`;
        if (vt === "reconciliacao" && (!fonte || !esperado)) return `tarefas[${i}].verificacao reconciliacao exige fonte e esperado`;
        verificacao = { tipo: vt, ...(valor ? { valor } : {}), ...(fonte ? { fonte } : {}), ...(esperado ? { esperado } : {}) };
      }
    }

    const dependencias = Array.isArray(t.dependencias) ? t.dependencias.map(asStr).filter(Boolean).slice(0, 20) : undefined;
    const consome = Array.isArray(t.consome) ? t.consome.map(asStr).filter(Boolean).slice(0, 20) : undefined;
    const produz = Array.isArray(t.produz) ? t.produz.map(asStr).filter(Boolean).slice(0, 20) : undefined;
    const espelhar = asStr(t.espelhar) || undefined;

    const usaV2 = Boolean(opts.estrito || tipo || verificacao || aceite?.length || consome?.length || produz?.length || espelhar);
    const ehCodigo = tipo ? tipo !== "documento" : true;
    if (usaV2 && ehCodigo) {
      if (!arquivos.length) return `tarefas[${i}] (${titulo}) é de código e precisa declarar arquivos`;
      if (!verificacao) return `tarefas[${i}] (${titulo}) é de código e precisa declarar verificacao (comando, reconciliacao ou manual com motivo)`;
    }

    // Validação de espelhar (arquivo:linha existente quando dirProjeto é informado)
    if (espelhar && !/^nenhum\s+padr[aã]o$/i.test(espelhar) && opts.dirProjeto) {
      const m = /^([^:]+):(\d+)$/.exec(espelhar);
      if (!m) return `tarefas[${i}].espelhar precisa ser "nenhum padrão" ou "arquivo:linha" (veio "${espelhar}")`;
      const arq = resolve(opts.dirProjeto, m[1].trim());
      const ln = Number(m[2]);
      if (!existsSync(arq)) return `tarefas[${i}].espelhar aponta para arquivo inexistente: ${m[1]}`;
      try {
        const linhas = readFileSync(arq, "utf8").split(/\r?\n/).length;
        if (ln < 1 || ln > linhas) return `tarefas[${i}].espelhar aponta para linha ${ln} inexistente em ${m[1]} (total ${linhas})`;
      } catch {
        return `tarefas[${i}].espelhar não pôde ser lido: ${m[1]}`;
      }
    }

    // Validação de consome contra produz anteriores, contratos ou arquivo existente
    if (consome?.length && opts.dirProjeto) {
      for (const c of consome) {
        const cLimpo = c.split(/[:(]/)[0].trim();
        const emProd = produzidos.has(c) || produzidos.has(cLimpo);
        const emDisco = cLimpo.includes("/") || cLimpo.includes(".") ? existsSync(resolve(opts.dirProjeto, cLimpo)) : false;
        if (!emProd && !emDisco) {
          return `tarefas[${i}].consome referencia "${c}" não produzido por tarefa anterior, contrato ou arquivo existente`;
        }
      }
    }
    for (const p of produz ?? []) {
      produzidos.add(p);
      produzidos.add(p.split(/[:(]/)[0].trim());
    }
    for (const a of arquivos) produzidos.add(a);

    out.push({
      id,
      titulo,
      foco,
      ...(tipo ? { tipo } : {}),
      ...(aceite?.length ? { aceite } : {}),
      ...(verificacao ? { verificacao } : {}),
      ...(arquivos.length ? { arquivos } : {}),
      ...(dependencias?.length ? { dependencias } : {}),
      ...(consome?.length ? { consome } : {}),
      ...(produz?.length ? { produz } : {}),
      ...(espelhar ? { espelhar } : {}),
    });
  }

  if (opts.aceitesP0Obrigatorios?.length) {
    const faltando = opts.aceitesP0Obrigatorios.filter((id) => !p0Cobertos.has(id.toUpperCase()));
    if (faltando.length) {
      return `critérios de aceite P0 sem tarefa cobrindo: ${faltando.join(", ")}`;
    }
  }

  return out;
}

/** DESC-10: ferramenta somente-leitura para a checagem do construtor encerrar o passo `checar`. */
export function ferramentaListarDuvidas(
  cb: (duvidas: DuvidaConstrutor[], nadaImportante: boolean) => string | null,
): ExtraTool {
  return {
    tool: {
      name: "listar_duvidas",
      description:
        "Encerra a checagem do construtor listando dúvidas concretas que mudam o plano ou travam a construção, ou marcando `nada_importante: true` quando o plano está claro. Não grave arquivos.",
      parameters: {
        type: "object",
        properties: {
          nada_importante: { type: "boolean", description: "marque true se não houver lacuna relevante" },
          duvidas: {
            type: "array",
            items: {
              type: "object",
              properties: {
                pergunta: { type: "string" },
                por_que_muda_o_plano: { type: "string" },
                importancia: { type: "string", enum: ["alta", "media", "baixa"] },
              },
              required: ["pergunta", "por_que_muda_o_plano", "importancia"],
            },
          },
        },
      } as never,
    },
    run: async (args) => {
      const nada = args.nada_importante === true;
      const raw = Array.isArray(args.duvidas) ? args.duvidas : [];
      const duvidas: DuvidaConstrutor[] = [];
      for (const item of raw) {
        if (!item || typeof item !== "object") continue;
        const o = item as Record<string, unknown>;
        const pergunta = asStr(o.pergunta).slice(0, 400);
        const porQue = asStr(o.por_que_muda_o_plano ?? o.porQueMudaOPlano).slice(0, 400);
        const imp = asStr(o.importancia);
        if (!pergunta || !porQue) continue;
        if (imp !== "alta" && imp !== "media" && imp !== "baixa") continue;
        duvidas.push({ pergunta, por_que_muda_o_plano: porQue, importancia: imp });
      }
      if (!nada && duvidas.length === 0) {
        return "erro: informe ao menos uma dúvida válida em duvidas ou marque nada_importante: true";
      }
      const err = cb(duvidas, nada);
      return err ? `erro: ${err}` : { text: "ok: checagem do construtor registrada. A execução termina aqui.", encerrar: true };
    },
  };
}

/**
 * `perguntar`, `registrar_suposicao`, `concluir_fase`, `concluir_tarefa`, `definir_tarefas`, `definir_infraestrutura` e `definir_plataformas`.
 */
export function ferramentasDaFase(
  cb: FerramentasFaseCb,
  o: {
    tarefas: boolean;
    suposicao?: boolean;
    infraestrutura?: boolean;
    plataformas?: boolean;
    perguntarEstrito?: boolean;
    emImplementacao?: boolean;
    concluirTarefa?: boolean;
    tarefasEstrito?: boolean;
    dirProjeto?: string;
    contratosExistentes?: string[];
  },
): ExtraTool[] {
  const encerrar = (text: string, verificarAntesDeEncerrar = false, cutucarUmaVez = false) => ({ text, encerrar: true, ...(verificarAntesDeEncerrar ? { verificarAntesDeEncerrar: true } : {}), ...(cutucarUmaVez ? { cutucarUmaVez: true } : {}) });
  const tools: ExtraTool[] = [
    {
      tool: {
        name: "perguntar",
        description: o.emImplementacao
          ? "Faz UMA pergunta ao usuário somente em uma das 4 paradas válidas na implementação (parada: destrutiva | seguranca | efeito_externo | plano_impossivel). Para decisão técnica que não bloqueia o plano, use registrar_suposicao. `plano_impossivel` reabre o planejamento da bancada. Encerra esta execução."
          : "Faz UMA pergunta ao usuário num cartão com 2 a 4 opções (a recomendada é obrigatória e destacada) e campo de resposta livre. Pergunte APENAS o que muda o produto para o usuário (decisão técnica que não muda o produto vai em registrar_suposicao). É a ÚLTIMA coisa da execução: antes, avance tudo o que não depende da resposta, grave no plano o que já foi decidido e escreva em 1 ou 2 frases o que fez e o que achou. Encerra esta execução.",
        parameters: {
          type: "object",
          properties: {
            pergunta: { type: "string", description: "a pergunta, curta e direta (até 500 caracteres); pode trazer o contexto em 1 ou 2 frases" },
            tipo: { type: "string", enum: ["escolha", "intencao", "conteudo"], description: "escolha entre caminhos, intencao (com 2-3 hipóteses) ou conteudo" },
            muda: { type: "string", description: "o que no produto fica diferente conforme a resposta do usuário (uma frase)" },
            tema: { type: "string", description: "id do tema do catálogo (ex.: autenticacao, escopo-v1, plataformas, design-system, pagamentos, geral)" },
            parada: { type: "string", enum: [...PARADAS_IMPLEMENTACAO], description: "obrigatório em fase de implementação: motivo da parada" },
            opcoes: { type: "array", items: { type: "string" }, description: "2 a 4 opções curtas e distintas (até 120 caracteres cada)" },
            recomendada: { type: "string", description: "a opção que você recomenda (obrigatória; precisa coincidir exatamente com uma das opções)" },
            por_que_recomendo: { type: "string", description: "motivo curto da recomendação em linguagem do usuário" },
            multipla: { type: "boolean", description: "o usuário pode escolher várias opções" },
            textoLivre: { type: "boolean", description: "mostra o campo de resposta livre (padrão: true)" },
            anexos: { type: "boolean", description: "deixa o usuário anexar imagens (vão para referencias/)" },
          },
          required: o.emImplementacao ? ["pergunta", "opcoes", "recomendada", "parada"] : ["pergunta", "opcoes", "recomendada"],
        } as never,
      },
      run: async (args) => {
        const v = validarPergunta(args, { estrito: !!o.perguntarEstrito, emImplementacao: !!o.emImplementacao });
        if (typeof v === "string") return `erro: ${v}`;
        const err = cb.perguntar(v);
        return err ? `erro: ${err}` : encerrar("ok: pergunta registrada. A execução termina aqui; a resposta do usuário começa a próxima.");
      },
    },
    {
      tool: {
        name: "concluir_fase",
        description:
          "Entrega a fase atual (ou registra o fechamento com handoff). Use quando a entrega estiver pronta, verificada e registrada no plano. Preencha entregue com evidência verificável (comando que passou ou arquivo alterado) e pendente/nao_funcionou quando aplicável. Encerra esta execução.",
        parameters: {
          type: "object",
          properties: {
            resumo: { type: "string", description: "o que foi entregue e decidido nesta fase, em poucas linhas (até 2000 caracteres)" },
            entregue: {
              type: "array",
              description: "itens entregues com evidência verificável",
              items: {
                type: "object",
                properties: {
                  item: { type: "string" },
                  evidencia: {
                    type: "object",
                    properties: {
                      tipo: { type: "string", enum: ["comando", "arquivo", "artefato", "medida", "decisao"] },
                      ref: { type: "string" },
                    },
                    required: ["tipo", "ref"],
                  },
                },
                required: ["item"],
              },
            },
            pendente: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  item: { type: "string" },
                  bloqueante: { type: "boolean" },
                  motivo: { type: "string" },
                },
                required: ["item", "bloqueante"],
              },
            },
            nao_funcionou: {
              type: "array",
              items: {
                type: "object",
                properties: { abordagem: { type: "string" }, motivo: { type: "string" } },
                required: ["abordagem", "motivo"],
              },
            },
            aprendido: { type: "array", items: { type: "string" } },
          },
          required: ["resumo"],
        } as never,
      },
      run: async (args) => {
        const resumo = typeof args.resumo === "string" ? args.resumo.trim() : "";
        if (!resumo || resumo.length > LIMITES_PERGUNTA.resumo) return `erro: resumo precisa ter de 1 a ${LIMITES_PERGUNTA.resumo} caracteres`;
        const handoff: Omit<ConcluirFaseArgs, "resumo"> = {};
        if (Array.isArray(args.entregue)) {
          handoff.entregue = args.entregue
            .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && typeof (x as Record<string, unknown>).item === "string")
            .map((x) => {
              const ev = x.evidencia as Record<string, unknown> | undefined;
              const tipo = ev?.tipo;
              const okTipo = tipo === "comando" || tipo === "arquivo" || tipo === "artefato" || tipo === "medida" || tipo === "decisao";
              return {
                item: String(x.item).trim(),
                ...(okTipo && typeof ev?.ref === "string" && ev.ref.trim() ? { evidencia: { tipo, ref: ev.ref.trim() } } : {}),
              };
            });
        }
        if (Array.isArray(args.pendente)) {
          handoff.pendente = args.pendente
            .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && typeof (x as Record<string, unknown>).item === "string")
            .map((x) => ({
              item: String(x.item).trim(),
              bloqueante: x.bloqueante !== false,
              ...(typeof x.motivo === "string" && x.motivo.trim() ? { motivo: x.motivo.trim() } : {}),
            }));
        }
        if (Array.isArray(args.nao_funcionou)) {
          handoff.naoFuncionou = args.nao_funcionou
            .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && typeof (x as Record<string, unknown>).abordagem === "string")
            .map((x) => ({ abordagem: String(x.abordagem).trim(), motivo: String(x.motivo ?? "").trim() }));
        }
        if (Array.isArray(args.aprendido)) {
          handoff.aprendido = args.aprendido.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim());
        }
        const err = cb.concluir(resumo, Object.keys(handoff).length ? handoff : undefined);
        return err ? `erro: ${err}` : encerrar("ok: fase entregue para aprovação. O Armes confere agora; se algo falhar, volta para você corrigir.", true, true);
      },
    },
  ];
  if (o.suposicao && cb.registrarSuposicao) {
    tools.push({
      tool: {
        name: "registrar_suposicao",
        description:
          "Registra uma decisão técnica ou suposição visível no registro do projeto, sem interromper o usuário. Registre só o que o usuário poderia querer diferente e aparece no produto ou custa caro desfazer (não registre detalhes internos triviais).",
        parameters: {
          type: "object",
          properties: {
            tema: { type: "string", description: "tema do catálogo (ex.: autenticacao, api-contrato, banco-dados, design-system, geral)" },
            suposicao: { type: "string", description: "o que foi assumido, em uma frase clara" },
            alternativas: { type: "array", items: { type: "string" }, description: "alternativas consideradas (opcional)" },
            motivo: { type: "string", description: "por que esta escolha faz sentido" },
            custo_se_errado: { type: "string", enum: ["baixo", "medio", "alto"], description: "custo para desfazer se o usuário quiser diferente" },
            muda_produto: { type: "boolean", description: "se esta escolha muda algo visível no produto para o usuário" },
            onde_vale: { type: "string", description: "onde esta suposição se aplica (ex.: API, tela de login, projeto inteiro)" },
          },
          required: ["tema", "suposicao", "motivo", "custo_se_errado", "muda_produto"],
        } as never,
      },
      run: async (args) => {
        const tema = asStr(args.tema).toLowerCase() || "geral";
        const suposicao = asStr(args.suposicao);
        const motivo = asStr(args.motivo);
        const custo = args.custo_se_errado;
        if (!suposicao || suposicao.length > 400) return "erro: suposicao precisa ter de 1 a 400 caracteres";
        if (!motivo || motivo.length > 400) return "erro: motivo precisa ter de 1 a 400 caracteres";
        if (custo !== "baixo" && custo !== "medio" && custo !== "alto") return "erro: custo_se_errado precisa ser baixo, medio ou alto";
        const alternativas = Array.isArray(args.alternativas) ? args.alternativas.map(asStr).filter(Boolean).slice(0, 6) : undefined;
        const ondeVale = asStr(args.onde_vale).slice(0, 120) || undefined;
        const err = cb.registrarSuposicao!({
          tema,
          suposicao,
          motivo,
          custoSeErrado: custo,
          mudaProduto: args.muda_produto === true,
          ...(alternativas?.length ? { alternativas } : {}),
          ...(ondeVale ? { ondeVale } : {}),
        });
        return err ? `erro: ${err}` : `ok: suposição registrada no tema "${tema}". Continue o trabalho.`;
      },
    });
  }
  if (o.infraestrutura && cb.definirInfraestrutura) {
    tools.push({
      tool: {
        name: "definir_infraestrutura",
        description:
          "Define o nível de infraestrutura do projeto (ex.: local, servidor, nuvem) e quais bancadas técnicas o projeto realmente precisa. Bancadas que não se aplicam (ex.: API e Banco em projeto 100% local) saem do caminho automático e ficam marcadas como não aplicáveis.",
        parameters: {
          type: "object",
          properties: {
            nivel: { type: "string", description: "nível de infraestrutura (ex.: local, servidor-simples, multiusuario-nuvem)" },
            por_que: { type: "string", description: "motivo curto em linguagem do usuário" },
            bancadas_necessarias: { type: "array", items: { type: "string" }, description: "ids das bancadas técnicas necessárias (ex.: [\"front-end\"] ou [\"front-end\", \"api\", \"banco-de-dados\"])" },
          },
          required: ["nivel", "por_que", "bancadas_necessarias"],
        } as never,
      },
      run: async (args) => {
        const nivel = asStr(args.nivel);
        const porQue = asStr(args.por_que);
        const bancadasNecessarias = Array.isArray(args.bancadas_necessarias) ? args.bancadas_necessarias.map(asStr).filter(Boolean) : [];
        if (!nivel) return "erro: informe nivel";
        if (!porQue) return "erro: informe por_que";
        if (!bancadasNecessarias.length) return "erro: informe ao menos uma bancada em bancadas_necessarias";
        const err = cb.definirInfraestrutura!({ nivel, porQue, bancadasNecessarias });
        return err ? `erro: ${err}` : `ok: infraestrutura definida (${nivel}); bancadas ativas atualizadas.`;
      },
    });
  }
  if (o.plataformas && cb.definirPlataformas) {
    tools.push({
      tool: {
        name: "definir_plataformas",
        description:
          "Atualiza as plataformas do projeto conforme o usuário esclarece onde o produto vai rodar (ex.: web-desktop, web-responsivo, mobile, desktop, hardware) e se múltiplas plataformas compartilham o mesmo Design System. O Armes atualiza o visual e as bancadas do projeto na hora.",
        parameters: {
          type: "object",
          properties: {
            plataformas: {
              type: "array",
              items: { type: "string", enum: [...PLATAFORMAS_PROJETO] },
              description: "uma ou mais plataformas alvo do produto",
            },
            design_system_compartilhado: { type: "boolean", description: "se múltiplas plataformas compartilham o mesmo Design System (padrão: true quando há 2+ plataformas visuais)" },
            motivo: { type: "string", description: "resumo curto do porquê" },
          },
          required: ["plataformas"],
        } as never,
      },
      run: async (args) => {
        const raw = Array.isArray(args.plataformas) ? args.plataformas.map(asStr) : [];
        const plataformas = [...new Set(raw)].filter((x): x is PlataformaProjeto => (PLATAFORMAS_PROJETO as readonly string[]).includes(x));
        if (!plataformas.length) return `erro: informe ao menos uma plataforma válida (${PLATAFORMAS_PROJETO.join(", ")})`;
        const err = cb.definirPlataformas!({
          plataformas,
          ...(typeof args.design_system_compartilhado === "boolean" ? { designSystemCompartilhado: args.design_system_compartilhado } : {}),
          ...(typeof args.motivo === "string" && args.motivo.trim() ? { motivo: args.motivo.trim() } : {}),
        });
        return err ? `erro: ${err}` : `ok: plataformas do projeto atualizadas para ${plataformas.join(", ")}.`;
      },
    });
  }
  if (o.concluirTarefa && cb.concluirTarefa) {
    tools.push({
      tool: {
        name: "concluir_tarefa",
        description:
          "Encerra a tarefa de implementação atual depois de executar as verificações. Regras de primeiro movimento (verificadas pelo Armes): em `correcao`, edite/crie o teste, observe a falha antes da correção e só conclua com a suíte verde; em `alteracao`, garanta teste cobrindo os arquivos alterados; em `refatoracao`, mantenha testes intocados e verdes; em `nova`, crie teste novo (exceto `visual` e `documento`). Exige diff não vazio (salvo `documento`), verificação verde e ausência de bloqueios. O Armes roda a verificação da tarefa e os testes do projeto: quando passam, marca `- [x]` no plano; se falham, devolve os fatos para você corrigir sem encerrar.",
        parameters: {
          type: "object",
          properties: {
            resumo: { type: "string", description: "o que foi implementado e verificado nesta tarefa (1 a 2000 caracteres)" },
            desvios: {
              type: "array",
              description: "eventuais desvios ou suposições assumidas durante a tarefa (registrados no registro do projeto)",
              items: {
                type: "object",
                properties: {
                  tema: { type: "string" },
                  descricao: { type: "string" },
                  motivo: { type: "string" },
                  custo_se_errado: { type: "string", enum: ["baixo", "medio", "alto"] },
                },
                required: ["descricao"],
              },
            },
          },
          required: ["resumo"],
        } as never,
      },
      run: async (args) => {
        const resumo = typeof args.resumo === "string" ? args.resumo.trim() : "";
        if (!resumo || resumo.length > LIMITES_PERGUNTA.resumo) {
          return `erro: resumo precisa ter de 1 a ${LIMITES_PERGUNTA.resumo} caracteres`;
        }
        const desvios: DesvioTarefa[] = [];
        if (Array.isArray(args.desvios)) {
          for (const d0 of args.desvios) {
            if (!d0 || typeof d0 !== "object") continue;
            const d = d0 as Record<string, unknown>;
            const descricao = asStr(d.descricao).slice(0, 400);
            if (!descricao) continue;
            const tema = asStr(d.tema).toLowerCase().slice(0, 60) || undefined;
            const motivo = asStr(d.motivo).slice(0, 300) || undefined;
            const custo = d.custo_se_errado;
            const custoSeErrado: CustoSeErrado | undefined =
              custo === "baixo" || custo === "medio" || custo === "alto" ? custo : undefined;
            desvios.push({ descricao, ...(tema ? { tema } : {}), ...(motivo ? { motivo } : {}), ...(custoSeErrado ? { custoSeErrado } : {}) });
          }
        }
        const err = await cb.concluirTarefa!({ resumo, ...(desvios.length ? { desvios } : {}) });
        return err
          ? `erro: ${err}`
          : encerrar("ok: entrega recebida. O Armes confere agora (verificação da tarefa, testes e portões); se algo falhar, volta para você corrigir.", true, true);
      },
    });
  }
  if (o.tarefas)
    tools.push({
      tool: {
        name: "definir_tarefas",
        description:
          "Registra as tarefas de UMA fase de implementação (ex.: layout, elementos, animacoes-ui, detalhes, implementacao): cada tarefa roda numa execução própria, com um foco só. Em tarefas de código, informe tipo, arquivos, verificacao (comando, reconciliacao ou manual com motivo), aceite (AC-NNN), consome/produz e espelhar. Chamar de novo para a mesma fase substitui a lista.",
        parameters: {
          type: "object",
          properties: {
            fase: { type: "string", description: "id da fase de implementação" },
            tarefas: {
              type: "array",
              description: "1 a 12 tarefas na ordem de execução",
              items: {
                type: "object",
                properties: {
                  id: { type: "string", description: "id curto (minúsculas, números e hífen)" },
                  titulo: { type: "string" },
                  foco: { type: "string", description: "o que fazer e o que NÃO fazer nesta tarefa" },
                  tipo: { type: "string", enum: [...TIPOS_TAREFA] },
                  aceite: { type: "array", items: { type: "string" }, description: "ids AC-NNN cobertos por esta tarefa" },
                  verificacao: {
                    type: "object",
                    properties: {
                      tipo: { type: "string", enum: ["comando", "documento", "reconciliacao", "manual"] },
                      valor: { type: "string", description: "comando executável ou motivo (quando manual)" },
                      fonte: { type: "string", description: "fonte externa para reconciliacao" },
                      esperado: { type: "string", description: "resultado esperado na reconciliacao" },
                    },
                    required: ["tipo"],
                  },
                  arquivos: { type: "array", items: { type: "string" } },
                  dependencias: { type: "array", items: { type: "string" }, description: "pacotes novos exigidos pela tarefa" },
                  consome: { type: "array", items: { type: "string" }, description: "assinaturas/caminhos consumidos" },
                  produz: { type: "array", items: { type: "string" }, description: "assinaturas/caminhos produzidos" },
                  espelhar: { type: "string", description: "arquivo:linha de padrão existente ou \"nenhum padrão\"" },
                },
                required: ["titulo", "foco"],
              },
            },
          },
          required: ["fase", "tarefas"],
        } as never,
      },
      run: async (args) => {
        const fase = asStr(args.fase);
        const res = validarTarefasV2(fase, args.tarefas, {
          estrito: !!o.tarefasEstrito,
          dirProjeto: o.dirProjeto,
          contratosExistentes: o.contratosExistentes,
        });
        if (typeof res === "string") return `erro: ${res}`;
        const err = cb.definirTarefas(fase, res);
        return err ? `erro: ${err}` : `ok: ${res.length} ${res.length === 1 ? "tarefa registrada" : "tarefas registradas"} na fase ${fase}.`;
      },
    });
  return tools;
}

// ---------------------------------------------------------------- outro provedor

const FABRICANTES: [RegExp, string][] = [
  [/claude|anthropic|opus|sonnet|haiku/i, "anthropic"],
  [/^(gpt|o\d|chatgpt|openai|codex)/i, "openai"],
  [/gemini|gemma|google/i, "google"],
  [/deepseek/i, "deepseek"],
  [/llama|meta/i, "meta-llama"],
  [/mistral|codestral|devstral|magistral|pixtral/i, "mistralai"],
  [/qwen|qwq/i, "qwen"],
  [/grok|x-ai|xai/i, "x-ai"],
  [/kimi|moonshot/i, "moonshotai"],
  [/glm|zhipu|z-ai/i, "z-ai"],
];

/** Fabricante (provedor de modelo) de um id: "anthropic/claude-x" → anthropic; "claude-opus-5-5" → anthropic; "gpt-5" → openai. */
export function fabricanteDe(modelo: string): string {
  const m = (modelo ?? "").trim().toLowerCase().replace(/^~/, "");
  if (!m) return "";
  if (m.includes("/")) {
    const pre = m.split("/")[0];
    // roteadores (openrouter/…) não dizem o fabricante: olha o resto do id
    if (!/^(openrouter|router|auto)$/.test(pre)) return pre;
    return fabricanteDe(m.split("/").slice(1).join("/"));
  }
  return FABRICANTES.find(([re]) => re.test(m))?.[1] ?? m.split(/[-_:.]/)[0];
}
