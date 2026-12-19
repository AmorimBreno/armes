import { extname } from "node:path";
import ts from "typescript";
import { criarMapaCodigo, EXTENSOES_CODIGO, normalizarRel } from "../../mapa/index.js";
import { ehArquivoTeste } from "./detectors.js";

export interface LinhaDiff {
  tipo: "+" | "-" | " ";
  /** Conteúdo da linha sem o prefixo (`+`/`-`/` `) e sem `\r` final. */
  texto: string;
  /** Conteúdo bruto sem o prefixo, preservando `\r` e BOM para análise de formatação. */
  bruto: string;
  linhaNova?: number;
  linhaAntiga?: number;
}

export interface HunkDiff {
  cabecalho: string;
  contextoCabecalho: string;
  inicioAntigo: number;
  inicioNovo: number;
  linhas: LinhaDiff[];
}

export interface ArquivoDiff {
  caminhoAntigo?: string;
  caminhoNovo?: string;
  caminho: string;
  adicionado: boolean;
  apagado: boolean;
  binario: boolean;
  hunks: HunkDiff[];
}

function limparCaminhoDiff(raw: string): string | undefined {
  let s = raw.trim();
  if (!s || s === "/dev/null") return undefined;
  if (s.startsWith('"') && s.endsWith('"')) s = s.slice(1, -1);
  if (s.startsWith("a/") || s.startsWith("b/")) s = s.slice(2);
  return s.replace(/\\/g, "/").replace(/^\.\//, "");
}

/** Parser compartilhado de diff unificado (`git diff` ou diffs sintéticos de teste). */
export function parseDiffUnificado(diff: string): ArquivoDiff[] {
  if (!diff) return [];
  const rawLines = diff.split("\n");
  const arquivos: ArquivoDiff[] = [];
  let cur: ArquivoDiff | null = null;
  let hunk: HunkDiff | null = null;
  let linhaAntiga = 0;
  let linhaNova = 0;
  let remAntigas = 0;
  let remNovas = 0;

  const novoArquivo = (caminho = ""): ArquivoDiff => {
    const a: ArquivoDiff = {
      caminho,
      adicionado: false,
      apagado: false,
      binario: false,
      hunks: [],
    };
    arquivos.push(a);
    cur = a;
    hunk = null;
    remAntigas = 0;
    remNovas = 0;
    return a;
  };

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const nextRaw = i + 1 < rawLines.length ? rawLines[i + 1] : "";
    const nextLine = nextRaw.endsWith("\r") ? nextRaw.slice(0, -1) : nextRaw;

    if (line.startsWith("diff --git ")) {
      const m = /^diff --git (?:"?a\/(.+?)"?)\s+(?:"?b\/(.+?)"?)$/.exec(line);
      const a = (cur = novoArquivo(m ? m[2].replace(/\\/g, "/") : ""));
      if (m) {
        a.caminhoAntigo = m[1].replace(/\\/g, "/");
        a.caminhoNovo = m[2].replace(/\\/g, "/");
      }
      continue;
    }

    const ehCabecalhoArquivoSemGit =
      line.startsWith("--- ") &&
      nextLine.startsWith("+++ ") &&
      (!hunk || (remAntigas <= 0 && remNovas <= 0) || /^--- (?:a\/|\/dev\/null)/.test(line));

    if (ehCabecalhoArquivoSemGit) {
      if (!cur || cur.hunks.length > 0) cur = novoArquivo();
      hunk = null;
      const p = limparCaminhoDiff(line.slice(4).split("\t")[0]);
      if (!p) cur.adicionado = true;
      else {
        cur.caminhoAntigo = p;
        if (!cur.caminho) cur.caminho = p;
      }
      continue;
    }

    if (!hunk && cur) {
      if (line.startsWith("deleted file mode")) {
        cur.apagado = true;
        continue;
      }
      if (line.startsWith("new file mode")) {
        cur.adicionado = true;
        continue;
      }
      if (line.startsWith("Binary files ") || line === "GIT binary patch") {
        cur.binario = true;
        continue;
      }
      if (line.startsWith("--- ")) {
        const p = limparCaminhoDiff(line.slice(4).split("\t")[0]);
        if (!p) cur.adicionado = true;
        else {
          cur.caminhoAntigo = p;
          if (!cur.caminho) cur.caminho = p;
        }
        continue;
      }
      if (line.startsWith("+++ ")) {
        const p = limparCaminhoDiff(line.slice(4).split("\t")[0]);
        if (!p) {
          cur.apagado = true;
          if (cur.caminhoAntigo) cur.caminho = cur.caminhoAntigo;
        } else {
          cur.caminhoNovo = p;
          cur.caminho = p;
        }
        continue;
      }
    }

    if (line.startsWith("@@ ")) {
      const m = /^@@\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?\s+@@(.*)$/.exec(line);
      if (m) {
        if (!cur) cur = novoArquivo();
        linhaAntiga = Number(m[1]);
        remAntigas = m[2] !== undefined ? Number(m[2]) : 1;
        linhaNova = Number(m[3]);
        remNovas = m[4] !== undefined ? Number(m[4]) : 1;
        hunk = {
          cabecalho: line,
          contextoCabecalho: m[5].trim(),
          inicioAntigo: linhaAntiga,
          inicioNovo: linhaNova,
          linhas: [],
        };
        cur!.hunks.push(hunk);
        continue;
      }
    }

    if (hunk) {
      if (line.startsWith("\\ No newline at end of file")) continue;
      if (line.startsWith("+")) {
        hunk.linhas.push({ tipo: "+", texto: line.slice(1), bruto: raw.slice(1), linhaNova });
        linhaNova++;
        if (remNovas > 0) remNovas--;
      } else if (line.startsWith("-")) {
        hunk.linhas.push({ tipo: "-", texto: line.slice(1), bruto: raw.slice(1), linhaAntiga });
        linhaAntiga++;
        if (remAntigas > 0) remAntigas--;
      } else if (line.startsWith(" ")) {
        hunk.linhas.push({
          tipo: " ",
          texto: line.slice(1),
          bruto: raw.slice(1),
          linhaAntiga,
          linhaNova,
        });
        linhaAntiga++;
        linhaNova++;
        if (remAntigas > 0) remAntigas--;
        if (remNovas > 0) remNovas--;
      } else if (line === "" && i < rawLines.length - 1 && (remAntigas > 0 || remNovas > 0)) {
        hunk.linhas.push({ tipo: " ", texto: "", bruto: "", linhaAntiga, linhaNova });
        linhaAntiga++;
        linhaNova++;
        if (remAntigas > 0) remAntigas--;
        if (remNovas > 0) remNovas--;
      }
    }
  }

  return arquivos;
}

