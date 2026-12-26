/**
 * Contrato do limite mensal: quem gasta conversa com a conta do mês por aqui. Fica em `core` porque `llm.ts` depende
 * dele; a conta em si é outro módulo.
 */

/** US$ por milhão de tokens */
export interface PrecoPorMilhao {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface UsoDoMes {
  /** "2026-12", calendário local */
  mes: string;
  limiteUsd: number;
  gastoUsd: number;
  reservadoUsd: number;
  /** limite menos gasto, nunca negativo; o que está reservado ainda não foi gasto, e conta aqui */
  restanteUsd: number;
  /** ISO, primeiro instante local do mês seguinte */
  reiniciaEm: string;
  /** já passou de 80% */
  aviso80: boolean;
  /** o que resta não cobre mais um passo do Chefe: nada novo começa */
  atingido: boolean;
  /** modo demo: conta à parte, nunca se mistura com dinheiro real */
  simulado: boolean;
}

/** quem chama o provedor registra, e mais ninguém: `Llm`, `Llm.contarNoMes` e a busca web */
export interface GastoDoMes {
  usd: number;
  agente: string;
  modelo: string;
  projeto?: string;
  reserva?: string;
  estimado?: boolean;
  /** modo do `Llm` que fez a chamada; ausente = o modo de agora */
  simulado?: boolean;
}

export type ResultadoReserva = { ok: true; id: string } | { ok: false; motivo: string };

export interface ContaDoMes {
  uso(): UsoDoMes;
  /** motivo para não começar trabalho novo, ou undefined */
  motivoParaNaoComecar(): string | undefined;
  /**
   * síncrona de propósito: dois agentes em paralelo não passam os dois pela mesma folga.
   * `simulado`: a conta de quem vai gastar, quando ele já sabe; ausente = a do modo de agora
   */
  reservar(o: { usd: number; agente: string; projeto?: string; simulado?: boolean }): ResultadoReserva;
  /** o próximo turno, que deve custar `usd`, ainda cabe? aumenta a retenção se for preciso */
  garantir(id: string, usd: number): boolean;
  registrar(g: GastoDoMes): void;
  soltar(id: string): void;
  /** devolver `true` com `cruzou80` quer dizer "o aviso apareceu para alguém"; só então ele não se repete */
  onMudanca(f: (u: UsoDoMes, o: { cruzou80: boolean; projeto?: string }) => boolean | void): () => void;
  /** o limite mudou em Configurações: recalcula e chama `onMudanca` */
  limiteMudou(): void;
}

export class LimiteMensalError extends Error {
  readonly codigo = "limite-mensal";
}

/** modelo sem preço conhecido: usa o preço do Chefe, para errar para mais */
export const PRECO_PADRAO: PrecoPorMilhao = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 };

/** turno presumido, enquanto não há medida: 20 mil tokens de entrada, 80% deles em cache, e 1.500 de saída */
const TURNO = { input: 4_000, cacheRead: 16_000, output: 1_500 };
/** um agente raramente usa todos os turnos que pode; reservar o teto inteiro travaria o mês sem necessidade */
const TURNOS_ESTIMADOS = 12;

const custoDoTurno = (p: PrecoPorMilhao) => (TURNO.input * p.input + TURNO.cacheRead * p.cacheRead + TURNO.output * p.output) / 1e6;

/** Estimativa de um agente inteiro, para a reserva: até 12 turnos presumidos. */
export function estimarAgente(p: PrecoPorMilhao | undefined, maxTurnos: number): number {
  return Math.min(maxTurnos, TURNOS_ESTIMADOS) * custoDoTurno(p ?? PRECO_PADRAO);
}

/** Estimativa do próximo turno: 1,5 vez o último (o contexto cresce), no mínimo um turno presumido. */
export function estimarTurno(p: PrecoPorMilhao | undefined, ultimoUsd: number): number {
  return Math.max(ultimoUsd * 1.5, custoDoTurno(p ?? PRECO_PADRAO));
}
