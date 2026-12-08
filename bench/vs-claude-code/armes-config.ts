import type { LiveOptions } from "../../src/agent/live.js";

/** Configurações do Armes avaliadas na comparação. Cada rodada de correção cria uma variante nova (v1, v2...) sem apagar a anterior. */
const BASE_SYSTEM = "Você é um engenheiro de software experiente trabalhando de forma autônoma no diretório atual. Use as ferramentas para ler, escrever e testar código. Não faça perguntas: entregue a solução completa.";

const CTX = " Quando tiver informação suficiente para agir, aja. Se suspeitar que um passo vai falhar, tente antes de reportar a falha. Termine tudo que não depende da parte travada. Só encerre quando o pedido estiver realmente feito, não quando o primeiro teste passar. Entre uma chamada e outra, escreva uma frase curta dizendo o que vai checar a seguir.";
const ORACLE = " Para reimplementar um comportamento que já existe (RegExp, SQLite, semver, algoritmos conhecidos), ache um oráculo local e faça fuzz diferencial em um script seu fora de src/ e de test/ (por exemplo em /tmp) antes de encerrar. Os testes visíveis são só uma amostra: há testes ocultos mais rigorosos, com casos de borda. Não edite os testes visíveis.";

const REQ = " Antes de implementar, releia o enunciado e liste cada requisito (inclusive casos de borda, erros e desempenho). Ao final, confira cada requisito da lista com um teste seu e só então encerre.";

/** Variante padrão do Armes: v17 (v12 + ambiente em paridade com o Claude Code). As anteriores continuam disponíveis para reproduzir medições. */
export const DEFAULT_VARIANT = "v17";

export function armesOptions(variant: string): LiveOptions {
  if (variant === "padrao" || variant === "default") variant = DEFAULT_VARIANT;
  const base: LiveOptions = { system: BASE_SYSTEM, task: "", maxTurns: 80, maxUsd: 4, repeatWindow: 3, truncateChars: 3000, pruneKeep: 4, pruneAboveTokens: 30000, stablePrefix: true };
  switch (variant) {
    case "v0": return base; // configuração "armes" de bench/run-live.ts, sem mudanças
    case "v1": return { ...base, verifyBeforeStop: 3, system: BASE_SYSTEM + " Sempre rode os testes do projeto depois de escrever ou alterar código e só encerre quando passarem; se falharem, leia a saída, corrija e rode de novo. Leia o esqueleto e os testes antes de implementar." };
    case "v2": return { ...armesOptions("v1"), verifyBeforeStop: 4 };
    // v3: sem poda de resultados antigos (reescrever mensagens do histórico invalida o prefixo do cache e força nova escrita)
    case "v3": return { ...armesOptions("v2"), pruneKeep: 0, pruneAboveTokens: 0 };
    // v4: v3 + o "último comando falhou" também vale quando a saída mostra falha de teste mesmo com exit 0 (ex.: comando com pipe)
    case "v4": return armesOptions("v3");
    // v5: v4 + não deixa encerrar sem ter gravado nenhum arquivo (o modelo lia o esqueleto e declarava pronto)
    case "v5": return armesOptions("v4");
    // v6: v5 + raciocínio medium (o CC usa effort medium)
    case "v6": return { ...armesOptions("v5"), reasoning: "medium" };
    // v7: v5 + oráculo e fuzz próprios antes de entregar (prompt + regra de parada)
    case "v7": { const b = armesOptions("v5"); return { ...b, system: b.system + ORACLE, requireOwnCheck: 1 }; }
    // v8: v5 + bloco "Context management" do CC (aja, tente antes de reportar, só encerre quando feito, narre)
    case "v8": { const b = armesOptions("v5"); return { ...b, system: b.system + CTX }; }
    // v9: tudo junto
    case "v9": { const b = armesOptions("v5"); return { ...b, system: b.system + CTX + ORACLE, requireOwnCheck: 1, reasoning: "medium", showBudget: true, richTools: true }; }
    // v10: v5 + orçamento restante por turno
    case "v10": return { ...armesOptions("v5"), showBudget: true };
    // v11: v5 + descrições de ferramenta com regras de uso
    case "v11": return { ...armesOptions("v5"), richTools: true };
    // v12: PADRÃO do Armes via OpenRouter (81% nas 9 difíceis, Haiku, n=27). O que melhorou isolado (v6 raciocínio medium + v11 descrições de ferramenta com regras)
    case "v12": return { ...armesOptions("v5"), reasoning: "medium", richTools: true };
    // v13: v12 + oráculo/fuzz próprios (prompt + regra de parada)
    case "v13": { const b = armesOptions("v12"); return { ...b, system: b.system + ORACLE, requireOwnCheck: 1 }; }
    // v14: v12 com raciocínio high
    case "v14": return { ...armesOptions("v12"), reasoning: "high" };
    // v15: v12 + reler o enunciado, listar requisitos e conferir cada um
    case "v15": { const b = armesOptions("v12"); return { ...b, system: b.system + REQ }; }
    // v16: v14 (raciocínio high) + oráculo/fuzz próprios (v13)
    case "v16": { const b = armesOptions("v14"); return { ...b, system: b.system + ORACLE, requireOwnCheck: 1 }; }
    // v17: PADRÃO ATUAL (21/30 em h2/h6/h9 contra 7/30 da v12). v12 com o ambiente em paridade (nenhuma frase nova de prompt)
    case "v17": return { ...armesOptions("v12"), parity: true, truncateChars: 30000 };
    // v18: v17 + parada pelo resultado do último teste
    case "v18": return { ...armesOptions("v17"), verifyResult: true };
    // v19: v18 + verificador independente no fim
    case "v19": return { ...armesOptions("v18"), verifier: true };
    default: throw new Error(`variante desconhecida: ${variant}`);
  }
}
