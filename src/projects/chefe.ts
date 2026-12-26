import { emDolares } from "../core/dinheiro.js";
import type { ProjectRow } from "./store.js";

/**
 * Chefe do projeto (docs/API.md, "Chefe do projeto e chat global"): quem conversa no chat do projeto, faz o trabalho e
 * chama especialistas (src/conversa). Aqui ficam o nome dele e o resumo de estado do projeto, que o chat global consulta.
 */

export const MAX_INSTRUCOES = 4000;

export const nomeDoChefe = (projeto: string) => `Chefe do projeto ${projeto}`;

/** Quem fala numa conversa: o chefe do projeto, também nas outras conversas dele; fora de projeto, só "Chefe". */
export const nomeDeQuemFala = (r: Pick<ProjectRow, "name" | "tipo" | "projeto">) => (r.projeto ? nomeDoChefe(r.projeto.nome) : r.tipo ? "Chefe" : nomeDoChefe(r.name));

/** O que o chefe precisa saber sobre onde está, quando não é a conversa principal de um projeto. */
export function sobreAConversa(r: Pick<ProjectRow, "tipo">): string {
  if (r.tipo === "chat")
    return "Esta conversa não está ligada a nenhuma pasta do computador nem a um projeto. A pasta em <ambiente> é privada do Armes e começa vazia: use-a só para o que a conversa produzir. Responda no chat e, quando o resultado for para olhar ou usar, apresente um artefato. Não procure arquivos do usuário no computador; se precisar de um, peça que ele o anexe.";
  if (r.tipo === "pasta")
    return "Esta é uma conversa rápida numa pasta do computador, sem projeto. Mude só o que foi pedido e não crie arquivos de organização (README, planos, AGENTS.md) sem o usuário pedir.";
  if (r.tipo === "conversa")
    return "Este projeto tem mais de uma conversa, e as outras trabalham na mesma pasta: um arquivo pode mudar enquanto você trabalha. Releia o arquivo antes de editá-lo e não desfaça mudança que não é sua.";
  return "";
}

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
