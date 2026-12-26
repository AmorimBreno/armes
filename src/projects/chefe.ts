import { emDolares } from "../core/dinheiro.js";
import type { ProjectRow } from "./store.js";

/**
 * Chefe do projeto (docs/API.md, "O Armes e os chefes de projeto"): quem conversa no chat do projeto, faz o trabalho e
 * chama especialistas (src/conversa). Fora de projeto quem fala é o próprio Armes (src/projects/armes.ts). Aqui ficam o nome
 * e a cor do chefe e o resumo de estado do projeto.
 */

export const MAX_INSTRUCOES = 4000;

/** Cores dos chefes (tokens `--chefe-*` da tela). Nenhuma é a de um especialista nem o preto do Armes. */
export const CORES_DO_CHEFE = ["rosa", "roxo", "vermelho", "turquesa", "mostarda", "vinho", "petroleo", "oliva"] as const;
export type CorDoChefe = (typeof CORES_DO_CHEFE)[number];

/** Cor ao acaso entre as menos usadas: dois projetos só repetem depois que todas já saíram. */
export function sortearCor(usadas: readonly (CorDoChefe | undefined)[]): CorDoChefe {
  const vezes = (c: CorDoChefe) => usadas.filter((u) => u === c).length;
  const menos = Math.min(...CORES_DO_CHEFE.map(vezes));
  const livres = CORES_DO_CHEFE.filter((c) => vezes(c) === menos);
  return livres[Math.floor(Math.random() * livres.length)];
}

export const nomeDoChefe = (projeto: string) => `Chefe do projeto ${projeto}`;

/** Quem fala numa conversa: o chefe do projeto, também nas outras conversas dele; fora de projeto, o próprio Armes. */
export const nomeDeQuemFala = (r: Pick<ProjectRow, "name" | "tipo" | "projeto">) => (r.projeto ? nomeDoChefe(r.projeto.nome) : r.tipo ? "Armes" : nomeDoChefe(r.name));

const SOU_O_ARMES =
  "Você é o próprio Armes, e esta conversa não é de nenhum projeto. Cada projeto do usuário tem um chefe, que trabalha no chat dele. Para falar dos projetos, use `listar_projetos`, `consultar_chefe`, `consultar_custos` e `o_que_espera_por_mim` em vez de supor. Não mexa na pasta de um projeto daqui: trabalho num projeto é do chefe dele, e você oferece mandar o recado com `repassar_ao_chefe`.";

/** O que quem fala precisa saber sobre onde está, quando não é a conversa principal de um projeto. */
export function sobreAConversa(r: Pick<ProjectRow, "tipo">): string {
  if (r.tipo === "chat")
    return SOU_O_ARMES + "\n\nEsta conversa também não está ligada a nenhuma pasta do computador. A pasta em <ambiente> é privada do Armes e começa vazia: use-a só para o que a conversa produzir. Responda no chat e, quando o resultado for para olhar ou usar, apresente um artefato. Não procure arquivos do usuário no computador; se precisar de um, peça que ele o anexe.";
  if (r.tipo === "pasta")
    return SOU_O_ARMES + "\n\nEsta é uma conversa rápida numa pasta do computador, sem projeto. Mude só o que foi pedido e não crie arquivos de organização (README, planos, AGENTS.md) sem o usuário pedir.";
  if (r.tipo === "conversa")
    return "Este projeto tem mais de uma conversa, e as outras trabalham na mesma pasta: um arquivo pode mudar enquanto você trabalha. Releia o arquivo antes de editá-lo e não desfaça mudança que não é sua.";
  return "";
}

/** Resumo de estado de um projeto (GET /api/projects/:id/resumo). Não chama modelo. */
export interface ResumoEstado {
  projeto: { id: string; nome: string; tipo: string; plataformas: string[]; status: string; arquivado: boolean; resumo: string };
  chefe: { nome: string; cor?: CorDoChefe; instrucoes?: string };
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

/** O que o chefe está fazendo, em uma linha, para o resumo e para a lista de projetos do Armes. */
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