// ---------------------------------------------------------------- VERI-09a: Análise de escopo no diff

export type TipoAchadoEscopo =
  | "formatacao"
  | "comentario-apagado"
  | "teste-removido"
  | "dependencia-nao-aprovada";

export interface AchadoEscopo {
  tipo: TipoAchadoEscopo;
  severidade: "duro" | "aviso";
  arquivo: string;
  linha?: number;
  detalhe: string;
  pacote?: string;
}

export interface OpcoesEscopoDiff {
  formatadorConfigurado?: boolean;
  dependenciasAprovadas?: string[];
}

export interface ResultadoEscopo {
  ok: boolean;
  achados: AchadoEscopo[];
  arquivosReformatados: string[];
  comentariosApagados: AchadoEscopo[];
  testesRemovidos: string[];
  dependenciasNaoAprovadas: { arquivo: string; pacote: string; versao: string }[];
}

/**
 * Normaliza formatação (CRLF/LF, BOM, espaçamento fora de strings, vírgula final em blocos)
 * para identificar hunks que só mexeram em estilo/quebra de linha sem mudar lógica.
 */
function normalizarParaCompararFormatacao(linhas: LinhaDiff[]): string {
  const unido = linhas
    .map((l) => l.bruto.replace(/^\uFEFF/, "").replace(/\r/g, ""))
    .join("\n");

  let out = "";
  let i = 0;
  let quote: string | null = null;
  let escaped = false;
  let buf = "";

  const flushBuf = () => {
    if (!buf) return;
    out += buf
      .replace(/\s+/g, " ")
      .replace(/\s*([{}()[\];,:=])\s*/g, "$1")
      .replace(/,([}\])])/g, "$1");
    buf = "";
  };

  while (i < unido.length) {
    const ch = unido[i];
    if (quote) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      flushBuf();
      quote = ch;
      out += ch;
      i++;
      continue;
    }
    buf += ch;
    i++;
  }
  flushBuf();
  return out.trim().replace(/;(?=$|\})/g, "");
}

