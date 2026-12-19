/**
 * Classificador único de resultado de comando (INC-07(a)).
 * Função pura: distingue comando de verificação (testes, build, tipos, lint) de comandos comuns (ls, cat, etc.)
 * e classifica a saída sem confundir recusa de permissão, tempo esgotado ou `console.error:` em `cat` com sucesso/falha.
 * NÃO altera a regra de parada da v17 em `src/agent/loop.ts` (isso é INC-07(b), [MEDIR]).
 */

export type ResultadoComando = "passou" | "falhou" | "recusado" | "tempo" | "interrompido" | "cortado";

export interface ClassificacaoComando {
  /** true quando o comando é de verificação (testes, build, typecheck, lint), não leitura/inspeção (ls, cat, node script) */
  verificacao: boolean;
  resultado: ResultadoComando;
  /** código de saída extraído de `[exit N]` quando presente */
  exitCode?: number | null;
  /** última linha não vazia relevante da saída, para exibição curta */
  ultimaLinha: string;
}

const VERIFY_CMD =
  /(^|[\s;&|(])((?:npm|pnpm|yarn)\s+(?:test|t|run\s+(?:test\w*|check|typecheck|lint|build|verify))\b|npx\s+(?:jest|vitest|tsc|eslint|biome|playwright|tsx\s+--test)\b|(?:node|tsx)(?:\.exe)?\s+(?:--test\b|--check\b)|(?:vitest|jest|mocha|ava|pytest|tsc|eslint|biome)\b|python3?\s+-m\s+(?:pytest|unittest)\b|go\s+(?:test|vet|build)\b|cargo\s+(?:test|check|clippy|build)\b)/i;

const NO_HEREDOC = (c: string) => c.replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, "$3");

const RECUSA_RE = /^erro:\s*(?:permiss[aã]o|negad|recusad|bloquead|proibid|fora da pasta|comando n[aã]o permitido|sem permiss[aã]o)/i;
const TEST_FAIL_RE =
  /(?:\b[1-9]\d*\s+failed\b|\bFAIL\s+\S|\bFAILED\b|Tests:\s+[1-9]\d*\s+failed|(#|ℹ)\s*fail\s+[1-9]|\bAssertionError\b|\bTraceback \(most recent call last\):|\bpanic:)/;

export function comandoDeVerificacao(nome: string, args: Record<string, unknown> = {}): boolean {
  if (nome === "verificar") return true;
  if (nome !== "bash" && nome !== "rodar_comando") return false;
  const raw = typeof args.command === "string" ? args.command : typeof args.comando === "string" ? args.comando : "";
  if (!raw.trim()) return false;
  return VERIFY_CMD.test(NO_HEREDOC(raw));
}

export function classificarComando(
  nome: string,
  args: Record<string, unknown> = {},
  saida = "",
  opts: { forcarVerificacao?: boolean } = {},
): ClassificacaoComando {
  const texto = String(saida ?? "");
  const verificacao = opts.forcarVerificacao ?? comandoDeVerificacao(nome, args);
  const linhas = texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const ultimaLinha = (linhas[linhas.length - 1] ?? "").slice(0, 240);

  if (RECUSA_RE.test(texto.trimStart())) {
    return { verificacao, resultado: "recusado", ultimaLinha };
  }
  if (/\[tempo esgotado\]/i.test(texto) || /\[exit null\]/i.test(texto)) {
    return { verificacao, resultado: "tempo", exitCode: null, ultimaLinha };
  }
  if (/\[interrompido\]/i.test(texto)) {
    return { verificacao, resultado: "interrompido", ultimaLinha };
  }
  if (/^erro:/i.test(texto.trimStart())) {
    return { verificacao, resultado: "falhou", ultimaLinha };
  }

  const mExit = /\[exit\s+(\d+)\]/i.exec(texto);
  const exitCode = mExit ? Number(mExit[1]) : undefined;
  if (exitCode !== undefined && exitCode !== 0) {
    return { verificacao, resultado: "falhou", exitCode, ultimaLinha };
  }

  // Só interpreta padrões textuais de falha de teste quando o comando é de verificação (evita falso positivo em `cat` com `console.error:` ou `0 failed`)
  if (verificacao && TEST_FAIL_RE.test(texto)) {
    return { verificacao, resultado: "falhou", ...(exitCode !== undefined ? { exitCode } : {}), ultimaLinha };
  }

  if (/\[\d+\s+caracteres omitidos/i.test(texto) && exitCode === undefined && !verificacao) {
    return { verificacao, resultado: "cortado", ultimaLinha };
  }

  return { verificacao, resultado: "passou", ...(exitCode !== undefined ? { exitCode } : {}), ultimaLinha };
}

export const passouVerificacao = (c: ClassificacaoComando) => c.resultado === "passou";
