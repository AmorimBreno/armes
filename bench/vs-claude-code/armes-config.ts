import type { LiveOptions } from "../../src/agent/live.js";

/** Configurações do Armes avaliadas na comparação. Cada rodada de correção cria uma variante nova (v1, v2...) sem apagar a anterior. */
const BASE_SYSTEM = "Você é um engenheiro de software experiente trabalhando de forma autônoma no diretório atual. Use as ferramentas para ler, escrever e testar código. Não faça perguntas: entregue a solução completa.";

export function armesOptions(variant: string): LiveOptions {
  const base: LiveOptions = { system: BASE_SYSTEM, task: "", maxTurns: 80, maxUsd: 4, repeatWindow: 3, truncateChars: 3000, pruneKeep: 4, pruneAboveTokens: 30000, stablePrefix: true };
  switch (variant) {
    case "v0": return base; // configuração "armes" de bench/run-live.ts, sem mudanças
    default: throw new Error(`variante desconhecida: ${variant}`);
  }
}