function extrairCodigoEComentarios(linhas: LinhaDiff[]): { codigo: string; comentarios: number } {
  let comentarios = 0;
  let emBloco = false;
  const partesCodigo: string[] = [];

  for (const l of linhas) {
    const t = l.texto.replace(/^\uFEFF/, "");
    let i = 0;
    let quote: string | null = null;
    let escaped = false;
    let codigoLinha = "";
    let teveComentario = false;

    while (i < t.length) {
      const ch = t[i];
      const next = t[i + 1] ?? "";
      if (emBloco) {
        teveComentario = true;
        if (ch === "*" && next === "/") {
          emBloco = false;
          i += 2;
        } else {
          i++;
        }
        continue;
      }
      if (quote) {
        codigoLinha += ch;
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === quote) quote = null;
        i++;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        quote = ch;
        codigoLinha += ch;
        i++;
        continue;
      }
      if (ch === "/" && next === "/") {
        teveComentario = true;
        break;
      }
      if (ch === "/" && next === "*") {
        teveComentario = true;
        emBloco = true;
        i += 2;
        continue;
      }
      if (ch === "#" && codigoLinha.trim() === "") {
        teveComentario = true;
        break;
      }
      codigoLinha += ch;
      i++;
    }

    if (teveComentario) comentarios++;
    const limpo = codigoLinha.trim();
    if (limpo) partesCodigo.push(limpo);
  }

  const codigo = partesCodigo.join("\n").replace(/\s+/g, " ").trim();
  return { codigo, comentarios };
}

