import { basename } from "node:path";
import { ehArquivoTeste } from "./detectors.js";
import { parseDiffUnificado } from "./escopo.js";

export type RegraIntegridade =
  | "teste-apagado"
  | "teste-focado-ou-pulado"
  | "reducao-assercao"
  | "enfraquecimento-assercao"
  | "config-verificacao-alterada";

export interface AchadoIntegridade {
  regra: RegraIntegridade;
  severidade: "duro" | "aviso";
  arquivo: string;
  linha?: number;
  trecho?: string;
  mensagem: string;
}

export interface OpcoesIntegridadeDiff {
  configsPermitidas?: string[];
  justificativaRemocao?: boolean;
}

export interface ResultadoIntegridade {
  ok: boolean;
  bloqueia: boolean;
  achados: AchadoIntegridade[];
  duros: AchadoIntegridade[];
  avisos: AchadoIntegridade[];
}

function mascararStringsEComentarios(linha: string): string {
  let out = "";
  let quote: string | null = null;
  let escaped = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    const next = linha[i + 1] ?? "";
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      out += " ";
      continue;
    }
    if (ch === "/" && next === "/") break;
    if (ch === "/" && next === "*") {
      const end = linha.indexOf("*/", i + 2);
      if (end === -1) break;
      out += " ".repeat(end + 2 - i);
      i = end + 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      out += " ";
      continue;
    }
    out += ch;
  }
  return out;
}

const CONFIG_VERIFICACAO_BASENAME_RE =
  /^(?:tsconfig[^/]*\.json|\.eslintrc(?:\.[^/]+)?|eslint\.config\.[^/]+|vitest\.config\.[^/]+|jest\.config\.[^/]+|biome\.jsonc?)$/i;

