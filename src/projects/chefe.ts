import { emDolares } from "../core/dinheiro.js";

/**
 * Chefe do projeto (docs/API.md, "Chefe do projeto e chat global"): quem conversa no chat do projeto, faz o trabalho e
 * chama especialistas (src/conversa). Aqui ficam o nome dele e o resumo de estado do projeto, que o chat global consulta.
 */

export const MAX_INSTRUCOES = 4000;

export const nomeDoChefe = (projeto: string) => `Chefe do projeto ${projeto}`;

/** Resumo de estado de um projeto (GET /api/projects/:id/resumo). Não chama modelo. */
export interface ResumoEstado {
  projeto: { id: string; nome: string; tipo: string; plataformas: string[]; status: string; arquivado: boolean; resumo: string };
  chefe: { nome: string; instrucoes?: string };
  tarefas: { total: number; feitas: number };
  /** especialistas trabalhando agora */
  especialistas: number;
  /** o que espera uma resposta da pessoa */
  pendencias: { q: string; opts: string[]; tipo: string }[];
  custo: { total: number; parts: [string, number][] };
  /** o chefe está trabalhando agora */
  ocupado: boolean;
  atualizadoEm: number;
  /** o mesmo resumo em texto */
  texto: string;
}

/** O que o chefe está fazendo, em uma linha, para o resumo e para a lista do chat global. */
export function estadoDoChat(e: { ocupado: boolean; tarefas: { total: number; feitas: number }; especialistas: number; pendencias: number }): string {
  const { total, feitas } = e.tarefas;
  return [
    e.ocupado ? "o chefe está trabalhando agora" : e.pendencias ? "aguardando você" : "parado, esperando um pedido",
    ...(total ? [`${feitas} de ${total} ${total === 1 ? "tarefa feita" : "tarefas feitas"}`] : []),
    ...(e.especialistas ? [`${e.especialistas} ${e.especialistas === 1 ? "especialista trabalhando" : "especialistas trabalhando"}`] : []),
    ...(e.pendencias ? [`${e.pendencias} ${e.pendencias === 1 ? "pendência" : "pendências"}`] : []),
  ].join("; ");
}

export function textoDoResumo(r: Omit<ResumoEstado, "texto">): string {
  const fim = (t: string) => (/[.?!]$/.test(t) ? t : `${t}.`);
  const partes = r.custo.parts.filter((p) => p[1] > 0);
  return [
    `Estado do projeto ${r.projeto.nome}: ${r.projeto.arquivado ? "arquivado" : estadoDoChat({ ...r, pendencias: r.pendencias.length })}.`,
    r.projeto.resumo ? fim(`Resumo: ${r.projeto.resumo}`) : "",
    r.pendencias.length ? fim(`Pendências (esperando o usuário): ${r.pendencias.map((p) => p.q).join("; ")}`) : "Pendências: nenhuma.",
    `Custo real até agora: ${emDolares(r.custo.total)}${partes.length > 1 ? ` (${partes.map((p) => `${p[0]} ${emDolares(p[1])}`).join(", ")})` : ""}.`,
  ]
    .filter(Boolean)
    .join("\n");
}