const DEP_SECTIONS = new Set(["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]);
const SECTION_OPEN_RE = /^\s*"(dependencies|devDependencies|peerDependencies|optionalDependencies|scripts|exports|imports|engines|overrides|resolutions)"\s*:\s*\{/;
const PKG_ENTRY_RE = /^\s*"([^"]+)"\s*:\s*"([^"]+)"\s*,?\s*$/;

/**
 * Analisa escopo de um diff unificado (VERI-09a):
 * - hunks só de formatação (normalizando CRLF/LF e BOM; desligado se `formatadorConfigurado: true`), acusando arquivo reformatado 1 única vez;
 * - comentários apagados sem mudança de código no hunk;
 * - arquivos de teste removidos;
 * - novas dependências em `package.json` fora de `dependenciasAprovadas`.
 */
export function analisarEscopoDiff(diff: string, opts: OpcoesEscopoDiff = {}): ResultadoEscopo {
  const arquivos = parseDiffUnificado(diff);
  const achados: AchadoEscopo[] = [];
  const arquivosReformatados: string[] = [];
  const comentariosApagados: AchadoEscopo[] = [];
  const testesRemovidos: string[] = [];
  const dependenciasNaoAprovadas: { arquivo: string; pacote: string; versao: string }[] = [];
  const aprovadas = new Set((opts.dependenciasAprovadas ?? []).map((d) => d.trim()));

  for (const arq of arquivos) {
    if (arq.binario) continue;

    // 1) Arquivos de teste removidos
    if (arq.apagado && ehArquivoTeste(arq.caminho)) {
      testesRemovidos.push(arq.caminho);
      achados.push({
        tipo: "teste-removido",
        severidade: "duro",
        arquivo: arq.caminho,
        detalhe: `arquivo de teste removido: ${arq.caminho}`,
      });
      continue;
    }

    // 2) Novas dependências em package.json fora da lista aprovada
    if (/(?:^|\/)package\.json$/i.test(arq.caminho) && !arq.apagado) {
      for (const hunk of arq.hunks) {
        const removidosNoHunk = new Set<string>();
        let secScan: string | null = null;
        const mHdr = SECTION_OPEN_RE.exec(hunk.contextoCabecalho);
        if (mHdr) secScan = mHdr[1];

        for (const l of hunk.linhas) {
          const ms = SECTION_OPEN_RE.exec(l.texto);
          if (ms) {
            secScan = ms[1];
            continue;
          }
          if (/^\s*\}\s*,?\s*$/.test(l.texto)) {
            secScan = null;
            continue;
          }
          if (l.tipo === "-" && secScan && DEP_SECTIONS.has(secScan)) {
            const mp = PKG_ENTRY_RE.exec(l.texto);
            if (mp) removidosNoHunk.add(mp[1]);
          }
        }

        let sec: string | null = mHdr ? mHdr[1] : null;
        for (const l of hunk.linhas) {
          const ms = SECTION_OPEN_RE.exec(l.texto);
          if (ms) {
            sec = ms[1];
            continue;
          }
          if (/^\s*\}\s*,?\s*$/.test(l.texto)) {
            sec = null;
            continue;
          }
          if (l.tipo === "+" && sec && DEP_SECTIONS.has(sec)) {
            const mp = PKG_ENTRY_RE.exec(l.texto);
            if (mp) {
              const [, pacote, versao] = mp;
              if (!removidosNoHunk.has(pacote) && !aprovadas.has(pacote)) {
                dependenciasNaoAprovadas.push({ arquivo: arq.caminho, pacote, versao });
                achados.push({
                  tipo: "dependencia-nao-aprovada",
                  severidade: "duro",
                  arquivo: arq.caminho,
                  linha: l.linhaNova,
                  pacote,
                  detalhe: `nova dependência não aprovada em ${arq.caminho}: ${pacote} (${versao})`,
                });
              }
            }
          }
        }
      }
    }

    if (arq.adicionado || arq.apagado) continue;

    // 3) Hunks só de formatação (acusando o arquivo uma única vez) e comentários apagados sem mudança de código
    let hunksFormatacao = 0;
    let primeiraLinhaFormatacao: number | undefined;

    for (const hunk of arq.hunks) {
      const rem = hunk.linhas.filter((l) => l.tipo === "-");
      const add = hunk.linhas.filter((l) => l.tipo === "+");

      let ehSoFormatacao = false;
      if (rem.length > 0 && add.length > 0) {
        const semCrlfBomRem = rem.map((l) => l.bruto.replace(/^\uFEFF/, "").replace(/\r/g, "")).join("\n");
        const semCrlfBomAdd = add.map((l) => l.bruto.replace(/^\uFEFF/, "").replace(/\r/g, "")).join("\n");
        if (semCrlfBomRem === semCrlfBomAdd) {
          ehSoFormatacao = true;
        } else {
          const normRem = normalizarParaCompararFormatacao(rem);
          const normAdd = normalizarParaCompararFormatacao(add);
          if (normRem.length > 0 && normRem === normAdd) {
            ehSoFormatacao = true;
          }
        }
      }

      if (ehSoFormatacao) {
        if (!opts.formatadorConfigurado) {
          hunksFormatacao++;
          if (primeiraLinhaFormatacao === undefined) primeiraLinhaFormatacao = hunk.inicioNovo;
        }
        continue;
      }

      // Comentários apagados sem mudança de código no hunk
      if (rem.length > 0) {
        const infoRem = extrairCodigoEComentarios(rem);
        const infoAdd = extrairCodigoEComentarios(add);
        if (infoRem.comentarios > infoAdd.comentarios && infoRem.codigo === infoAdd.codigo) {
          const achado: AchadoEscopo = {
            tipo: "comentario-apagado",
            severidade: "aviso",
            arquivo: arq.caminho,
            linha: hunk.inicioNovo,
            detalhe: `comentário apagado sem mudança de código em ${arq.caminho}:${hunk.inicioNovo}`,
          };
          comentariosApagados.push(achado);
          achados.push(achado);
        }
      }
    }

    if (hunksFormatacao > 0) {
      arquivosReformatados.push(arq.caminho);
      const todoArquivo = hunksFormatacao === arq.hunks.length && arq.hunks.length > 1;
      achados.push({
        tipo: "formatacao",
        severidade: "aviso",
        arquivo: arq.caminho,
        linha: primeiraLinhaFormatacao,
        detalhe: todoArquivo
          ? `arquivo inteiro reformatado sem mudança de lógica (${hunksFormatacao} hunks só de formatação)`
          : `${hunksFormatacao} hunk${hunksFormatacao > 1 ? "s" : ""} só de formatação sem mudança de lógica`,
      });
    }
  }

  return {
    ok: achados.every((a) => a.severidade !== "duro"),
    achados,
    arquivosReformatados,
    comentariosApagados,
    testesRemovidos,
    dependenciasNaoAprovadas,
  };
}

// ---------------------------------------------------------------- VERI-09b: Escopo contra arquivos declarados na tarefa

const IGNORAR_ESCOPO_TAREFA = /^(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb|\.armes\/.*|\.scratch\/.*)$/i;

function matchGlobSimples(caminho: string, padrao: string): boolean {
  const p = caminho.replace(/\\/g, "/").replace(/^\.\//, "");
  const g = padrao.replace(/\\/g, "/").replace(/^\.\//, "");
  if (p === g) return true;
  const re = g
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "__DOUBLESTAR__")
    .replace(/\*/g, "[^/]*")
    .replace(/__DOUBLESTAR__/g, ".*");
  return new RegExp(`^${re}$`).test(p);
}

export interface ResultadoEscopoTarefa {
  ok: boolean;
  extras: string[];
  /** Arquivos declarados que não apareceram no diff (informativo). */
  naoTocados: string[];
}

/**
 * VERI-09b: compara os arquivos alterados no diff com os `arquivos` declarados na tarefa.
 * Ignora lockfiles (package-lock.json, pnpm-lock.yaml, yarn.lock) e pastas internas (.armes/, .scratch/).
 */
export function verificarArquivosForaDoEscopo(
  arquivosAlterados: readonly string[],
  arquivosDeclarados: readonly string[],
): ResultadoEscopoTarefa {
  if (!arquivosDeclarados.length) return { ok: true, extras: [], naoTocados: [] };
  const normAlt = arquivosAlterados.map((f) => f.replace(/\\/g, "/").replace(/^\.\//, "")).filter(Boolean);
  const extras = normAlt.filter((f) => {
    if (IGNORAR_ESCOPO_TAREFA.test(f)) return false;
    return !arquivosDeclarados.some((glob) => matchGlobSimples(f, glob));
  });
  const naoTocados = arquivosDeclarados.filter((glob) => {
    if (glob.includes("*")) return false;
    return !normAlt.some((f) => matchGlobSimples(f, glob));
  });
  return { ok: extras.length === 0, extras, naoTocados };
}

// ---------------------------------------------------------------- VERI-18: Simplicidade verificável

export type TipoAchadoSimplicidade = "export_sem_uso" | "repasse_unico";

export interface AchadoSimplicidade {
  tipo: TipoAchadoSimplicidade;
  categoria: "extra";
  /** Simplicidade nunca reprova sozinha (VERI-18). */
  bloqueante: false;
  arquivo: string;
  linha: number;
  simbolo: string;
  detalhe: string;
}

export interface OpcoesSimplicidadeDiff {
  dirProjeto: string;
  diffTexto: string;
  arquivosAlterados?: string[];
}

export interface ResultadoSimplicidade {
  /** Sempre `true`: simplicidade nunca reprova sozinha. */
  ok: true;
  bloqueante: false;
  achados: AchadoSimplicidade[];
}

const VALIDACAO_NOME_RE =
  /^(?:validate|validar|assert|assegurar|ensure|garantir|check|verificar|guard|proteger|sanitize|sanitizar|parseInput|parsePayload|isValid|ehValido)/i;

function ehNomeValidacao(nome: string): boolean {
  return VALIDACAO_NOME_RE.test(nome);
}

function coletarNomesParametros(params: ts.NodeArray<ts.ParameterDeclaration>): Set<string> {
  const out = new Set<string>();
  const walk = (n: ts.BindingName) => {
    if (ts.isIdentifier(n)) {
      out.add(n.text);
      return;
    }
    for (const el of n.elements) {
      if (ts.isOmittedExpression(el)) continue;
      walk(el.name);
    }
  };
  for (const p of params) walk(p.name);
  return out;
}

function nomeCallee(expr: ts.LeftHandSideExpression): string {
  if (ts.isIdentifier(expr)) return expr.text;
  if (ts.isPropertyAccessExpression(expr)) return expr.name.text;
  return "";
}

function ehArgRepasseTrivial(arg: ts.Expression, params: Set<string>): boolean {
  if (ts.isIdentifier(arg)) {
    return params.has(arg.text) || arg.text === "undefined";
  }
  if (ts.isSpreadElement(arg) && ts.isIdentifier(arg.expression)) {
    return params.has(arg.expression.text);
  }
  if (
    ts.isStringLiteral(arg) ||
    ts.isNoSubstitutionTemplateLiteral(arg) ||
    ts.isNumericLiteral(arg) ||
    arg.kind === ts.SyntaxKind.TrueKeyword ||
    arg.kind === ts.SyntaxKind.FalseKeyword ||
    arg.kind === ts.SyntaxKind.NullKeyword
  ) {
    return true;
  }
  return false;
}

function contemGuardaFronteira(node: ts.Node): boolean {
  let achou = false;
  const visitar = (n: ts.Node) => {
    if (achou) return;
    if (
      ts.isThrowStatement(n) ||
      ts.isIfStatement(n) ||
      ts.isTryStatement(n) ||
      ts.isTypeOfExpression(n) ||
      (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword)
    ) {
      achou = true;
      return;
    }
    if (ts.isCallExpression(n)) {
      const c = nomeCallee(n.expression);
      if (ehNomeValidacao(c) || c === "parse" || c === "safeParse" || c === "isArray" || c === "isFinite" || c === "isInteger") {
        achou = true;
        return;
      }
    }
    ts.forEachChild(n, visitar);
  };
  visitar(node);
  return achou;
}

function linhaInicioFim(sf: ts.SourceFile, node: ts.Node): { inicio: number; fim: number } {
  const inicio = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const fim = sf.getLineAndCharacterOfPosition(node.getEnd()).line + 1;
  return { inicio, fim };
}

/**
 * Identifica função trivial de repasse de 1 linha (`function f(a) { return g(a); }` ou `const f = (a) => g(a)`).
 * Nunca considera validações de fronteira (`validate*`, `assert*`, `if (!x) throw ...`, checks de entrada).
 */
function ehFuncaoRepasseTrivial(
  nome: string,
  params: ts.NodeArray<ts.ParameterDeclaration>,
  body: ts.ConciseBody,
  sf: ts.SourceFile,
): boolean {
  if (ehNomeValidacao(nome)) return false;
  if (contemGuardaFronteira(body)) return false;

  let expr: ts.Expression | undefined;
  if (ts.isBlock(body)) {
    if (body.statements.length !== 1) return false;
    const s0 = body.statements[0];
    const span = linhaInicioFim(sf, s0);
    if (span.fim - span.inicio > 0) return false;
    if (ts.isReturnStatement(s0) && s0.expression) expr = s0.expression;
    else if (ts.isExpressionStatement(s0)) expr = s0.expression;
    else return false;
  } else {
    const span = linhaInicioFim(sf, body);
    if (span.fim - span.inicio > 0) return false;
    expr = body;
  }

  while (expr && (ts.isParenthesizedExpression(expr) || ts.isAwaitExpression(expr))) {
    expr = expr.expression;
  }
  if (!expr || !ts.isCallExpression(expr)) return false;

  const callee = nomeCallee(expr.expression);
  if (!callee || callee === nome || ehNomeValidacao(callee)) return false;

  const paramSet = coletarNomesParametros(params);
  return expr.arguments.every((arg) => ehArgRepasseTrivial(arg, paramSet));
}

function extrairNomesDeclaradosRemovidos(arq: ArquivoDiff): { exportsRemovidos: Set<string>; funcoesRemovidas: Set<string> } {
  const exportsRemovidos = new Set<string>();
  const funcoesRemovidas = new Set<string>();
  const reExpDecl =
    /^\s*export\s+(?:declare\s+)?(?:(?:async\s+)?function|abstract\s+class|class|interface|type|(?:const\s+)?enum|namespace|module|const|let|var)\s+([A-Za-z_$][\w$]*)/;
  const reFunc = /^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/;
  const reArrow = /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/;

  for (const h of arq.hunks) {
    for (const l of h.linhas) {
      if (l.tipo !== "-") continue;
      const mExp = reExpDecl.exec(l.texto);
      if (mExp) exportsRemovidos.add(mExp[1]);
      const mFn = reFunc.exec(l.texto);
      if (mFn) funcoesRemovidas.add(mFn[1]);
      const mArr = reArrow.exec(l.texto);
      if (mArr) funcoesRemovidas.add(mArr[1]);
    }
  }
  return { exportsRemovidos, funcoesRemovidas };
}

function ehLinhaSoImport(trecho: string): boolean {
  return /^\s*import\s+/.test(trecho) || /^\s*export\s+(?:type\s+)?\{[^}]*\}\s+from\s+/.test(trecho);
}

/**
 * VERI-18: Simplicidade verificável no diff usando `src/mapa/` + busca textual.
 *
 * - Aponta exportação nova sem referência AST nem textual fora do próprio arquivo (`export_sem_uso`).
 * - Aponta função nova de repasse trivial de 1 linha usada apenas uma vez (`repasse_unico`).
 * - Nunca flagra validação na fronteira (`if (!x) throw ...`, `validate*`, `assert*`, checks de entrada).
 * - Categoria `"extra"`, `bloqueante: false` sempre (simplicidade nunca reprova sozinha).
 */
export function analisarSimplicidadeDiff(o: OpcoesSimplicidadeDiff): ResultadoSimplicidade {
  const arquivosDiff = parseDiffUnificado(o.diffTexto);
  if (!arquivosDiff.length) return { ok: true, bloqueante: false, achados: [] };

  const filtroAlterados = o.arquivosAlterados?.length
    ? new Set(o.arquivosAlterados.map((f) => normalizarRel(f)).filter(Boolean))
    : undefined;

  const mapa = criarMapaCodigo(o.dirProjeto);
  const achados: AchadoSimplicidade[] = [];
  const vistos = new Set<string>();

  for (const arqDiff of arquivosDiff) {
    if (arqDiff.apagado || arqDiff.binario) continue;
    const arq = normalizarRel(arqDiff.caminho);
    if (!arq || ehArquivoTeste(arq)) continue;
    if (!EXTENSOES_CODIGO.has(extname(arq).toLowerCase())) continue;
    if (filtroAlterados && !filtroAlterados.has(arq)) continue;

    const sf = mapa.sourceFile(arq);
    if (!sf) continue;

    const linhasAdicionadas = new Set<number>();
    for (const h of arqDiff.hunks) {
      for (const l of h.linhas) {
        if (l.tipo === "+" && l.linhaNova !== undefined) linhasAdicionadas.add(l.linhaNova);
      }
    }
    if (!linhasAdicionadas.size) continue;

    const { exportsRemovidos, funcoesRemovidas } = extrairNomesDeclaradosRemovidos(arqDiff);

    // 1) Exportações novas sem referência AST nem textual fora do próprio arquivo
    for (const it of mapa.esboco(arq, { limite: 500 })) {
      if (!it.exportado || it.nome === "default") continue;
      if (!linhasAdicionadas.has(it.linha)) continue;
      if (exportsRemovidos.has(it.nome)) continue;

      const refs = mapa.quemUsa(it.nome, arq);
      const temUsoExterno = refs.some((r) => r.arquivo !== arq);
      if (!temUsoExterno) {
        const chave = `export_sem_uso:${arq}:${it.linha}:${it.nome}`;
        if (!vistos.has(chave)) {
          vistos.add(chave);
          achados.push({
            tipo: "export_sem_uso",
            categoria: "extra",
            bloqueante: false,
            arquivo: arq,
            linha: it.linha,
            simbolo: it.nome,
            detalhe: `exportação nova "${it.nome}" em ${arq}:${it.linha} sem referência AST ou textual fora do arquivo`,
          });
        }
      }
    }

    // 2) Funções novas de repasse trivial de 1 linha usadas apenas uma vez
    for (const stmt of sf.statements) {
      const candidatas: Array<{
        nome: string;
        linha: number;
        params: ts.NodeArray<ts.ParameterDeclaration>;
        body: ts.ConciseBody;
      }> = [];

      if (ts.isFunctionDeclaration(stmt) && stmt.name && stmt.body) {
        const linha = sf.getLineAndCharacterOfPosition(stmt.name.getStart(sf)).line + 1;
        candidatas.push({ nome: stmt.name.text, linha, params: stmt.parameters, body: stmt.body });
      } else if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          if (
            ts.isIdentifier(decl.name) &&
            decl.initializer &&
            (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))
          ) {
            const linha = sf.getLineAndCharacterOfPosition(decl.name.getStart(sf)).line + 1;
            candidatas.push({
              nome: decl.name.text,
              linha,
              params: decl.initializer.parameters,
              body: decl.initializer.body,
            });
          }
        }
      }

      for (const fn of candidatas) {
        if (!linhasAdicionadas.has(fn.linha)) continue;
        if (funcoesRemovidas.has(fn.nome)) continue;
        if (!ehFuncaoRepasseTrivial(fn.nome, fn.params, fn.body, sf)) continue;

        const refs = mapa.quemUsa(fn.nome, arq);
        const usosReais = refs.filter((r) => r.somenteTexto || !ehLinhaSoImport(r.trecho));
        if (usosReais.length === 1) {
          const chave = `repasse_unico:${arq}:${fn.linha}:${fn.nome}`;
          if (!vistos.has(chave)) {
            vistos.add(chave);
            achados.push({
              tipo: "repasse_unico",
              categoria: "extra",
              bloqueante: false,
              arquivo: arq,
              linha: fn.linha,
              simbolo: fn.nome,
              detalhe: `função nova de repasse "${fn.nome}" em ${arq}:${fn.linha} é usada apenas uma vez (${usosReais[0].arquivo}:${usosReais[0].linha})`,
            });
          }
        }
      }
    }
  }

  return { ok: true, bloqueante: false, achados };
}
