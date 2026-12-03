/** Respostas simuladas do modo demonstração (sem chave, sem rede). */

function topic(task: string): string {
  const t = task.trim().replace(/\s+/g, " ");
  return t.length > 80 ? t.slice(0, 77) + "…" : t;
}

export interface DemoFacts {
  planCost?: string;
  implCost?: string;
  planModel?: string;
  implModel?: string;
  outcome?: string;
}

export function demoReply(agent: string, task: string, facts: DemoFacts = {}): string {
  if (agent === "Planner") {
    return `## Plano: ${topic(task)}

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
  // Commander: síntese final
  return `Concluí a execução. Resumo:

- **Planner** (${facts.planModel ?? "heavy"}) montou o plano por ${facts.planCost ?? "—"}.
- **Implementer** (${facts.implModel ?? "light"}) escreveu o código por ${facts.implCost ?? "—"}.
- Resultado: ${facts.outcome ?? "ok"}.

A parte cara (raciocínio) ficou só no planejamento; a implementação rodou no modelo barato.`;
}
