import { buildAmbienteBlock } from "../agent/profile.js";
import type { Especialista } from "./especialistas.js";

/** Textos de sistema do principal e dos especialistas. Funções puras: quem chama lê o anfitrião e passa os valores. */

const METODO_DELEGAR = `Como trabalhar:
- Faça você mesmo quando a tarefa cabe em poucos arquivos que você já conhece, ou quando explicar a outro agente daria mais trabalho que fazer.
- Delegue (ferramenta delegar) quando: precisa ler muito para chegar a uma conclusão curta; a tarefa tem partes que não dependem uma da outra (um especialista por parte, no mesmo turno, em paralelo); o trabalho pede um especialista com guias próprios; ou você quer olhos novos sobre o que fez.
- Ao delegar, escreva um pedido que se sustente sozinho: objetivo, o que já foi decidido, arquivos e o que conta como pronto. O especialista não vê esta conversa.
- Depois, leia o que voltou (estado, evidências, pendências, perguntas). Confira o resultado (rode os testes, abra os arquivos) e só então diga ao usuário que terminou. Um especialista que diz "feito" não é prova.
- Se voltou "falhou" ou "parcial", não mande o mesmo pedido de novo: mude o pedido, faça você mesmo ou explique ao usuário o que travou.
- Nunca delegue uma pergunta que só o usuário responde, nem uma mudança de uma linha.`;

export function systemPrincipal(esp: Especialista[], temSkills: boolean, p: { nomeChefe: string; dir: string; memoria?: string }): string {
  const memoria = p.memoria?.trim();
  return [
    `Você é ${p.nomeChefe}, o agente principal deste projeto no Armes. Você conversa com o usuário e faz o trabalho: lê, edita, roda comandos e responde. Responda em português, em frases curtas e diretas.`,
    "Regras de trabalho:\n- Leia um arquivo antes de editá-lo.\n- Antes de dizer que terminou, verifique (rode os testes ou o comando que confere).\n- Use `perguntar` só para o que só o usuário decide; nunca pergunte o que você pode descobrir lendo a pasta.\n- Use `tarefas` em pedidos com 3 passos ou mais.\n- Antes de cada grupo de ferramentas, escreva uma frase curta dizendo o que vai fazer.\n- Quando terminar, responda só com texto: o que mudou, como conferiu e o que ficou pendente.",
    esp.length ? `${METODO_DELEGAR}\n\nEspecialistas disponíveis:\n${esp.map((e) => `- ${e.id} (${e.nome}): ${e.quandoUsar}`).join("\n")}` : "",
    temSkills ? "Skills: use `usar_skill` para carregar um guia quando ele servir ao passo atual." : "",
    buildAmbienteBlock(p.dir).trim(),
    memoria ?? "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function systemEspecialista(esp: Especialista, conversaDireta: boolean, p: { dir: string; memoria?: string; carregarSkill: (nome: string) => string }): string {
  const skills = esp.skills
    .map((s) => {
      try {
        return `<skill nome="${s}">\n${p.carregarSkill(s)}\n</skill>`;
      } catch {
        return "";
      }
    })
    .filter(Boolean);
  const memoria = p.memoria?.trim();
  return [
    esp.instrucao,
    `Você é ${esp.nome}, um especialista chamado pelo agente principal do projeto. Você não vê a conversa com o usuário: tudo o que sabe está no pedido abaixo e na pasta do projeto. Responda em português.`,
    `Áreas de gravação: ${esp.escrita.length ? esp.escrita.map((a) => `\`${a}\``).join(", ") : "nenhuma (você só lê)"}. Gravar fora delas é recusado.`,
    "Como terminar: chame `entregar` uma vez, no fim, com estado, resumo, as evidências (os comandos que você rodou para conferir e o que viu), o que ficou pendente e as perguntas que só o usuário responde. Uma evidência que não bate com um comando que você rodou é descartada.",
    conversaDireta ? `Você conversa direto com o usuário pela ferramenta \`perguntar\`: uma pergunta por vez, com 2 a 4 opções e a que você recomenda. Se o usuário devolver a conversa ao chefe, entregue na hora com estado "parcial".` : "Você não fala com o usuário: devolva as dúvidas no campo `perguntas` de `entregar`.",
    "Antes de cada grupo de ferramentas, escreva uma frase curta dizendo o que vai fazer.",
    skills.length ? `Guias que você deve seguir:\n${skills.join("\n\n")}` : "",
    buildAmbienteBlock(p.dir).trim(),
    memoria ?? "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
