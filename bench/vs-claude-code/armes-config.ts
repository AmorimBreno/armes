import type { LiveOptions } from "../../src/agent/live.js";

/** Configurações do Armes avaliadas na comparação. Cada rodada de correção cria uma variante nova (v1, v2...) sem apagar a anterior. */
const BASE_SYSTEM = "Você é um engenheiro de software experiente trabalhando de forma autônoma no diretório atual. Use as ferramentas para ler, escrever e testar código. Não faça perguntas: entregue a solução completa.";

export function armesOptions(variant: string): LiveOptions {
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
    default: throw new Error(`variante desconhecida: ${variant}`);
  }
}
