import { ehArquivoTeste } from "./detectors.js";
import { parseDiffUnificado, type LinhaDiff } from "./escopo.js";
import type { Verifier } from "./verifier.js";

export type SeveridadeSlop = "duro" | "aviso";

export type RegraSlop =
  | "catch-vazio"
  | "as-any"
  | "as-unknown-as"
  | "ts-ignore"
  | "todo-fixme"
  | "console-log"
  | "bloco-comentado"
  | "handler-vazio"
  | "href-hash"
  | "rota-literal"
  | "async-sem-await";

export interface AchadoSlop {
  arquivo: string;
  linha: number;
  regra: RegraSlop;
  severidade: SeveridadeSlop;
  trecho: string;
  mensagem: string;
}

const CODE_EXT_RE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/i;
const MARKUP_OR_CODE_EXT_RE = /\.(?:[cm]?[jt]sx?|vue|svelte|html?)$/i;
const SRC_PATH_RE = /(?:^|\/)src\//i;

function ehCodigoSrc(caminho: string): boolean {
  return SRC_PATH_RE.test(caminho) && CODE_EXT_RE.test(caminho) && !ehArquivoTeste(caminho);
}

function ehArquivoCodigo(caminho: string): boolean {
  return MARKUP_OR_CODE_EXT_RE.test(caminho) && !ehArquivoTeste(caminho);
}

/** Remove strings e comentários de uma linha para casar tokens reais de código sem falso positivo. */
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

/** Remove comentários preservando strings (para checar `href="#"`, `throw new Error("not implemented")`, rotas). */
function removerComentarios(texto: string): string {
  let out = "";
  let quote: string | null = null;
  let escaped = false;
  let emBloco = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    const next = texto[i + 1] ?? "";
    if (emBloco) {
      if (ch === "*" && next === "/") {
        emBloco = false;
        i++;
      } else if (ch === "\n") {
        out += "\n";
      }
      continue;
    }
    if (quote) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < texto.length && texto[i] !== "\n") i++;
      if (i < texto.length) out += "\n";
      continue;
    }
    if (ch === "/" && next === "*") {
      emBloco = true;
      i++;
      continue;
    }
    out += ch;
  }
  return out;
}

/** Agrupa linhas `+` contíguas dentro de um hunk para análises multilinha (catch vazio, blocos comentados, rotas). */
function agruparBlocosAdicionados(linhas: LinhaDiff[]): { linha: number; texto: string }[][] {
  const blocos: { linha: number; texto: string }[][] = [];
  let atual: { linha: number; texto: string }[] = [];
  for (const l of linhas) {
    if (l.tipo === "+" && l.linhaNova !== undefined) {
      atual.push({ linha: l.linhaNova, texto: l.texto });
    } else if (atual.length > 0) {
      blocos.push(atual);
      atual = [];
    }
  }
  if (atual.length > 0) blocos.push(atual);
  return blocos;
}

