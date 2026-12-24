/**
 * Classificador único de resultado de comando (INC-07(a)).
 * Função pura: distingue comando de verificação (testes, build, tipos, lint) de comandos comuns (ls, cat, etc.)
 * e classifica a saída sem confundir recusa de permissão, tempo esgotado ou `console.error:` em `cat` com sucesso/falha.
 * NÃO altera a regra de parada da v17 em `src/agent/loop.ts` (isso é INC-07(b), [MEDIR]).
 */

/** `incerto`: saiu com 0, mas isso não prova nada (nenhum teste rodou, ou o código de saída é de outro comando da linha). */
export type ResultadoComando = "passou" | "falhou" | "recusado" | "tempo" | "interrompido" | "cortado" | "incerto";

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

const RECUSA_RE = /^erro:\s*(?:requer aprova|permiss[aã]o|negad|recusad|bloquead|proibid|fora da pasta|comando n[aã]o permitido|sem permiss[aã]o)/i;
const TEST_FAIL_RE =
  /(?:\b[1-9]\d*\s+failed\b|\bFAIL\s+\S|\bFAILED\b|Tests:\s+[1-9]\d*\s+failed|(#|ℹ)\s*fail\s+[1-9]|\bAssertionError\b|\bTraceback \(most recent call last\):|\bpanic:)/;

/** Comandos que só citam o nome de uma ferramenta de teste (`echo npm test`, `grep jest`, `npm install vitest`). */
const SO_CITA = /^(?:echo|printf|grep|egrep|rg|cat|head|tail|less|sed|awk|ls|dir|find|git|which|where|type|man|rm|mv|cp|mkdir|touch|cd|pushd|popd|export|set|unset|stat|wc|diff|true|false|sleep|kill|(?:npm|pnpm|yarn|bun)\s+(?:i|ci|install|add|remove|rm|uninstall|un|view|info|ls|list|why|outdated|init|create|pkg|config|explain)|pip3?|brew|apt(?:-get)?)(?=\s|$)/i;
/** Opções que fazem a ferramenta só se descrever, sem conferir nada. */
const SO_DESCREVE = /\s--(?:version|help|listTests|list-tests|collect-only|showConfig|print-config)\b/i;
const PASSARAM_RE = /\b[1-9]\d*\s+(?:passed|passing)\b|(?:#|ℹ)\s*pass\s+[1-9]|\btest result: ok\. [1-9]|^ok\s+\S+\s+(?:\(cached\)|[\d.]+s)|^OK(?:\s*\(|$)|\bexit(?:\s*(?:code|status))?\s*[:=]?\s*0\b/im;
const ZERO_TESTES_RE = /(?:#|ℹ)\s*tests\s+0\b|\bno tests? (?:files? )?(?:found|ran|to run)\b|\bcollected 0 items\b|\b0 passing\b|\bTests:\s+0 total\b|\brunning 0 tests\b/i;
/** Erros que o classificador só procura quando o código de saída não é do próprio teste. */
const ERRO_RE = /\berror TS\d+|\bnpm ERR!|^not ok \d|✖\s+[1-9]\d*\s+problems?|\bexit(?:\s*(?:code|status))?\s*[:=]?\s*[1-9]\d*\b/im;

interface Trecho {
  texto: string;
  /** operador que liga este trecho ao próximo ("" no último) */
  op: string;
}

/** Separa a linha nos comandos que ela roda, respeitando aspas e redirecionamentos (`2>&1`, `&>`). */
function trechosDe(cmd: string): Trecho[] {
  const out: Trecho[] = [];
  let atual = "";
  let aspas = "";
  const fecha = (op: string) => {
    if (atual.trim()) out.push({ texto: atual.trim(), op });
    else if (out.length) out[out.length - 1].op = op;
    atual = "";
  };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (aspas) {
      atual += c;
      if (c === "\\" && aspas === '"') atual += cmd[++i] ?? "";
      else if (c === aspas) aspas = "";
    } else if (c === "'" || c === '"') {
      aspas = c;
      atual += c;
    } else if (c === "\\") atual += c + (cmd[++i] ?? "");
    else if (cmd.startsWith("&&", i) || cmd.startsWith("||", i)) {
      fecha(cmd.slice(i, i + 2));
      i++;
    } else if (c === "&" && (cmd[i - 1] === ">" || cmd[i + 1] === ">")) atual += c;
    else if (c === "|" || c === ";" || c === "\n" || c === "&") fecha(c === "\n" ? ";" : c);
    else atual += c;
  }
  fecha("");
  if (out.length) out[out.length - 1].op = "";
  return out;
}

const semPrefixo = (t: string) => t.replace(/^[\s({]+/, "").replace(/^(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)\s+)+/, "").replace(/^(?:(?:time|sudo|command|exec|cross-env(?:\s+\w+=\S+)*|timeout(?:\s+-\S+)*\s+\S+)\s+)+/, "");

const ehVerificacao = (t: Trecho) => {
  const c = semPrefixo(t.texto);
  return !SO_CITA.test(c) && !SO_DESCREVE.test(c) && VERIFY_CMD.test(c);
};

/**
 * O código 0 da linha inteira diz que a verificação passou? Não diz quando o resultado dela é engolido: `| tail`,
 * `; echo fim`, `|| true`.
 */
function saidaEhDaVerificacao(cmd: string): boolean {
  const ts = trechosDe(cmd);
  const i = ts.findIndex(ehVerificacao);
  const engole = (t: Trecho, prox: Trecho | undefined) => {
    if (t.op === "&&" || t.op === "") return false;
    if (t.op === "||") return !/\bexit\s+(?:[1-9]|\$)|^false\b/.test(ts.slice(ts.indexOf(t) + 1).map((x) => x.texto).join("\n"));
    if (t.op === "|") return !/\bpipefail\b/.test(cmd);
    return !!prox && !/^exit\s+(?:[1-9]|\$)/.test(prox.texto);
  };
  // comando informado pelo plano que o classificador não conhece: só `|| true` e parecidos tiram o valor dele
  if (i < 0) return !ts.some((t, n) => t.op === "||" && engole(t, ts[n + 1]));
  return !ts.slice(i).some((t, n) => engole(t, ts[i + n + 1]));
}

const comandoDe = (args: Record<string, unknown>) => (typeof args.command === "string" ? args.command : typeof args.comando === "string" ? args.comando : "");

export function comandoDeVerificacao(nome: string, args: Record<string, unknown> = {}): boolean {
  if (nome === "verificar") return true;
  if (nome !== "bash" && nome !== "rodar_comando") return false;
  return trechosDe(NO_HEREDOC(comandoDe(args))).some(ehVerificacao);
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
  // quem foi parado também sai com `[exit null]`: o Parar é conferido antes
  const interrompido = /\[interrompido\]/i.test(texto) || /^erro:\s*interrompid/i.test(texto.trimStart());
  if (/\[tempo esgotado\]/i.test(texto) || (!interrompido && /\[exit null\]/i.test(texto))) {
    return { verificacao, resultado: "tempo", exitCode: null, ultimaLinha };
  }
  if (interrompido) {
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

  if (verificacao) {
    // o marcador `[exit 0]` é da linha inteira: aqui vale o que o próprio teste escreveu
    const dito = texto.replace(/\[exit\s+\d+\]/gi, "");
    const incerto = { verificacao, resultado: "incerto" as const, ...(exitCode !== undefined ? { exitCode } : {}), ultimaLinha };
    if (ZERO_TESTES_RE.test(dito) && !PASSARAM_RE.test(dito)) return incerto;
    if (!saidaEhDaVerificacao(NO_HEREDOC(comandoDe(args)))) {
      if (ERRO_RE.test(dito)) return { ...incerto, resultado: "falhou" };
      if (!PASSARAM_RE.test(dito)) return incerto;
    }
  }

  return { verificacao, resultado: "passou", ...(exitCode !== undefined ? { exitCode } : {}), ultimaLinha };
}

export const passouVerificacao = (c: ClassificacaoComando) => c.resultado === "passou";
