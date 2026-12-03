/** Respostas simuladas do modo demonstração (sem chave, sem rede). */

function topic(task: string): string {
  const t = task.trim().replace(/\s+/g, " ");
  return t.length > 80 ? t.slice(0, 77) + "…" : t;
}

export interface DemoFacts {
  /** Uma linha por agente que rodou: nome, modelo e custo já formatado. */
  agents?: { name: string; model: string; cost: string }[];
  total?: string;
  outcome?: string;
  /** Ajustes pedidos pelo humano e número da tentativa do passo (1 = primeira). */
  feedback?: string;
  attempt?: number;
  /** Só o modo demo: resposta pronta do Verifier (JSON do juiz). */
  verdict?: string;
}

const TASK_VERB =
  /\b(cri[ae]r?|cri[ae]m|fa[çc]a|fazer|implement\w*|adicion\w*|planej\w*|constru\w*|corrij\w*|corrig\w*|desenvolv\w*|escrev\w*|escrit\w*|ger[ae]r?|gere|refator\w*|migr\w*|projet\w*|arquitet\w*|monte|montar|configur\w*|instal\w*|integr\w*|otimiz\w*|build|create|add|implement|fix|write)\b/i;

/** Simula a decisão do Commander: conversar ou abrir um plano de trabalho. */
function route(msg: string): string {
  const m = msg.trim();
  const words = m.split(/\s+/).filter(Boolean).length;
  const lower = m.toLowerCase();
  if (TASK_VERB.test(m) && words >= 3 && !/^(o que|como|por que|quem|qual|quais|quando)\b/.test(lower)) {
    return `TAREFA: ${topic(m)}`;
  }
  if (/^(oi|ol[aá]|e a[ií]|bom dia|boa tarde|boa noite|hey|hello|hi)\b/.test(lower))
    return "Olá! Sou o Commander. Posso conversar sobre ideias, ou, quando você descrever uma tarefa concreta, montar um plano, pedir sua aprovação e implementar com o modelo certo para cada etapa.";
  if (/obrigad|valeu|thanks/.test(lower)) return "De nada! Quando quiser, descreva a próxima tarefa.";
  if (/(o que|oque).*(faz|pode)|quem (é|e) voc|ajuda|help|como funciona/.test(lower))
    return "Eu coordeno os agentes: o **Planner** (modelo pesado) faz o plano, você aprova, e o **Implementer** (modelo leve) escreve o código. Conversar comigo custa pouco; o fluxo completo só começa quando você descreve uma tarefa, como “criar uma CLI de tarefas em TypeScript”.";
  if (/custo|quanto|pre[çc]o|gasto/.test(lower))
    return "Cada passo mostra modelo, tokens e custo no painel de agentes. Só a execução gasta; conversar comigo custa uma chamada curta ao modelo médio.";
  return "Entendi. Isso parece mais uma conversa do que uma tarefa, então não abri nenhum plano. Se quiser que eu construa ou planeje algo, descreva o que fazer (por exemplo: “criar uma CLI de tarefas em TypeScript”).";
}

export function demoReply(agent: string, task: string, facts: DemoFacts = {}): string {
  if (agent === "Commander-router") return route(task);
  if (agent === "Verifier") return facts.verdict ?? '{"accept":true,"reason":"demo: sem defeito concreto"}';
  if (agent === "Planner") {
    const rev = (facts.attempt ?? 1) > 1;
    const adj = facts.feedback
      ? `\n**Ajustes considerados (revisão ${facts.attempt}).** ${topic(facts.feedback)}\n- Plano reorganizado para refletir o pedido; o restante do escopo continua igual.\n`
      : rev
        ? `\n**Revisão ${facts.attempt}.**\n`
        : "";
    return `## Plano: ${topic(task)}${rev ? ` (revisão ${facts.attempt})` : ""}
${adj}
**Objetivo.** Entregar a tarefa com o menor custo possível, deixando a parte mecânica para um modelo leve.

**Decisões principais**
- Manter o escopo mínimo: um módulo novo, sem dependências extras.
- Isolar a lógica em funções puras para testar sem rede.
- Registrar cada passo (modelo, tokens, custo) no log SQLite.

**Passos**
1. Definir a interface pública e os tipos.
2. Implementar a função principal com validação de entrada.
3. Cobrir o caminho feliz e dois casos de borda com testes.
4. Documentar o uso em um exemplo curto no README.

**Riscos**
- Requisitos ambíguos na entrada: tratar com erro claro, não com palpite.
- Crescimento de escopo: qualquer item novo volta para aprovação.`;
  }
  if (agent === "Implementer") {
    return `Implementação seguindo o plano aprovado.

\`\`\`ts
// src/feature.ts — ${topic(task)}
export interface Input {
  value: string;
}

export function run(input: Input): string {
  if (!input.value.trim()) throw new Error("entrada vazia");
  return input.value.trim().toUpperCase();
}
\`\`\`

\`\`\`ts
// test/feature.test.ts
import { run } from "../src/feature.js";
import assert from "node:assert/strict";
import { test } from "node:test";

test("caminho feliz", () => assert.equal(run({ value: " ok " }), "OK"));
test("entrada vazia", () => assert.throws(() => run({ value: " " })));
\`\`\`

Os dois arquivos cobrem os passos 1 a 3. O exemplo do README (passo 4) fica para a próxima rodada.`;
  }
  // agentes do workflow demo-parallel (motor de grafo, T9)
  if (agent === "Tester") {
    return `Testes escritos a partir do plano, sem olhar a implementação.

\`\`\`ts
// test/feature.spec.test.ts — ${topic(task)}
import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../src/feature.js";

test("normaliza a entrada", () => assert.equal(run({ value: "  abc " }), "ABC"));
test("recusa entrada vazia", () => assert.throws(() => run({ value: "" }), /vazia/));
\`\`\`

Os casos cobrem o caminho feliz e a entrada vazia citados no plano.`;
  }
  if (agent === "Integrador") {
    return `Integração dos ramos: o código do ramo **codigo** e os testes do ramo **testes** são compatíveis (mesma função \`run\`, mesmo erro "entrada vazia").

- Arquivos finais: \`src/feature.ts\`, \`test/feature.test.ts\`, \`test/feature.spec.test.ts\`.
- Conflitos: nenhum; os dois ramos escreveram arquivos diferentes.
- Próximo passo: rodar \`npm test\`.`;
  }
  if (agent === "Juiz") return facts.verdict ?? '{"best": 1, "reason": "demo: a primeira opção cobre o plano inteiro"}';
  // Commander: síntese final
  const rows = (facts.agents ?? []).map((a) => `- **${a.name}** (${a.model}): ${a.cost}.`).join("\n");
  return `Concluí a execução. Resumo:

${rows || "- (sem dados de agentes)"}
- Custo total: ${facts.total ?? "—"}.
- Resultado: ${facts.outcome ?? "ok"}.

A parte cara (raciocínio) ficou só no planejamento; a implementação rodou no modelo barato.`;
}