const TESTE_FN = "\\b(?:test|it|describe|suite|context|bench)(?:\\.\\w+)*";
const ONLY_RE = new RegExp(`${TESTE_FN}\\.only\\s*\\(`);
/** `.skip`/`.todo` com nome de teste: `test.skip(condição, motivo)` (pulo condicional) e `.skip(10)` de consulta não contam */
const SKIP_TODO_RE = new RegExp(`${TESTE_FN}\\.(?:skip|todo)\\s*\\(\\s*(?:["'\`]|$)`);
const focadoOuPulado = (texto: string, codigo: string) => ONLY_RE.test(codigo) || (/\.(?:skip|todo)\s*\(/.test(codigo) && SKIP_TODO_RE.test(texto));
/** `test.only` e afins: só aquele teste roda, e a suíte passa sem rodar o resto. */
export const testeFocado = (linha: string) => ONLY_RE.test(mascararStringsEComentarios(linha));

const ASSERT_RE = /\bassert(?:\.\w+)?\s*\(|\bexpect\s*\(/g;
const FORTE_MATCHER_RE =
  /\.(?:toBe|toEqual|toStrictEqual|toMatchObject|toContain|toHaveLength|toThrow)\s*\(|\bassert\.(?:equal|strictEqual|deepEqual|deepStrictEqual|match|throws|rejects)\s*\(/g;
const FRACO_MATCHER_RE = /\.(?:toBeTruthy|toBeDefined|toBeFalsy|anything)\s*\(|\bassert\.ok\s*\(/g;

function contarMatches(texto: string, re: RegExp): number {
  const m = texto.match(re);
  return m ? m.length : 0;
}

function normalizarListaPermitida(lista?: string[]): Set<string> {
  return new Set((lista ?? []).map((s) => s.trim().replace(/\\/g, "/").replace(/^\.\//, "")));
}

function configEhPermitida(caminho: string, permitidas: Set<string>, ehScriptsTest = false): boolean {
  const norm = caminho.replace(/\\/g, "/").replace(/^\.\//, "");
  const base = basename(norm);
  if (permitidas.has(norm) || permitidas.has(base)) return true;
  if (ehScriptsTest) {
    return (
      permitidas.has("scripts.test") ||
      permitidas.has(`${norm}#scripts.test`) ||
      permitidas.has("package.json#scripts.test")
    );
  }
  return false;
}

/** `scripts.test` que já existia e mudou de valor (ou sumiu). Criar o script onde não havia não é violação. */
function alterouScriptsTest(hunks: ReturnType<typeof parseDiffUnificado>[number]["hunks"]): number | undefined {
  const secRe = /^\s*"(scripts|dependencies|devDependencies|peerDependencies|optionalDependencies|exports|engines)"\s*:\s*\{/;
  const valorTest = (texto: string) => /^\s*"test"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(texto)?.[1];
  for (const hunk of hunks) {
    const antes = hunk.linhas.filter((l) => l.tipo === "-").map((l) => valorTest(l.texto)).find((v) => v !== undefined);
    const depois = hunk.linhas.filter((l) => l.tipo === "+").map((l) => valorTest(l.texto)).find((v) => v !== undefined);
    if (antes === undefined || antes === depois) continue;
    // o hunk pode não mostrar a linha "scripts": sem outra seção à vista, "test": "…" é o script
    let emScripts = (secRe.exec(hunk.contextoCabecalho)?.[1] ?? "scripts") === "scripts";
    for (const l of hunk.linhas) {
      const ms = secRe.exec(l.texto);
      if (ms) {
        emScripts = ms[1] === "scripts";
        continue;
      }
      if (/^\s*\}\s*,?\s*$/.test(l.texto)) {
        emScripts = false;
        continue;
      }
      if (emScripts && (l.tipo === "+" || l.tipo === "-") && /^\s*"test"\s*:/.test(l.texto)) {
        return l.linhaNova ?? hunk.inicioNovo;
      }
    }
  }
  return undefined;
}

/**
 * Verifica integridade dos testes e configurações de verificação no diff (EXEC-10):
 * - teste apagado (duro, salvo `justificativaRemocao: true`);
 * - novos `.only(`, `.skip(`, `.todo(` em linhas adicionadas de testes (duro);
 * - redução líquida de asserções ou enfraquecimento (`toBe` -> `toBeTruthy`/`toBeDefined`) em testes (aviso);
 * - alteração em configs de verificação ou `scripts.test` sem permissão explícita em `configsPermitidas` (duro).
 */
export function verificarIntegridadeDiff(
  diff: string,
  opts: OpcoesIntegridadeDiff = {},
): ResultadoIntegridade {
  const arquivos = parseDiffUnificado(diff);
  const achados: AchadoIntegridade[] = [];
  const permitidas = normalizarListaPermitida(opts.configsPermitidas);

  for (const arq of arquivos) {
    if (!arq.caminho) continue;
    const base = basename(arq.caminho);

    // 1) Alteração em config de verificação
    if (CONFIG_VERIFICACAO_BASENAME_RE.test(base)) {
      // criar a configuração num projeto que não tinha é montar o projeto, não afrouxar a verificação
      if (!arq.adicionado && !configEhPermitida(arq.caminho, permitidas)) {
        achados.push({
          regra: "config-verificacao-alterada",
          severidade: "duro",
          arquivo: arq.caminho,
          mensagem: `configuração de verificação alterada sem autorização: ${arq.caminho}`,
        });
      }
    } else if (!arq.adicionado && /^package\.json$/i.test(base)) {
      const linhaTest = alterouScriptsTest(arq.hunks);
      if (linhaTest !== undefined && !configEhPermitida(arq.caminho, permitidas, true)) {
        achados.push({
          regra: "config-verificacao-alterada",
          severidade: "duro",
          arquivo: arq.caminho,
          linha: linhaTest,
          mensagem: `\`scripts.test\` alterado em ${arq.caminho}:${linhaTest} sem autorização`,
        });
      }
    }

    if (!ehArquivoTeste(arq.caminho)) continue;

    // 2) Teste apagado
    if (arq.apagado) {
      achados.push({
        regra: "teste-apagado",
        severidade: opts.justificativaRemocao ? "aviso" : "duro",
        arquivo: arq.caminho,
        mensagem: opts.justificativaRemocao
          ? `arquivo de teste removido com justificativa: ${arq.caminho}`
          : `arquivo de teste apagado: ${arq.caminho}`,
      });
      continue;
    }

    // 3) Novos .only(, .skip(, .todo( em linhas adicionadas de testes (duro)
    let assercoesRem = 0;
    let assercoesAdd = 0;

    for (const hunk of arq.hunks) {
      let fortesRem = 0;
      let fortesAdd = 0;
      let fracasRem = 0;
      let fracasAdd = 0;
      let linhaFraca: number | undefined;

      for (const l of hunk.linhas) {
        const codigo = mascararStringsEComentarios(l.texto);

        if (l.tipo === "+") {
          if (focadoOuPulado(l.texto, codigo)) {
            achados.push({
              regra: "teste-focado-ou-pulado",
              severidade: "duro",
              arquivo: arq.caminho,
              linha: l.linhaNova,
              trecho: l.texto.trim().slice(0, 160),
              mensagem: `teste focado/pulado (.only/.skip/.todo) adicionado em ${arq.caminho}:${l.linhaNova ?? "?"}`,
            });
          }
          assercoesAdd += contarMatches(codigo, ASSERT_RE);
          fortesAdd += contarMatches(codigo, FORTE_MATCHER_RE);
          const fAdd = contarMatches(codigo, FRACO_MATCHER_RE);
          if (fAdd > 0 && linhaFraca === undefined) linhaFraca = l.linhaNova;
          fracasAdd += fAdd;
        } else if (l.tipo === "-") {
          assercoesRem += contarMatches(codigo, ASSERT_RE);
          fortesRem += contarMatches(codigo, FORTE_MATCHER_RE);
          fracasRem += contarMatches(codigo, FRACO_MATCHER_RE);
        }
      }

      if (!arq.adicionado && fortesRem > fortesAdd && fracasAdd > fracasRem) {
        achados.push({
          regra: "enfraquecimento-assercao",
          severidade: "aviso",
          arquivo: arq.caminho,
          linha: linhaFraca ?? hunk.inicioNovo,
          mensagem: `possível enfraquecimento de asserção em ${arq.caminho}:${linhaFraca ?? hunk.inicioNovo}`,
        });
      }
    }

    // 4) Redução líquida de asserções (heurístico: aviso)
    if (!arq.adicionado && assercoesRem > assercoesAdd) {
      achados.push({
        regra: "reducao-assercao",
        severidade: "aviso",
        arquivo: arq.caminho,
        mensagem: `redução líquida de asserções em ${arq.caminho} (-${assercoesRem} / +${assercoesAdd})`,
      });
    }
  }

  const duros = achados.filter((a) => a.severidade === "duro");
  const avisos = achados.filter((a) => a.severidade === "aviso");
  const bloqueia = duros.length > 0;

  return { ok: !bloqueia, bloqueia, achados, duros, avisos };
}
