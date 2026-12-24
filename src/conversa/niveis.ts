import { NIVEIS, type GrupoEspecialista, type Nivel, type NivelNaTela, type RegrasDoNivel } from "./tipos.js";

/** O que não depende do nível, mais os tetos de antes deles, que o laço ainda usa. */
export const TETOS = {
  delegacoesPorMensagem: 8,
  mesmaTarefaMesmoEspecialista: 2,
  custoEspecialistasUsd: 3,
  falhasParaDesligar: 2,
  turnosPrincipal: 60,
  /** portão do diff (segredo, integridade dos testes): devoluções próprias, fora de `correcoes` */
  devolucoesDePortao: 2,
  /** especialista citado com @ pela pessoa: quantas vezes cada um, e quantos nomes por trabalho */
  chamadasPorArroba: 2,
  especialistasPorArroba: 4,
};

/**
 * Os cinco níveis (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seção 0.1). São valores de partida: ficam só aqui, para trocar
 * depois de medir. O laço ainda não lê esta tabela.
 */
export const TABELA_NIVEIS: Record<Nivel, RegrasDoNivel> = {
  baixo: {
    id: "baixo",
    nome: "Baixo",
    paraQue: "Ajuste pequeno e claro, ou uma dúvida.",
    quemFaz: "o Chefe, sozinho",
    quemConfere: "os testes do projeto",
    delegacoes: 0,
    simultaneos: 1,
    turnos: 30,
    minutos: 10,
    correcoes: 1,
    grupos: [],
    revisao: "nenhuma",
    contrato: false,
    usoReal: false,
    plano: false,
    ultracode: false,
  },
  medio: {
    id: "medio",
    nome: "Médio",
    paraQue: "O dia a dia: uma funcionalidade normal ou um defeito a investigar.",
    quemFaz: "o Chefe, com até 2 leitores",
    quemConfere: "os testes do projeto",
    delegacoes: 2,
    simultaneos: 2,
    turnos: 60,
    minutos: 20,
    correcoes: 2,
    grupos: ["ler"],
    // a revisão aqui é um botão, que o usuário aperta; o app não chama sozinho
    revisao: "nenhuma",
    contrato: false,
    usoReal: false,
    plano: false,
    ultracode: false,
  },
  alto: {
    id: "alto",
    nome: "Alto",
    paraQue: "Quando um erro dá trabalho depois: login, dinheiro, dados.",
    quemFaz: "o Chefe, com quem lê e quem constrói",
    quemConfere: "os testes e um revisor",
    delegacoes: 5,
    simultaneos: 3,
    turnos: 60,
    minutos: 40,
    correcoes: 2,
    grupos: ["ler", "construir", "revisar"],
    revisao: "um",
    contrato: false,
    usoReal: false,
    plano: false,
    ultracode: true,
  },
  extra: {
    id: "extra",
    nome: "Extra",
    paraQue: "Uma entrega com várias partes, que precisa funcionar em uso real.",
    quemFaz: "o Chefe e os especialistas da área",
    quemConfere: "os testes, o contrato, um revisor com dois focos e o uso real",
    delegacoes: 10,
    simultaneos: 4,
    turnos: 80,
    minutos: 60,
    correcoes: 2,
    grupos: ["ler", "construir", "revisar", "planejar"],
    revisao: "dois-focos",
    contrato: true,
    usoReal: true,
    plano: false,
    ultracode: true,
  },
  maximo: {
    id: "maximo",
    nome: "Máximo",
    paraQue: "Um trabalho grande, com plano aprovado por você antes de começar.",
    quemFaz: "a equipe completa, por etapas",
    quemConfere: "os testes, o contrato, dois revisores e o uso real",
    delegacoes: 24,
    simultaneos: 5,
    turnos: 120,
    minutos: 120,
    correcoes: 2,
    grupos: ["ler", "construir", "revisar", "planejar"],
    revisao: "dois-revisores",
    contrato: true,
    usoReal: true,
    plano: true,
    ultracode: true,
  },
};

/** Só estes podem ser escolhidos. Cada onda acrescenta os que ficaram de pé. */
export const NIVEIS_PRONTOS: readonly Nivel[] = [];

/** por que um nível ainda não pode ser escolhido (vai para a tela) */
export const FALTA_NO_NIVEL: Partial<Record<Nivel, string>> = {
  baixo: "Ainda não está pronto nesta versão.",
  medio: "Ainda não está pronto nesta versão.",
  alto: "Ainda não está pronto nesta versão: falta a revisão automática.",
  extra: "Ainda não está pronto nesta versão: falta o contrato com o que será conferido.",
  maximo: "Ainda não está pronto nesta versão: falta o plano aprovado antes de começar.",
};

/** nomes antigos, ainda gravados em `projects.verificacao` */
const ANTIGOS = new Map<unknown, Nivel>([
  ["economica", "baixo"],
  ["equilibrada", "medio"],
  ["forte", "alto"],
]);

/** Nome novo ou antigo; ausente ou desconhecido vira Médio. */
export function lerNivel(v: unknown): Nivel {
  return NIVEIS.find((n) => n === v) ?? ANTIGOS.get(v) ?? "medio";
}

export function ordemDoNivel(n: Nivel): number {
  return NIVEIS.indexOf(n);
}

/** O Chefe pode chamar este especialista por conta própria? Quem foi chamado com @ não passa por aqui. */
export function podeChamar(n: Nivel, e: { grupo: GrupoEspecialista; aPartirDe: Nivel }): boolean {
  return TABELA_NIVEIS[n].grupos.includes(e.grupo) && ordemDoNivel(n) >= ordemDoNivel(e.aPartirDe);
}

/** O nível seguinte que já pode ser usado; undefined = não há. */
export function nivelAcima(n: Nivel): Nivel | undefined {
  return NIVEIS.slice(ordemDoNivel(n) + 1).find((x) => NIVEIS_PRONTOS.includes(x));
}

/** Os cinco, na ordem, com o motivo dos que ainda não podem ser escolhidos. */
export function niveisParaTela(): NivelNaTela[] {
  return NIVEIS.map((n) => {
    const disponivel = NIVEIS_PRONTOS.includes(n);
    return { ...TABELA_NIVEIS[n], disponivel, ...(disponivel ? {} : { motivo: FALTA_NO_NIVEL[n] ?? "Ainda não está pronto nesta versão." }) };
  });
}