const CODE_COMMENT_RE =
  /^\s*(?:const|let|var|function|async\s+function|return|import|export|if\s*\(|else\b|for\s*\(|while\s*\(|switch\s*\(|case\s+|try\s*\{|catch\s*\(|throw\s+|class\s+|interface\s+|type\s+\w+\s*=|await\s+)|;\s*$|=>|\{\s*$|\}\s*$|===|!==|\b\w+\.\w+\s*\(|^\s*<\/?[A-Z]\w*|\b\w+\s*\([^)]*\)\s*;?$/;

function pareceLinhaCodigoComentado(texto: string): boolean {
  const m = /^\s*\/\/(.*)$/.exec(texto);
  if (!m) return false;
  const body = m[1].trim();
  if (!body || body.startsWith("@") || body.startsWith("---")) return false;
  return CODE_COMMENT_RE.test(body);
}

const ROUTE_START_RE =
  /\b(?:app|router|server|route|fastify|hono|api)\s*\.\s*(?:get|post|put|patch|delete)\s*\(\s*["'`]([^"'`]+)["'`]/i;
const NEXT_ROUTE_RE = /\bexport\s+(?:async\s+)?function\s+(?:GET|POST|PUT|PATCH|DELETE)\s*\(/;
const HEALTH_ROUTE_RE = /^\/(?:api\/)?(?:health|healthz|ready|readyz|live|ping)\b/i;
const LITERAL_SEND_RE =
  /(?:\b(?:res|reply|c)\s*\.(?:\s*status\s*\([^)]*\)\s*\.)?\s*(?:json|send)\s*\(\s*(?:[\[{'"`]|true\b|false\b|\d)|\b(?:Response|NextResponse)\.json\s*\(\s*(?:[\[{'"`]|true\b|false\b|\d)|\breturn\s+(?:[\[{'"`]|true\b|false\b|\d))/;
const DATA_OR_PARAM_ACCESS_RE =
  /\b(?:req|request|ctx|c)\s*\.\s*(?:params|query|body|headers|cookies|user|session|json|text|req|param|formData|url)\b|\bawait\b|\b(?:db|pool|store|repo|repository|service|prisma|knex|client|cache|fs|fsp|readFile|fetch|process\.env)\b/;

function detectarCatchVazioNoBloco(
  arquivo: string,
  bloco: { linha: number; texto: string }[],
  achados: AchadoSlop[],
): void {
  const unido = bloco.map((b) => b.texto).join("\n");
  const semComent = removerComentarios(unido);
  // Substitui conteúdo de strings mantendo quebras de linha para calcular a linha correta.
  let limpo = "";
  let quote: string | null = null;
  let escaped = false;
  for (let i = 0; i < semComent.length; i++) {
    const ch = semComent[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      limpo += ch === "\n" ? "\n" : " ";
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      limpo += " ";
      continue;
    }
    limpo += ch;
  }

  const catchRe = /\bcatch\b(?:\s*\([^)]*\))?\s*\{([\s;]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = catchRe.exec(limpo)) !== null) {
    const lineIdx = limpo.slice(0, m.index).split("\n").length - 1;
    const item = bloco[lineIdx] ?? bloco[0];
    // catch vazio com o motivo escrito num comentário é decisão explícita, não erro engolido sem aviso
    const fim = lineIdx + m[0].split("\n").length;
    const original = bloco.slice(lineIdx, fim).map((b) => b.texto).join("\n");
    if (/\bcatch\b(?:\s*\([^)]*\))?\s*\{\s*(?:\/\/\s*\S|\/\*[\s*]*[^\s*/])/.test(original.slice(Math.max(0, original.search(/\bcatch\b/))))) continue;
    achados.push({
      arquivo,
      linha: item.linha,
      regra: "catch-vazio",
      severidade: "duro",
      trecho: item.texto.trim().slice(0, 160),
      mensagem: `bloco catch vazio/mudo em ${arquivo}:${item.linha}`,
    });
  }
}

function detectarRotasLiteraisNoBloco(
  arquivo: string,
  bloco: { linha: number; texto: string }[],
  achados: AchadoSlop[],
): void {
  for (let i = 0; i < bloco.length; i++) {
    const semComentLinha = removerComentarios(bloco[i].texto);
    const mRoute = ROUTE_START_RE.exec(semComentLinha);
    const ehNext = !mRoute && NEXT_ROUTE_RE.test(semComentLinha);
    if (!mRoute && !ehNext) continue;
    if (mRoute && HEALTH_ROUTE_RE.test(mRoute[1])) continue;

    // Coleta linhas do handler até fechar parênteses/chaves ou até 12 linhas do bloco
    let trechoBruto = "";
    let depth = 0;
    let abriu = false;
    for (let j = i; j < Math.min(bloco.length, i + 12); j++) {
      const l = removerComentarios(bloco[j].texto);
      trechoBruto += (trechoBruto ? "\n" : "") + l;
      for (const ch of l) {
        if (ch === "{" || ch === "(") {
          depth++;
          abriu = true;
        } else if (ch === "}" || ch === ")") {
          depth--;
        }
      }
      if (abriu && depth <= 0) break;
    }

    const corpo = mRoute ? trechoBruto.slice(trechoBruto.indexOf(mRoute[0]) + mRoute[0].length) : trechoBruto;
    if (!LITERAL_SEND_RE.test(corpo)) continue;
    if (DATA_OR_PARAM_ACCESS_RE.test(corpo)) continue;

    // Ignora se chama outra função de negócio além de res/reply/c/Response/JSON.stringify
    const corpoSemChamadasResposta = corpo
      .replace(/\b(?:res|reply|c)\s*\.\s*(?:status|json|send|end|type|header)\s*\(/g, "")
      .replace(/\b(?:Response|NextResponse)\s*\.\s*json\s*\(/g, "")
      .replace(/\bJSON\s*\.\s*stringify\s*\(/g, "")
      .replace(/\b(?:function|GET|POST|PUT|PATCH|DELETE)\s*\(/g, "")
      .replace(/\([^)]*\)\s*=>/g, "");
    if (/\b[a-zA-Z_$][\w$]*\s*\(/.test(corpoSemChamadasResposta)) continue;

    achados.push({
      arquivo,
      linha: bloco[i].linha,
      regra: "rota-literal",
      severidade: "aviso",
      trecho: bloco[i].texto.trim().slice(0, 160),
      mensagem: `rota devolve literal fixo sem acesso a dados ou parâmetros em ${arquivo}:${bloco[i].linha}`,
    });
  }
}

const OBVIOUS_ASYNC_CALL_RE =
  /(?:^|[;{}])\s*(?:fetch\s*\(|axios\s*\.\s*(?:get|post|put|patch|delete|request)\s*\(|(?:fs\.promises|fsp)\s*\.\s*\w+\s*\(|[a-zA-Z_$][\w$]*Async\s*\()/;

/**
 * Detecta slop/atalhos SOMENTE em linhas adicionadas (`+`) de hunks de um diff unificado (VERI-10).
 */
export function detectarSlopNoDiff(diff: string): AchadoSlop[] {
  const arquivos = parseDiffUnificado(diff);
  const achados: AchadoSlop[] = [];

  for (const arq of arquivos) {
    if (arq.apagado || arq.binario || !arq.caminho) continue;
    const emSrc = ehCodigoSrc(arq.caminho);
    const emCodigo = ehArquivoCodigo(arq.caminho);
    if (!emSrc && !emCodigo) continue;

    // Descobre nomes de funções declaradas `async function nome(` nas linhas adicionadas deste arquivo
    const funcoesAsyncLocais = new Set<string>();
    for (const hunk of arq.hunks) {
      for (const l of hunk.linhas) {
        if (l.tipo !== "+") continue;
        const mFn = /\basync\s+function\s+([a-zA-Z_$][\w$]*)\s*\(/.exec(l.texto);
        if (mFn) funcoesAsyncLocais.add(mFn[1]);
      }
    }

    for (const hunk of arq.hunks) {
      const blocos = agruparBlocosAdicionados(hunk.linhas);

      for (const bloco of blocos) {
        if (emSrc) detectarCatchVazioNoBloco(arq.caminho, bloco, achados);
        detectarRotasLiteraisNoBloco(arq.caminho, bloco, achados);

        // Bloco comentado com >= 3 linhas consecutivas de código comentado
        let seqComent = 0;
        let inicioComent: { linha: number; texto: string } | null = null;
        const flushComent = () => {
          if (seqComent >= 3 && inicioComent) {
            achados.push({
              arquivo: arq.caminho,
              linha: inicioComent.linha,
              regra: "bloco-comentado",
              severidade: "aviso",
              trecho: inicioComent.texto.trim().slice(0, 160),
              mensagem: `bloco com ${seqComent} linhas consecutivas de código comentado em ${arq.caminho}:${inicioComent.linha}`,
            });
          }
          seqComent = 0;
          inicioComent = null;
        };

        for (let idx = 0; idx < bloco.length; idx++) {
          const { linha, texto } = bloco[idx];
          const proxTexto = idx + 1 < bloco.length ? bloco[idx + 1].texto : "";

          if (pareceLinhaCodigoComentado(texto)) {
            if (seqComent === 0) inicioComent = { linha, texto };
            seqComent++;
          } else {
            flushComent();
          }

          const codigo = mascararStringsEComentarios(texto);
          const semComent = removerComentarios(texto);

          // --- Regras DURO (somente código em src/, fora de test/ e *.test.*) ---
          if (emSrc) {
            if (/\bas\s+any\b/.test(codigo)) {
              achados.push({
                arquivo: arq.caminho,
                linha,
                regra: "as-any",
                severidade: "duro",
                trecho: texto.trim().slice(0, 160),
                mensagem: `uso de \`as any\` em ${arq.caminho}:${linha}`,
              });
            }
            if (/\bas\s+unknown\s+as\b/.test(codigo)) {
              achados.push({
                arquivo: arq.caminho,
                linha,
                regra: "as-unknown-as",
                severidade: "duro",
                trecho: texto.trim().slice(0, 160),
                mensagem: `cast duplo \`as unknown as\` em ${arq.caminho}:${linha}`,
              });
            }
            if (/(?:\/\/|\/\*)\s*@ts-(?:ignore|nocheck)\b/.test(texto)) {
              achados.push({
                arquivo: arq.caminho,
                linha,
                regra: "ts-ignore",
                severidade: "duro",
                trecho: texto.trim().slice(0, 160),
                mensagem: `supressão de tipos (@ts-ignore/@ts-nocheck) em ${arq.caminho}:${linha}`,
              });
            }
            if (/\bconsole\.log\s*\(/.test(codigo)) {
              achados.push({
                arquivo: arq.caminho,
                linha,
                regra: "console-log",
                severidade: "aviso",
                trecho: texto.trim().slice(0, 160),
                mensagem: `\`console.log\` adicionado em ${arq.caminho}:${linha}`,
              });
            }
          }

          // --- Regras AVISO ---
          if (
            /(?:\/\/|\/\*)\s*(?:TODO\b|FIXME\b|todo\s*:|fixme\s*:)/.test(texto) ||
            /(?:\/\/|\/\*).*\bnot\s+implemented\b/i.test(texto) ||
            /\bthrow\s+new\s+Error\s*\(\s*["'`][^"'`]*\bnot\s+implemented\b[^"'`]*["'`]\s*\)/i.test(semComent)
          ) {
            achados.push({
              arquivo: arq.caminho,
              linha,
              regra: "todo-fixme",
              severidade: "aviso",
              trecho: texto.trim().slice(0, 160),
              mensagem: `pendência TODO/FIXME ou not implemented em ${arq.caminho}:${linha}`,
            });
          }

          if (
            /\b(?:onClick|onSubmit|onChange)\s*=\s*\{\s*(?:\([^)]*\)|\w+)\s*=>\s*(?:\{\s*(?:\/\*[\s\S]*?\*\/\s*)?\}|undefined|null)\s*\}/.test(
              semComent,
            ) ||
            /\b(?:onClick|onSubmit|onChange)\s*=\s*\{\s*function\s*\([^)]*\)\s*\{\s*\}\s*\}/.test(semComent) ||
            /\b(?:onClick|onSubmit|onChange)\s*=\s*["']\s*["']/.test(semComent)
          ) {
            achados.push({
              arquivo: arq.caminho,
              linha,
              regra: "handler-vazio",
              severidade: "aviso",
              trecho: texto.trim().slice(0, 160),
              mensagem: `handler vazio em evento de interface em ${arq.caminho}:${linha}`,
            });
          }

          if (/\bhref\s*=\s*(?:["']#["']|\{\s*["']#["']\s*\})/.test(semComent)) {
            achados.push({
              arquivo: arq.caminho,
              linha,
              regra: "href-hash",
              severidade: "aviso",
              trecho: texto.trim().slice(0, 160),
              mensagem: `link morto href="#" em ${arq.caminho}:${linha}`,
            });
          }

          // Chamada assíncrona óbvia sem await e sem void (evita falsos positivos com void, atribuição, return, .then/.catch, arrow implícita)
          const trimmedCodigo = codigo.trim();
          const temTratamentoSeguro =
            /^(?:await|void|return|throw|yield|const|let|var|export|async|function)\b/.test(trimmedCodigo) ||
            /(?:^|[^=!<>])=(?![=>])/.test(trimmedCodigo) ||
            /=>\s*(?:fetch|axios|fs\.promises|fsp|\w+Async)\b/.test(trimmedCodigo) ||
            /\.(?:then|catch|finally)\s*\(/.test(trimmedCodigo) ||
            /^\s*\.(?:then|catch|finally)\s*\(/.test(proxTexto) ||
            /\bPromise\.(?:all|allSettled|race|any)\s*\(/.test(trimmedCodigo);

          if (!temTratamentoSeguro && trimmedCodigo) {
            let bateuAsync = OBVIOUS_ASYNC_CALL_RE.test(trimmedCodigo);
            if (!bateuAsync && funcoesAsyncLocais.size > 0) {
              for (const fn of funcoesAsyncLocais) {
                const re = new RegExp(`(?:^|[;{}])\\s*${fn}\\s*\\(`);
                if (re.test(trimmedCodigo)) {
                  bateuAsync = true;
                  break;
                }
              }
            }
            if (bateuAsync) {
              achados.push({
                arquivo: arq.caminho,
                linha,
                regra: "async-sem-await",
                severidade: "aviso",
                trecho: texto.trim().slice(0, 160),
                mensagem: `chamada assíncrona sem await/void em ${arq.caminho}:${linha}`,
              });
            }
          }
        }
        flushComent();
      }
    }
  }

  return achados;
}

/** Adaptador de `detectarSlopNoDiff` compatível com a interface `Verifier` (`cost: "free"`). */
export function verificadorSlop(diff: string): Verifier {
  return {
    name: "slop",
    cost: "free",
    async verify() {
      const achados = detectarSlopNoDiff(diff);
      const duros = achados.filter((a) => a.severidade === "duro");
      const avisos = achados.filter((a) => a.severidade === "aviso");

      if (duros.length > 0) {
        return {
          ok: false,
          bloqueante: true,
          veredito: "fail",
          costUsd: 0,
          feedback: `${duros.length} achado(s) duro(s) de slop: ${duros.map((d) => d.mensagem).join("; ")}`,
          detail: { achados, duros, avisos },
        };
      }
      if (avisos.length > 0) {
        return {
          ok: false,
          bloqueante: false,
          veredito: "warn",
          costUsd: 0,
          feedback: `${avisos.length} aviso(s) de slop: ${avisos.map((a) => a.mensagem).join("; ")}`,
          detail: { achados, duros, avisos },
        };
      }
      return {
        ok: true,
        bloqueante: false,
        veredito: "pass",
        costUsd: 0,
        feedback: "sem achados de slop no diff",
        detail: { achados, duros, avisos },
      };
    },
  };
}
