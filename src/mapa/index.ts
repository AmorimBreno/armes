import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import ts from "typescript";

/**
 * CONT-17: Mapa do código nativo em TypeScript (protótipo sob demanda).
 *
 * - Ignora diretórios gerados e arquivos sensíveis (nunca lê segredos).
 * - Usa AST do compilador `typescript` para esboços e grafo de imports rápidos.
 * - Cria `ts.LanguageService` sob demanda para `def` e `quemUsa`, sempre cruzando
 *   referências AST com busca textual no repositório para não perder rotas, strings
 *   ou chamadas dinâmicas.
 * - Resolução de imports segue a regra "preferir não ligar a ligar errado": empate
 *   ou ambiguidade fica sem aresta.
 */

export const DIRETORIOS_IGNORADOS = new Set([
  "node_modules",
  "dist",
  "ui-dist",
  ".git",
  ".armes",
  ".scratch",
  "coverage",
  "build",
  "target",
]);

export const EXTENSOES_CODIGO = new Set([
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
]);

const EXTENSOES_TEXTO = new Set([
  ...EXTENSOES_CODIGO,
  ".json",
  ".yaml",
  ".yml",
  ".md",
  ".html",
  ".htm",
  ".css",
  ".scss",
  ".sql",
  ".toml",
  ".xml",
  ".txt",
  ".sh",
  ".env.example",
]);

const LOCKFILES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
]);

const MAX_ARQUIVO_TEXTO_BYTES = 1_000_000;

export type TipoSimbolo =
  | "function"
  | "class"
  | "interface"
  | "type"
  | "enum"
  | "const"
  | "let"
  | "var"
  | "namespace"
  | "method"
  | "property"
  | "default";

export interface ItemEsboco {
  arquivo: string;
  linha: number;
  coluna: number;
  nome: string;
  tipo: TipoSimbolo;
  exportado: boolean;
  rotulo: string;
  /** Formato terso canônico: `arquivo:linha rótulo` */
  terso: string;
}

export interface DefinicaoSimbolo {
  arquivo: string;
  linha: number;
  coluna: number;
  nome: string;
  tipo: TipoSimbolo;
  exportado: boolean;
  rotulo: string;
  terso: string;
}

export interface ReferenciaSimbolo {
  arquivo: string;
  linha: number;
  coluna: number;
  trecho: string;
  rotulo: string;
  /** `true` quando encontrada apenas por busca textual (não confirmada pelo LanguageService). */
  somenteTexto: boolean;
  terso: string;
}

export interface NomeImportado {
  importado: string;
  local: string;
  tipoSomente: boolean;
}

export interface ArestaImport {
  origem: string;
  especificador: string;
  destino?: string;
  linha: number;
  tipo: "import" | "export-from" | "dynamic-import" | "require";
  local: boolean;
  /** `true` quando houve empate/ambiguidade na resolução (fica sem aresta). */
  ambiguo?: boolean;
  /** `true` quando resolveu para um arquivo local não-código (ex.: `.css`, `.json`). */
  asset?: boolean;
  /** `true` quando todos os itens importados são somente tipo (`import type` / `type X`). */
  somenteTipo: boolean;
  nomesImportados: NomeImportado[];
}

export interface GrafoImports {
  arquivos: string[];
  arestas: ArestaImport[];
  /** arquivo -> arquivos locais de código importados (ordenados) */
  porOrigem: Map<string, string[]>;
  /** arquivo -> arquivos locais de código que o importam (ordenados) */
  porDestino: Map<string, string[]>;
  /** arquivo -> apenas arestas em tempo de execução (exclui `import type`) */
  porOrigemRuntime: Map<string, string[]>;
}

export interface ItemAfetado {
  arquivo: string;
  linha: number;
  profundidade: number;
  caminho: string[];
  terso: string;
}

export interface ResultadoAfetados {
  sementes: string[];
  profundidadeMax: number;
  itens: ItemAfetado[];
  arquivos: string[];
}

export interface ExportacoesArquivo {
  nomes: Set<string>;
  reexportsStar: string[];
  temExportStarDesconhecido: boolean;
  dinamico: boolean;
}

export function normalizarRel(caminho: string): string {
  return caminho.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
}

function compararTexto(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function clip(s: string, max = 120): string {
  const t = s.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Verifica se o caminho relativo (dentro do projeto) é sensível e nunca deve ser indexado nem lido. */
export function ehArquivoSensivel(caminhoRel: string): boolean {
  const norm = normalizarRel(caminhoRel);
  if (!norm) return false;
  const segs = norm.split("/");
  const base = segs[segs.length - 1].toLowerCase();
  if (base === ".env" || base.startsWith(".env.")) return true;
  if (/\.(pem|key|p12|pfx)$/i.test(base)) return true;
  if (base.includes("secret") || base.includes("credentials")) return true;
  return false;
}

/** Verifica se o caminho relativo deve ser ignorado (diretório gerado ou arquivo sensível). */
export function deveIgnorarCaminho(caminhoRel: string): boolean {
  const norm = normalizarRel(caminhoRel);
  if (!norm) return true;
  const segs = norm.split("/");
  for (let i = 0; i < segs.length; i++) {
    if (DIRETORIOS_IGNORADOS.has(segs[i])) return true;
  }
  return ehArquivoSensivel(norm);
}

function ehArquivoCodigo(caminhoRel: string): boolean {
  const ext = extname(caminhoRel).toLowerCase();
  return EXTENSOES_CODIGO.has(ext);
}

function ehArquivoTexto(caminhoRel: string): boolean {
  const base = basename(caminhoRel).toLowerCase();
  if (LOCKFILES.has(base)) return false;
  const ext = extname(caminhoRel).toLowerCase();
  return EXTENSOES_TEXTO.has(ext);
}

function scriptKindPara(caminho: string): ts.ScriptKind {
  switch (extname(caminho).toLowerCase()) {
    case ".tsx":
      return ts.ScriptKind.TSX;
    case ".jsx":
      return ts.ScriptKind.JSX;
    case ".js":
    case ".mjs":
    case ".cjs":
      return ts.ScriptKind.JS;
    default:
      return ts.ScriptKind.TS;
  }
}

function temModificador(node: ts.Node, kind: ts.SyntaxKind): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  const mods = ts.getModifiers(node);
  return !!mods && mods.some((m) => m.kind === kind);
}

function ehExportado(node: ts.Node): boolean {
  return temModificador(node, ts.SyntaxKind.ExportKeyword);
}

function coletarNomesBinding(name: ts.BindingName, out: ts.Identifier[]): void {
  if (ts.isIdentifier(name)) {
    out.push(name);
    return;
  }
  for (const el of name.elements) {
    if (ts.isOmittedExpression(el)) continue;
    coletarNomesBinding(el.name, out);
  }
}

function linhaColuna(sf: ts.SourceFile, pos: number): { linha: number; coluna: number } {
  const lc = sf.getLineAndCharacterOfPosition(pos);
  return { linha: lc.line + 1, coluna: lc.character + 1 };
}

function ehPrincipalVariavel(decl: ts.VariableDeclaration, exportado: boolean): boolean {
  if (exportado) return true;
  if (!decl.initializer) return false;
  if (
    ts.isArrowFunction(decl.initializer) ||
    ts.isFunctionExpression(decl.initializer) ||
    ts.isClassExpression(decl.initializer)
  ) {
    return true;
  }
  if (ts.isIdentifier(decl.name) && /^[A-Z][A-Z0-9_]{2,}$/.test(decl.name.text)) {
    return true;
  }
  return false;
}

interface DeclaracaoInterna {
  arquivo: string;
  linha: number;
  coluna: number;
  start: number;
  end: number;
  nome: string;
  pai?: string;
  tipo: TipoSimbolo;
  exportado: boolean;
  principal: boolean;
  rotulo: string;
}

function extrairDeclaracoesArquivo(rel: string, sf: ts.SourceFile): DeclaracaoInterna[] {
  const out: DeclaracaoInterna[] = [];

  const push = (
    nameNode: ts.Node,
    nome: string,
    tipo: TipoSimbolo,
    exportado: boolean,
    principal: boolean,
    rotulo: string,
    pai?: string,
  ) => {
    const start = nameNode.getStart(sf);
    const end = nameNode.getEnd();
    const { linha, coluna } = linhaColuna(sf, start);
    out.push({ arquivo: rel, linha, coluna, start, end, nome, pai, tipo, exportado, principal, rotulo });
  };

  for (const stmt of sf.statements) {
    const exp = ehExportado(stmt);
    const pref = exp ? "export " : "";

    if (ts.isFunctionDeclaration(stmt)) {
      if (stmt.name) {
        const isDef = temModificador(stmt, ts.SyntaxKind.DefaultKeyword);
        push(stmt.name, stmt.name.text, "function", exp, true, `${pref}${isDef ? "default " : ""}function ${stmt.name.text}`);
      } else if (exp && temModificador(stmt, ts.SyntaxKind.DefaultKeyword)) {
        push(stmt, "default", "default", true, true, "export default function");
      }
      continue;
    }

    if (ts.isClassDeclaration(stmt)) {
      const className = stmt.name?.text;
      if (stmt.name && className) {
        const isDef = temModificador(stmt, ts.SyntaxKind.DefaultKeyword);
        push(stmt.name, className, "class", exp, true, `${pref}${isDef ? "default " : ""}class ${className}`);
      } else if (exp && temModificador(stmt, ts.SyntaxKind.DefaultKeyword)) {
        push(stmt, "default", "default", true, true, "export default class");
      }
      if (className) {
        for (const m of stmt.members) {
          if (ts.isMethodDeclaration(m) && m.name && ts.isIdentifier(m.name)) {
            push(m.name, m.name.text, "method", false, false, `method ${className}.${m.name.text}`, className);
          } else if (ts.isGetAccessorDeclaration(m) && m.name && ts.isIdentifier(m.name)) {
            push(m.name, m.name.text, "property", false, false, `get ${className}.${m.name.text}`, className);
          } else if (ts.isPropertyDeclaration(m) && m.name && ts.isIdentifier(m.name)) {
            push(m.name, m.name.text, "property", false, false, `property ${className}.${m.name.text}`, className);
          }
        }
      }
      continue;
    }

    if (ts.isInterfaceDeclaration(stmt)) {
      push(stmt.name, stmt.name.text, "interface", exp, true, `${pref}interface ${stmt.name.text}`);
      continue;
    }

    if (ts.isTypeAliasDeclaration(stmt)) {
      push(stmt.name, stmt.name.text, "type", exp, true, `${pref}type ${stmt.name.text}`);
      continue;
    }

    if (ts.isEnumDeclaration(stmt)) {
      push(stmt.name, stmt.name.text, "enum", exp, true, `${pref}enum ${stmt.name.text}`);
      continue;
    }

    if (ts.isModuleDeclaration(stmt) && ts.isIdentifier(stmt.name)) {
      push(stmt.name, stmt.name.text, "namespace", exp, true, `${pref}namespace ${stmt.name.text}`);
      continue;
    }

    if (ts.isVariableStatement(stmt)) {
      const flags = stmt.declarationList.flags;
      const tipo: TipoSimbolo =
        flags & ts.NodeFlags.Const ? "const" : flags & ts.NodeFlags.Let ? "let" : "var";
      for (const decl of stmt.declarationList.declarations) {
        const ids: ts.Identifier[] = [];
        coletarNomesBinding(decl.name, ids);
        const princ = ehPrincipalVariavel(decl, exp);
        for (const id of ids) {
          push(id, id.text, tipo, exp, princ, `${pref}${tipo} ${id.text}`);
        }
      }
      continue;
    }

    if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
      push(stmt, "default", "default", true, true, "export default");
    }
  }

  return out;
}

function extrairExportacoesDiretas(sf: ts.SourceFile): {
  nomes: Set<string>;
  reexportsStarSpec: string[];
  dinamico: boolean;
} {
  const nomes = new Set<string>();
  const reexportsStarSpec: string[] = [];
  let dinamico = false;

  for (const stmt of sf.statements) {
    if (ehExportado(stmt)) {
      const isDefault = temModificador(stmt, ts.SyntaxKind.DefaultKeyword);
      if (isDefault) nomes.add("default");

      if (
        ts.isFunctionDeclaration(stmt) ||
        ts.isClassDeclaration(stmt) ||
        ts.isInterfaceDeclaration(stmt) ||
        ts.isTypeAliasDeclaration(stmt) ||
        ts.isEnumDeclaration(stmt)
      ) {
        if (stmt.name) nomes.add(stmt.name.text);
      } else if (ts.isModuleDeclaration(stmt) && ts.isIdentifier(stmt.name)) {
        nomes.add(stmt.name.text);
      } else if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          const ids: ts.Identifier[] = [];
          coletarNomesBinding(decl.name, ids);
          for (const id of ids) nomes.add(id.text);
        }
      }
      continue;
    }

    if (ts.isExportAssignment(stmt)) {
      if (stmt.isExportEquals) dinamico = true;
      else nomes.add("default");
      continue;
    }

    if (ts.isExportDeclaration(stmt)) {
      if (stmt.exportClause) {
        if (ts.isNamedExports(stmt.exportClause)) {
          for (const el of stmt.exportClause.elements) {
            nomes.add(el.name.text);
          }
        } else if (ts.isNamespaceExport(stmt.exportClause)) {
          nomes.add(stmt.exportClause.name.text);
        }
      } else if (stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
        reexportsStarSpec.push(stmt.moduleSpecifier.text);
      }
      continue;
    }

    // CommonJS: `module.exports = ...` ou `exports.foo = ...`
    if (ts.isExpressionStatement(stmt) && ts.isBinaryExpression(stmt.expression)) {
      const { left, right, operatorToken } = stmt.expression;
      if (operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(left)) {
        const obj = left.expression;
        const prop = left.name.text;
        if (ts.isIdentifier(obj) && obj.text === "exports") {
          nomes.add(prop);
        } else if (ts.isIdentifier(obj) && obj.text === "module" && prop === "exports") {
          nomes.add("default");
          if (ts.isObjectLiteralExpression(right)) {
            for (const p of right.properties) {
              if (ts.isShorthandPropertyAssignment(p)) nomes.add(p.name.text);
              else if (ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))) {
                nomes.add(p.name.text);
              } else {
                dinamico = true;
              }
            }
          } else {
            dinamico = true;
          }
        }
      }
    }
  }

  return { nomes, reexportsStarSpec, dinamico };
}

interface RawImportStmt {
  especificador: string;
  linha: number;
  tipo: ArestaImport["tipo"];
  somenteTipo: boolean;
  nomesImportados: NomeImportado[];
}

function extrairImportsArquivo(sf: ts.SourceFile): RawImportStmt[] {
  const out: RawImportStmt[] = [];

  const visitar = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const nomes: NomeImportado[] = [];
      const clause = node.importClause;
      const declTypeOnly = !!clause?.isTypeOnly;
      if (clause) {
        if (clause.name) {
          nomes.push({ importado: "default", local: clause.name.text, tipoSomente: declTypeOnly });
        }
        if (clause.namedBindings) {
          if (ts.isNamespaceImport(clause.namedBindings)) {
            nomes.push({ importado: "*", local: clause.namedBindings.name.text, tipoSomente: declTypeOnly });
          } else if (ts.isNamedImports(clause.namedBindings)) {
            for (const el of clause.namedBindings.elements) {
              const impName = el.propertyName ? el.propertyName.text : el.name.text;
              nomes.push({
                importado: impName,
                local: el.name.text,
                tipoSomente: declTypeOnly || el.isTypeOnly,
              });
            }
          }
        }
      }
      const somenteTipo = declTypeOnly || (nomes.length > 0 && nomes.every((n) => n.tipoSomente));
      out.push({
        especificador: node.moduleSpecifier.text,
        linha: linhaColuna(sf, node.getStart(sf)).linha,
        tipo: "import",
        somenteTipo,
        nomesImportados: nomes,
      });
      return;
    }

    if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const nomes: NomeImportado[] = [];
      const declTypeOnly = node.isTypeOnly;
      if (!node.exportClause) {
        nomes.push({ importado: "*", local: "*", tipoSomente: declTypeOnly });
      } else if (ts.isNamespaceExport(node.exportClause)) {
        nomes.push({ importado: "*", local: node.exportClause.name.text, tipoSomente: declTypeOnly });
      } else if (ts.isNamedExports(node.exportClause)) {
        for (const el of node.exportClause.elements) {
          const impName = el.propertyName ? el.propertyName.text : el.name.text;
          nomes.push({
            importado: impName,
            local: el.name.text,
            tipoSomente: declTypeOnly || el.isTypeOnly,
          });
        }
      }
      const somenteTipo = declTypeOnly || (nomes.length > 0 && nomes.every((n) => n.tipoSomente));
      out.push({
        especificador: node.moduleSpecifier.text,
        linha: linhaColuna(sf, node.getStart(sf)).linha,
        tipo: "export-from",
        somenteTipo,
        nomesImportados: nomes,
      });
      return;
    }

    if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteral(node.moduleReference.expression)
    ) {
      out.push({
        especificador: node.moduleReference.expression.text,
        linha: linhaColuna(sf, node.getStart(sf)).linha,
        tipo: "import",
        somenteTipo: node.isTypeOnly,
        nomesImportados: [{ importado: "default", local: node.name.text, tipoSomente: node.isTypeOnly }],
      });
      return;
    }

    if (ts.isCallExpression(node) && node.arguments.length >= 1 && ts.isStringLiteral(node.arguments[0])) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        out.push({
          especificador: node.arguments[0].text,
          linha: linhaColuna(sf, node.getStart(sf)).linha,
          tipo: "dynamic-import",
          somenteTipo: false,
          nomesImportados: [],
        });
      } else if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
        out.push({
          especificador: node.arguments[0].text,
          linha: linhaColuna(sf, node.getStart(sf)).linha,
          tipo: "require",
          somenteTipo: false,
          nomesImportados: [],
        });
      }
    }

    ts.forEachChild(node, visitar);
  };

  ts.forEachChild(sf, visitar);
  return out;
}

const JS_TO_SOURCE_EXTS: Record<string, string[]> = {
  ".js": [".ts", ".tsx", ".js", ".jsx"],
  ".jsx": [".tsx", ".jsx", ".ts", ".js"],
  ".mjs": [".mts", ".mjs"],
  ".cjs": [".cts", ".cjs"],
};

const CODE_CANDIDATE_EXTS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];

function ehLocalSpecifier(spec: string, paths?: ts.MapLike<string[]>): boolean {
  if (!spec) return false;
  if (spec === "." || spec === ".." || spec.startsWith("./") || spec.startsWith("../")) return true;
  if (paths) {
    for (const pat of Object.keys(paths)) {
      if (pat.includes("*")) {
        const [pre, post] = pat.split("*");
        if (spec.startsWith(pre) && spec.endsWith(post)) return true;
      } else if (spec === pat) {
        return true;
      }
    }
  }
  return false;
}

function carregarCompilerOptions(dirAbs: string): ts.CompilerOptions {
  const base: ts.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowJs: true,
    checkJs: false,
    jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
    skipLibCheck: true,
    skipDefaultLibCheck: true,
    noEmit: true,
    resolveJsonModule: true,
  };
  const cfgPath = join(dirAbs, "tsconfig.json");
  if (!existsSync(cfgPath)) return base;
  try {
    const read = ts.readConfigFile(cfgPath, (p) => readFileSync(p, "utf8"));
    if (read.error || !read.config) return base;
    const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, dirAbs, undefined, cfgPath);
    return {
      ...base,
      ...parsed.options,
      allowJs: true,
      noEmit: true,
      skipLibCheck: true,
      skipDefaultLibCheck: true,
    };
  } catch {
    return base;
  }
}

export class MapaCodigo {
  readonly dirProjeto: string;
  private _arquivosCodigo?: string[];
  private _arquivosTexto?: string[];
  private _todosArquivosSet?: Set<string>;
  private _codigoSet?: Set<string>;
  private _sourceFiles = new Map<string, ts.SourceFile>();
  private _textCache = new Map<string, string>();
  private _declsCache = new Map<string, DeclaracaoInterna[]>();
  private _grafo?: GrafoImports;
  private _compilerOptionsByDir = new Map<string, ts.CompilerOptions>();
  private _rootCompilerOptions?: ts.CompilerOptions;

  constructor(dirProjeto: string) {
    this.dirProjeto = resolve(dirProjeto);
  }

  /** Limpa caches em memória (útil após edições em disco). */
  invalidar(): void {
    this._arquivosCodigo = undefined;
    this._arquivosTexto = undefined;
    this._todosArquivosSet = undefined;
    this._codigoSet = undefined;
    this._sourceFiles.clear();
    this._textCache.clear();
    this._declsCache.clear();
    this._grafo = undefined;
    this._compilerOptionsByDir.clear();
    this._rootCompilerOptions = undefined;
  }

  private dentroDoProjeto(absPath: string): string | undefined {
    const rel = relative(this.dirProjeto, resolve(absPath));
    if (!rel || rel.startsWith("..") || isAbsolute(rel)) return undefined;
    const norm = normalizarRel(rel);
    if (deveIgnorarCaminho(norm)) return undefined;
    return norm;
  }

  private varrerArquivos(): { codigo: string[]; texto: string[] } {
    if (this._arquivosCodigo && this._arquivosTexto) {
      return { codigo: this._arquivosCodigo, texto: this._arquivosTexto };
    }
    const codigo: string[] = [];
    const texto: string[] = [];
    const todos = new Set<string>();

    const walk = (dirAbs: string, relBase: string) => {
      let entries;
      try {
        entries = readdirSync(dirAbs, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (e.isSymbolicLink()) continue;
        const rel = relBase ? `${relBase}/${e.name}` : e.name;
        if (e.isDirectory()) {
          if (DIRETORIOS_IGNORADOS.has(e.name)) continue;
          walk(join(dirAbs, e.name), rel);
        } else if (e.isFile()) {
          if (ehArquivoSensivel(rel)) continue;
          todos.add(rel);
          if (ehArquivoCodigo(rel)) {
            codigo.push(rel);
            texto.push(rel);
          } else if (ehArquivoTexto(rel)) {
            texto.push(rel);
          }
        }
      }
    };

    if (existsSync(this.dirProjeto)) walk(this.dirProjeto, "");
    codigo.sort(compararTexto);
    texto.sort(compararTexto);
    this._arquivosCodigo = codigo;
    this._arquivosTexto = texto;
    this._todosArquivosSet = todos;
    this._codigoSet = new Set(codigo);
    return { codigo, texto };
  }

  /** Lista ordenada de arquivos de código (`.ts/.tsx/.mts/.cts/.js/.jsx/.mjs/.cjs`) do projeto. */
  arquivosCodigo(): string[] {
    return [...this.varrerArquivos().codigo];
  }

  /** Lista ordenada de arquivos de texto legíveis (código + configs/YAML/JSON/MD/etc.) do projeto. */
  arquivosTexto(): string[] {
    return [...this.varrerArquivos().texto];
  }

  /** Lê um arquivo relativo ao projeto respeitando a lista de exclusão/segredos. */
  lerTexto(rel: string): string | undefined {
    const norm = normalizarRel(rel);
    if (!norm || deveIgnorarCaminho(norm)) return undefined;
    const cached = this._textCache.get(norm);
    if (cached !== undefined) return cached;
    const abs = resolve(this.dirProjeto, norm);
    if (!this.dentroDoProjeto(abs)) return undefined;
    try {
      const st = lstatSync(abs);
      if (st.isSymbolicLink() || !st.isFile() || st.size > MAX_ARQUIVO_TEXTO_BYTES) return undefined;
      const content = readFileSync(abs, "utf8");
      this._textCache.set(norm, content);
      return content;
    } catch {
      return undefined;
    }
  }

  /** Faz parse AST sob demanda de um arquivo de código. */
  sourceFile(rel: string): ts.SourceFile | undefined {
    const norm = normalizarRel(rel);
    if (!norm || deveIgnorarCaminho(norm) || !ehArquivoCodigo(norm)) return undefined;
    const cached = this._sourceFiles.get(norm);
    if (cached) return cached;
    const texto = this.lerTexto(norm);
    if (texto === undefined) return undefined;
    const abs = resolve(this.dirProjeto, norm);
    const sf = ts.createSourceFile(abs, texto, ts.ScriptTarget.Latest, true, scriptKindPara(norm));
    this._sourceFiles.set(norm, sf);
    return sf;
  }

  private declaracoesDe(rel: string): DeclaracaoInterna[] {
    const norm = normalizarRel(rel);
    const cached = this._declsCache.get(norm);
    if (cached) return cached;
    const sf = this.sourceFile(norm);
    if (!sf) return [];
    const decls = extrairDeclaracoesArquivo(norm, sf);
    this._declsCache.set(norm, decls);
    return decls;
  }

  private compilerOptionsPara(fromAbs: string): ts.CompilerOptions {
    const visitados: string[] = [];
    let dir = dirname(resolve(fromAbs));
    let encontrado: ts.CompilerOptions | undefined;
    while (true) {
      const cached = this._compilerOptionsByDir.get(dir);
      if (cached) {
        encontrado = cached;
        break;
      }
      visitados.push(dir);
      if (existsSync(join(dir, "tsconfig.json"))) {
        encontrado = carregarCompilerOptions(dir);
        break;
      }
      if (dir === this.dirProjeto) break;
      const parent = dirname(dir);
      if (parent === dir || !this.dentroDoProjeto(parent)) break;
      dir = parent;
    }
    if (!encontrado) {
      if (!this._rootCompilerOptions) {
        this._rootCompilerOptions = carregarCompilerOptions(this.dirProjeto);
      }
      encontrado = this._rootCompilerOptions;
      this._compilerOptionsByDir.set(this.dirProjeto, encontrado);
    }
    for (const d of visitados) this._compilerOptionsByDir.set(d, encontrado);
    return encontrado;
  }

  /**
   * Resolve um especificador de módulo local a partir de `origemRel`.
   * Regra: preferir não ligar a ligar errado — empate de candidatos fica sem destino (`ambiguo: true`).
   */
  resolverImportLocal(
    origemRel: string,
    especificador: string,
  ): { local: boolean; destino?: string; ambiguo?: boolean; asset?: boolean } {
    this.varrerArquivos();
    const todosSet = this._todosArquivosSet!;
    const fromAbs = resolve(this.dirProjeto, origemRel);
    const opts = this.compilerOptionsPara(fromAbs);
    const specClean = especificador.split(/[?#]/)[0];
    const local = ehLocalSpecifier(specClean, opts.paths);
    if (!local) return { local: false };

    const ehRelativo =
      specClean === "." || specClean === ".." || specClean.startsWith("./") || specClean.startsWith("../");

    const checarArquivoValido = (abs: string): string | undefined => {
      const rel = this.dentroDoProjeto(abs);
      if (!rel) return undefined;
      return todosSet.has(rel) ? rel : undefined;
    };

    if (ehRelativo) {
      const rawTarget = resolve(dirname(fromAbs), specClean);
      const ext = extname(specClean).toLowerCase();

      // 1. Extensão JS/ESM explícita (ex.: `./foo.js` -> `./foo.ts` ou `./foo.js`)
      if (ext in JS_TO_SOURCE_EXTS) {
        const stem = rawTarget.slice(0, -ext.length);
        const cands: string[] = [];
        for (const candExt of JS_TO_SOURCE_EXTS[ext]) {
          const hit = checarArquivoValido(`${stem}${candExt}`);
          if (hit && !cands.includes(hit)) cands.push(hit);
        }
        if (cands.length === 1) return { local: true, destino: cands[0] };
        if (cands.length > 1) return { local: true, ambiguo: true };
        const dts = checarArquivoValido(`${stem}.d.ts`);
        if (dts) return { local: true, destino: dts };
        // Pode ainda ser diretório com package.json ou algo resolvido por ts.resolveModuleName
      } else if (EXTENSOES_CODIGO.has(ext)) {
        // 2. Extensão TS explícita (ex.: `./foo.ts`)
        const hit = checarArquivoValido(rawTarget);
        if (hit) return { local: true, destino: hit };
        return { local: true };
      } else if (ext && !specClean.endsWith(".") && !specClean.endsWith("..")) {
        // 3. Extensão de ativo estático (`.css`, `.json`, `.svg`, etc.) ou nome com ponto (`./foo.bar` -> `./foo.bar.ts`)
        const exactAsset = checarArquivoValido(rawTarget);
        if (exactAsset) return { local: true, destino: exactAsset, asset: !ehArquivoCodigo(exactAsset) };
        const cands: string[] = [];
        for (const candExt of CODE_CANDIDATE_EXTS) {
          const hit = checarArquivoValido(`${rawTarget}${candExt}`);
          if (hit && !cands.includes(hit)) cands.push(hit);
        }
        if (cands.length === 1) return { local: true, destino: cands[0] };
        if (cands.length > 1) return { local: true, ambiguo: true };
      } else {
        // 4. Sem extensão (`./foo`, `./dir`, `.`, `..`): checar arquivos diretos e `index.*`
        const cands: string[] = [];
        for (const candExt of CODE_CANDIDATE_EXTS) {
          const hitFile = checarArquivoValido(`${rawTarget}${candExt}`);
          if (hitFile && !cands.includes(hitFile)) cands.push(hitFile);
          const hitIdx = checarArquivoValido(join(rawTarget, `index${candExt}`));
          if (hitIdx && !cands.includes(hitIdx)) cands.push(hitIdx);
        }
        if (cands.length === 1) return { local: true, destino: cands[0] };
        if (cands.length > 1) return { local: true, ambiguo: true };
      }
    }

    // 5. Fallback oficial com `ts.resolveModuleName` (ex.: `paths` do tsconfig, `.d.ts`, etc.)
    const modHost: ts.ModuleResolutionHost = {
      fileExists: (f) => {
        const rel = this.dentroDoProjeto(f);
        if (!rel) return false;
        try {
          return statSync(f).isFile();
        } catch {
          return false;
        }
      },
      readFile: (f) => {
        const rel = this.dentroDoProjeto(f);
        return rel ? this.lerTexto(rel) : undefined;
      },
    };
    const res = ts.resolveModuleName(specClean, fromAbs, opts, modHost);
    if (res.resolvedModule?.resolvedFileName) {
      const rel = this.dentroDoProjeto(res.resolvedModule.resolvedFileName);
      if (rel) return { local: true, destino: rel, asset: !ehArquivoCodigo(rel) };
    }
    return { local: true };
  }

  /** Cria um `ts.LanguageService` enxuto sob demanda sobre o subconjunto relevante de arquivos de código. */
  private criarLanguageService(arquivosRel: readonly string[]): ts.LanguageService {
    const todosSet = this._todosArquivosSet ?? new Set(this.varrerArquivos().codigo);
    const absFiles = arquivosRel.map((rel) => resolve(this.dirProjeto, rel));
    const opts = this.compilerOptionsPara(join(this.dirProjeto, "index.ts"));
    const lsOpts: ts.CompilerOptions = {
      ...opts,
      // Permite resolver tanto `.js` (NodeNext) quanto extensões omitidas (`ui/src`)
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      allowJs: true,
      jsx: ts.JsxEmit.ReactJSX,
      noEmit: true,
      skipLibCheck: true,
      skipDefaultLibCheck: true,
      noLib: true,
      types: [],
    };

    const host: ts.LanguageServiceHost = {
      getScriptFileNames: () => absFiles,
      getScriptVersion: () => "1",
      getScriptSnapshot: (fileName) => {
        const rel = this.dentroDoProjeto(fileName);
        if (!rel) return undefined;
        const txt = this.lerTexto(rel);
        return txt !== undefined ? ts.ScriptSnapshot.fromString(txt) : undefined;
      },
      getCurrentDirectory: () => this.dirProjeto,
      getCompilationSettings: () => lsOpts,
      getDefaultLibFileName: () => "",
      fileExists: (f) => {
        const rel = this.dentroDoProjeto(f);
        return !!rel && todosSet.has(rel);
      },
      readFile: (f) => {
        const rel = this.dentroDoProjeto(f);
        return rel ? this.lerTexto(rel) : undefined;
      },
      directoryExists: (d) => {
        const abs = resolve(d);
        if (abs !== this.dirProjeto && !this.dentroDoProjeto(abs)) return false;
        try {
          return statSync(abs).isDirectory();
        } catch {
          return false;
        }
      },
      resolveModuleNameLiterals: (literals, containingFile) => {
        const origRel = this.dentroDoProjeto(containingFile);
        return literals.map((lit) => {
          if (!origRel) return { resolvedModule: undefined };
          const r = this.resolverImportLocal(origRel, lit.text);
          if (!r.destino || r.asset) return { resolvedModule: undefined };
          const resolvedFileName = resolve(this.dirProjeto, r.destino);
          const ext = extname(r.destino).toLowerCase();
          const extension =
            ext === ".tsx"
              ? ts.Extension.Tsx
              : ext === ".mts"
                ? ts.Extension.Mts
                : ext === ".cts"
                  ? ts.Extension.Cts
                  : ext === ".js"
                    ? ts.Extension.Js
                    : ext === ".jsx"
                      ? ts.Extension.Jsx
                      : ext === ".mjs"
                        ? ts.Extension.Mjs
                        : ext === ".cjs"
                          ? ts.Extension.Cjs
                          : ts.Extension.Ts;
          return {
            resolvedModule: {
              resolvedFileName,
              extension,
              isExternalLibraryImport: false,
            },
          };
        });
      },
    };

    return ts.createLanguageService(host, ts.createDocumentRegistry());
  }

  /** Seleciona os arquivos de código que podem definir, reexportar ou referenciar `termo`. */
  private arquivosRelevantesParaLs(termo: string, obrigatorios: readonly string[] = []): string[] {
    const { codigo } = this.varrerArquivos();
    const out = new Set<string>(obrigatorios);
    for (const rel of codigo) {
      if (out.has(rel)) continue;
      const raw = this.lerTexto(rel);
      if (!raw) continue;
      if (raw.includes(termo) || /export\s*\*\s*(?:as\s+\w+\s+)?from\b/.test(raw)) {
        out.add(rel);
      }
    }
    return [...out].sort(compararTexto);
  }

  /**
   * Esboço estrutural de um arquivo, diretório ou do projeto inteiro.
   * Formato terso: `arquivo:linha rótulo`.
   */
  esboco(caminhoRel?: string, opts: { limite?: number } = {}): ItemEsboco[] {
    const limite = opts.limite ?? 100;
    const { codigo } = this.varrerArquivos();
    const codigoSet = this._codigoSet!;

    const toItem = (d: DeclaracaoInterna): ItemEsboco => ({
      arquivo: d.arquivo,
      linha: d.linha,
      coluna: d.coluna,
      nome: d.nome,
      tipo: d.tipo,
      exportado: d.exportado,
      rotulo: d.rotulo,
      terso: `${d.arquivo}:${d.linha} ${d.rotulo}`,
    });

    if (caminhoRel) {
      const norm = normalizarRel(caminhoRel);
      if (!norm || deveIgnorarCaminho(norm)) return [];

      // Arquivo único
      if (codigoSet.has(norm)) {
        const decls = this.declaracoesDe(norm).filter((d) => !d.pai && d.principal);
        return decls.slice(0, limite).map(toItem);
      }

      // Diretório / prefixo
      const pref = `${norm}/`;
      const arqs = codigo.filter((f) => f.startsWith(pref));
      if (!arqs.length) return [];
      return this.coletarEsbocoMultiArquivo(arqs, limite, toItem);
    }

    return this.coletarEsbocoMultiArquivo(codigo, limite, toItem);
  }

  private coletarEsbocoMultiArquivo(
    arqs: string[],
    limite: number,
    toItem: (d: DeclaracaoInterna) => ItemEsboco,
  ): ItemEsboco[] {
    const out: ItemEsboco[] = [];
    const maxPorArquivo = arqs.length > 20 ? 6 : 20;
    for (const arq of arqs) {
      if (out.length >= limite) break;
      const decls = this.declaracoesDe(arq).filter((d) => !d.pai && d.principal);
      const exportados = decls.filter((d) => d.exportado);
      const escolhidos = (exportados.length ? exportados : decls).slice(0, maxPorArquivo);
      for (const d of escolhidos) {
        if (out.length >= limite) break;
        out.push(toItem(d));
      }
    }
    return out;
  }

  /**
   * Busca definições de um símbolo por AST/LanguageService.
   * Se o nome for ambíguo (múltiplas definições), devolve TODAS as candidatas.
   */
  def(nome: string, arquivoOpcional?: string): DefinicaoSimbolo[] {
    const alvo = nome.trim();
    if (!alvo) return [];
    const { codigo } = this.varrerArquivos();
    const arqNorm = arquivoOpcional ? normalizarRel(arquivoOpcional) : undefined;
    const escopoArqs = arqNorm
      ? codigo.filter((f) => f === arqNorm || f.startsWith(`${arqNorm}/`))
      : codigo;

    const toDef = (d: DeclaracaoInterna): DefinicaoSimbolo => ({
      arquivo: d.arquivo,
      linha: d.linha,
      coluna: d.coluna,
      nome: d.nome,
      tipo: d.tipo,
      exportado: d.exportado,
      rotulo: d.rotulo,
      terso: `${d.arquivo}:${d.linha} ${d.rotulo}`,
    });

    const candsTopo: DeclaracaoInterna[] = [];
    const candsMembro: DeclaracaoInterna[] = [];

    const ponto = alvo.indexOf(".");
    if (ponto > 0) {
      const pai = alvo.slice(0, ponto);
      const membro = alvo.slice(ponto + 1);
      for (const arq of escopoArqs) {
        const raw = this.lerTexto(arq);
        if (!raw || !raw.includes(pai) || !raw.includes(membro)) continue;
        for (const d of this.declaracoesDe(arq)) {
          if (d.pai === pai && d.nome === membro) candsMembro.push(d);
        }
      }
      return this.ordenarDefs(candsMembro.map(toDef));
    }

    for (const arq of escopoArqs) {
      const raw = this.lerTexto(arq);
      if (!raw || !raw.includes(alvo)) continue;
      for (const d of this.declaracoesDe(arq)) {
        if (d.nome !== alvo) continue;
        if (!d.pai) candsTopo.push(d);
        else candsMembro.push(d);
      }
    }

    if (candsTopo.length) return this.ordenarDefs(candsTopo.map(toDef));

    // Se informou um arquivo específico onde o símbolo é apenas importado/usado, segue `getDefinitionAtPosition`
    if (arqNorm && this._codigoSet?.has(arqNorm)) {
      const viaLs = this.defViaLanguageService(alvo, arqNorm);
      if (viaLs.length) return this.ordenarDefs(viaLs);
    }

    if (candsMembro.length) return this.ordenarDefs(candsMembro.map(toDef));

    // Fallback: re-exports nomeados com alias (`export { x as alvo }`)
    const reexports = this.buscarAliasReexport(alvo, escopoArqs);
    if (reexports.length) return this.ordenarDefs(reexports);

    return [];
  }

  private buscarAliasReexport(alvo: string, arqs: string[]): DefinicaoSimbolo[] {
    const out: DefinicaoSimbolo[] = [];
    for (const arq of arqs) {
      const raw = this.lerTexto(arq);
      if (!raw || !raw.includes(alvo)) continue;
      const sf = this.sourceFile(arq);
      if (!sf) continue;
      for (const stmt of sf.statements) {
        if (ts.isExportDeclaration(stmt) && stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
          for (const el of stmt.exportClause.elements) {
            if (el.name.text === alvo && el.propertyName) {
              const lc = linhaColuna(sf, el.name.getStart(sf));
              const rotulo = `export alias ${el.name.text}`;
              out.push({
                arquivo: arq,
                linha: lc.linha,
                coluna: lc.coluna,
                nome: alvo,
                tipo: "const",
                exportado: true,
                rotulo,
                terso: `${arq}:${lc.linha} ${rotulo}`,
              });
            }
          }
        }
      }
    }
    return out;
  }

  private defViaLanguageService(alvo: string, arqNorm: string): DefinicaoSimbolo[] {
    const sf = this.sourceFile(arqNorm);
    if (!sf) return [];
    let pos: number | undefined;
    const achar = (n: ts.Node) => {
      if (pos !== undefined) return;
      if (ts.isIdentifier(n) && n.text === alvo) {
        pos = n.getStart(sf);
        return;
      }
      ts.forEachChild(n, achar);
    };
    ts.forEachChild(sf, achar);
    if (pos === undefined) return [];

    const ls = this.criarLanguageService(this.arquivosRelevantesParaLs(alvo, [arqNorm]));
    let defs: readonly ts.DefinitionInfo[] = [];
    try {
      defs = ls.getDefinitionAtPosition(resolve(this.dirProjeto, arqNorm), pos) ?? [];
    } finally {
      ls.dispose();
    }
    const out: DefinicaoSimbolo[] = [];
    const vistos = new Set<string>();
    for (const d of defs) {
      const rel = this.dentroDoProjeto(d.fileName);
      if (!rel) continue;
      const dsf = this.sourceFile(rel);
      if (!dsf) continue;
      const lc = linhaColuna(dsf, d.textSpan.start);
      const chave = `${rel}:${lc.linha}:${lc.coluna}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      const decl = this.declaracoesDe(rel).find((x) => x.linha === lc.linha && x.nome === d.name);
      const rotulo = decl?.rotulo ?? `${d.kind} ${d.name}`;
      out.push({
        arquivo: rel,
        linha: lc.linha,
        coluna: lc.coluna,
        nome: d.name,
        tipo: decl?.tipo ?? "const",
        exportado: decl?.exportado ?? false,
        rotulo,
        terso: `${rel}:${lc.linha} ${rotulo}`,
      });
    }
    return out;
  }

  private ordenarDefs(defs: DefinicaoSimbolo[]): DefinicaoSimbolo[] {
    const vistos = new Set<string>();
    const unicos: DefinicaoSimbolo[] = [];
    for (const d of defs) {
      const k = `${d.arquivo}:${d.linha}:${d.nome}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      unicos.push(d);
    }
    return unicos.sort((a, b) => compararTexto(a.arquivo, b.arquivo) || a.linha - b.linha || a.coluna - b.coluna);
  }

  /**
   * Combina `LanguageService.findReferences` (quando o símbolo resolve) com busca textual
   * no repositório para nunca perder referências dinâmicas, rotas ou strings.
   */
  quemUsa(nome: string, arquivoOpcional?: string): ReferenciaSimbolo[] {
    const alvo = nome.trim();
    if (!alvo) return [];
    const { codigo, texto } = this.varrerArquivos();
    const arqNorm = arquivoOpcional ? normalizarRel(arquivoOpcional) : undefined;

    // 1. Localiza sementes de definição (ou uso no arquivo especificado) para consultar `findReferences`
    const sementesLs: Array<{ arquivo: string; pos: number; linha: number; start: number; end: number }> = [];
    const defSpansPorLinha = new Map<string, Array<{ start: number; end: number }>>();

    const registrarDefSpan = (arquivo: string, linha: number, start: number, end: number) => {
      const k = `${arquivo}:${linha}`;
      const list = defSpansPorLinha.get(k) ?? [];
      list.push({ start, end });
      defSpansPorLinha.set(k, list);
    };

    const arqsDef = arqNorm ? codigo.filter((f) => f === arqNorm || f.startsWith(`${arqNorm}/`)) : codigo;
    const ponto = alvo.indexOf(".");
    const nomeBusca = ponto > 0 ? alvo.slice(ponto + 1) : alvo;
    const paiBusca = ponto > 0 ? alvo.slice(0, ponto) : undefined;

    for (const arq of arqsDef) {
      const raw = this.lerTexto(arq);
      if (!raw || !raw.includes(nomeBusca)) continue;
      for (const d of this.declaracoesDe(arq)) {
        if (d.nome !== nomeBusca) continue;
        if (paiBusca && d.pai !== paiBusca) continue;
        if (!paiBusca && d.pai) continue;
        sementesLs.push({ arquivo: arq, pos: d.start, linha: d.linha, start: d.start, end: d.end });
        registrarDefSpan(arq, d.linha, d.start, d.end);
      }
    }

    // Se não houve declaração de topo, tenta membros
    if (!sementesLs.length && !paiBusca) {
      for (const arq of arqsDef) {
        const raw = this.lerTexto(arq);
        if (!raw || !raw.includes(nomeBusca)) continue;
        for (const d of this.declaracoesDe(arq)) {
          if (d.nome === nomeBusca && d.pai) {
            sementesLs.push({ arquivo: arq, pos: d.start, linha: d.linha, start: d.start, end: d.end });
            registrarDefSpan(arq, d.linha, d.start, d.end);
          }
        }
      }
    }

    // Se informou `arquivoOpcional` mas a definição está em outro arquivo, busca identificador no arquivo informado
    if (!sementesLs.length && arqNorm && this._codigoSet?.has(arqNorm)) {
      const sf = this.sourceFile(arqNorm);
      if (sf) {
        let foundPos: number | undefined;
        const achar = (n: ts.Node) => {
          if (foundPos !== undefined) return;
          if (ts.isIdentifier(n) && n.text === nomeBusca) {
            foundPos = n.getStart(sf);
            return;
          }
          ts.forEachChild(n, achar);
        };
        ts.forEachChild(sf, achar);
        if (foundPos !== undefined) {
          const lc = linhaColuna(sf, foundPos);
          sementesLs.push({ arquivo: arqNorm, pos: foundPos, linha: lc.linha, start: foundPos, end: foundPos + nomeBusca.length });
        }
      }
    }

    // 2. Consulta `LanguageService.findReferences` apenas nos arquivos relevantes
    const astPorLinha = new Map<string, ReferenciaSimbolo>();
    if (sementesLs.length) {
      const relevantes = this.arquivosRelevantesParaLs(
        nomeBusca,
        sementesLs.map((s) => s.arquivo),
      );
      const ls = this.criarLanguageService(relevantes);
      try {
        for (const s of sementesLs) {
          const abs = resolve(this.dirProjeto, s.arquivo);
          let refGroups: ts.ReferencedSymbol[] | undefined;
          try {
            refGroups = ls.findReferences(abs, s.pos);
          } catch {
            refGroups = undefined;
          }
          if (!refGroups) continue;
          for (const grp of refGroups) {
            for (const ref of grp.references) {
              const rel = this.dentroDoProjeto(ref.fileName);
              if (!rel) continue;
              const sf = this.sourceFile(rel);
              const rawText = this.lerTexto(rel);
              if (!sf || rawText === undefined) continue;
              const lc = linhaColuna(sf, ref.textSpan.start);
              if (ref.isDefinition) {
                registrarDefSpan(rel, lc.linha, ref.textSpan.start, ref.textSpan.start + ref.textSpan.length);
                continue;
              }
              const k = `${rel}:${lc.linha}`;
              if (astPorLinha.has(k)) continue;
              const linhas = rawText.split(/\r?\n/);
              const trecho = clip(linhas[lc.linha - 1] ?? "");
              const rotulo = trecho;
              astPorLinha.set(k, {
                arquivo: rel,
                linha: lc.linha,
                coluna: lc.coluna,
                trecho,
                rotulo,
                somenteTexto: false,
                terso: `${rel}:${lc.linha} ${rotulo}`,
              });
            }
          }
        }
      } finally {
        ls.dispose();
      }
    }

    // 3. Busca textual complementar em todos os arquivos legíveis do repositório
    const ehIdent = /^[A-Za-z_$][\w$]*$/.test(nomeBusca);
    const reTexto = ehIdent
      ? new RegExp(`(?<![\\w$])${escapeRegex(nomeBusca)}(?![\\w$])`, "g")
      : new RegExp(escapeRegex(alvo), "g");

    const textRefs: ReferenciaSimbolo[] = [];
    for (const rel of texto) {
      const raw = this.lerTexto(rel);
      if (!raw || !raw.includes(ehIdent ? nomeBusca : alvo)) continue;
      const linhas = raw.split(/\r?\n/);
      let offsetLinha = 0;

      for (let i = 0; i < linhas.length; i++) {
        const linhaTexto = linhas[i];
        const numLinha = i + 1;
        const lineStart = offsetLinha;
        // Avança offset considerando `\n` ou `\r\n`
        offsetLinha += linhaTexto.length + (raw[lineStart + linhaTexto.length] === "\r" ? 2 : 1);

        const k = `${rel}:${numLinha}`;
        if (astPorLinha.has(k)) continue;

        reTexto.lastIndex = 0;
        let match: RegExpExecArray | null;
        let colunaEncontrada: number | undefined;
        const defsDaLinha = defSpansPorLinha.get(k);

        while ((match = reTexto.exec(linhaTexto)) !== null) {
          const absStart = lineStart + match.index;
          const absEnd = absStart + match[0].length;
          // Ignora exatamente o identificador da própria declaração
          if (defsDaLinha && defsDaLinha.some((sp) => absStart >= sp.start && absEnd <= sp.end)) {
            continue;
          }
          colunaEncontrada = match.index + 1;
          break;
        }

        if (colunaEncontrada !== undefined) {
          const trecho = clip(linhaTexto);
          const rotulo = `[texto] ${trecho}`;
          textRefs.push({
            arquivo: rel,
            linha: numLinha,
            coluna: colunaEncontrada,
            trecho,
            rotulo,
            somenteTexto: true,
            terso: `${rel}:${numLinha} ${rotulo}`,
          });
        }
      }
    }

    const astRefs = [...astPorLinha.values()].sort(
      (a, b) => compararTexto(a.arquivo, b.arquivo) || a.linha - b.linha || a.coluna - b.coluna,
    );
    textRefs.sort(
      (a, b) => compararTexto(a.arquivo, b.arquivo) || a.linha - b.linha || a.coluna - b.coluna,
    );
    return [...astRefs, ...textRefs];
  }

  /**
   * Constrói o grafo de imports locais do projeto.
   * Empate/ambiguidade na resolução não cria aresta.
   */
  grafoImports(): GrafoImports {
    if (this._grafo) return this._grafo;
    const arquivos = this.varrerArquivos().codigo;
    const arestas: ArestaImport[] = [];
    const porOrigemSet = new Map<string, Set<string>>();
    const porDestinoSet = new Map<string, Set<string>>();
    const porOrigemRuntimeSet = new Map<string, Set<string>>();

    for (const arq of arquivos) {
      porOrigemSet.set(arq, new Set());
      porDestinoSet.set(arq, new Set());
      porOrigemRuntimeSet.set(arq, new Set());
    }

    for (const arq of arquivos) {
      const raw = this.lerTexto(arq);
      if (!raw || (!raw.includes("import") && !raw.includes("export") && !raw.includes("require"))) continue;
      const sf = this.sourceFile(arq);
      if (!sf) continue;
      for (const raw of extrairImportsArquivo(sf)) {
        const res = this.resolverImportLocal(arq, raw.especificador);
        const aresta: ArestaImport = {
          origem: arq,
          especificador: raw.especificador,
          ...(res.destino ? { destino: res.destino } : {}),
          linha: raw.linha,
          tipo: raw.tipo,
          local: res.local,
          ...(res.ambiguo ? { ambiguo: true } : {}),
          ...(res.asset ? { asset: true } : {}),
          somenteTipo: raw.somenteTipo,
          nomesImportados: raw.nomesImportados,
        };
        arestas.push(aresta);

        if (res.local && res.destino && !res.asset && res.destino !== arq) {
          porOrigemSet.get(arq)?.add(res.destino);
          if (!porDestinoSet.has(res.destino)) porDestinoSet.set(res.destino, new Set());
          porDestinoSet.get(res.destino)!.add(arq);
          if (!raw.somenteTipo) {
            porOrigemRuntimeSet.get(arq)?.add(res.destino);
          }
        }
      }
    }

    const toSorted = (m: Map<string, Set<string>>): Map<string, string[]> => {
      const out = new Map<string, string[]>();
      for (const [k, v] of m.entries()) {
        out.set(k, [...v].sort(compararTexto));
      }
      return out;
    };

    this._grafo = {
      arquivos,
      arestas,
      porOrigem: toSorted(porOrigemSet),
      porDestino: toSorted(porDestinoSet),
      porOrigemRuntime: toSorted(porOrigemRuntimeSet),
    };
    return this._grafo;
  }

  /**
   * Exportações efetivas de um arquivo de código (incluindo `export * from "..."` local).
   */
  exportacoesDoArquivo(rel: string, visitados = new Set<string>()): ExportacoesArquivo {
    const norm = normalizarRel(rel);
    if (visitados.has(norm)) {
      return { nomes: new Set(), reexportsStar: [], temExportStarDesconhecido: false, dinamico: false };
    }
    visitados.add(norm);
    const sf = this.sourceFile(norm);
    if (!sf) {
      return { nomes: new Set(), reexportsStar: [], temExportStarDesconhecido: false, dinamico: false };
    }
    const dir = extrairExportacoesDiretas(sf);
    const nomes = new Set(dir.nomes);
    const reexportsStar: string[] = [];
    let temExportStarDesconhecido = false;
    let dinamico = dir.dinamico;

    for (const spec of dir.reexportsStarSpec) {
      const res = this.resolverImportLocal(norm, spec);
      if (!res.local || !res.destino || res.asset) {
        temExportStarDesconhecido = true;
        continue;
      }
      reexportsStar.push(res.destino);
      const sub = this.exportacoesDoArquivo(res.destino, visitados);
      for (const n of sub.nomes) {
        if (n !== "default") nomes.add(n);
      }
      if (sub.temExportStarDesconhecido) temExportStarDesconhecido = true;
      if (sub.dinamico) dinamico = true;
    }

    return { nomes, reexportsStar, temExportStarDesconhecido, dinamico };
  }

  /**
   * Travessia reversa de imports/chamadores até `profundidade` (padrão 2 níveis).
   * Aceita caminhos relativos de arquivos ou nomes de símbolos.
   */
  afetados(arquivosOuSimbolos: readonly string[], profundidade = 2): ResultadoAfetados {
    const profMax = Math.max(0, Math.floor(profundidade));
    const grafo = this.grafoImports();
    const codigoSet = this._codigoSet!;
    const sementesSet = new Set<string>();
    const chamadoresDiretos = new Map<string, { linha: number; origem: string }>();

    for (const raw of arquivosOuSimbolos) {
      const item = raw.trim();
      if (!item) continue;
      const norm = normalizarRel(item);
      if (codigoSet.has(norm)) {
        sementesSet.add(norm);
        continue;
      }
      // Resolve como nome de símbolo
      const defs = this.def(item);
      for (const d of defs) sementesSet.add(d.arquivo);
      if (defs.length) {
        for (const ref of this.quemUsa(item)) {
          if (!ref.somenteTexto && !sementesSet.has(ref.arquivo)) {
            if (!chamadoresDiretos.has(ref.arquivo)) {
              chamadoresDiretos.set(ref.arquivo, { linha: ref.linha, origem: defs[0].arquivo });
            }
          }
        }
      }
    }

    const sementes = [...sementesSet].sort(compararTexto);
    if (!sementes.length || profMax === 0) {
      return { sementes, profundidadeMax: profMax, itens: [], arquivos: [] };
    }

    // Mapa auxiliar (origem -> destino -> primeira linha de import)
    const linhaImport = new Map<string, number>();
    for (const a of grafo.arestas) {
      if (!a.destino || a.asset) continue;
      const k = `${a.origem}->${a.destino}`;
      if (!linhaImport.has(k)) linhaImport.set(k, a.linha);
    }

    const visitados = new Map<string, { profundidade: number; caminho: string[]; linha: number }>();
    const fila: string[] = [];

    for (const s of sementes) {
      visitados.set(s, { profundidade: 0, caminho: [s], linha: 1 });
      fila.push(s);
    }

    let idx = 0;
    while (idx < fila.length) {
      const atual = fila[idx++];
      const info = visitados.get(atual)!;
      if (info.profundidade >= profMax) continue;

      const dependentes = grafo.porDestino.get(atual) ?? [];
      for (const dep of dependentes) {
        if (visitados.has(dep)) continue;
        const linha = linhaImport.get(`${dep}->${atual}`) ?? 1;
        visitados.set(dep, {
          profundidade: info.profundidade + 1,
          caminho: [...info.caminho, dep],
          linha,
        });
        fila.push(dep);
      }
    }

    // Garante eventuais chamadores diretos achados via LanguageService (nível 1)
    for (const [arq, meta] of chamadoresDiretos.entries()) {
      if (visitados.has(arq)) continue;
      visitados.set(arq, {
        profundidade: 1,
        caminho: [meta.origem, arq],
        linha: meta.linha,
      });
    }

    const itens: ItemAfetado[] = [];
    for (const [arquivo, info] of visitados.entries()) {
      if (info.profundidade === 0) continue;
      const via = info.caminho.join(" -> ");
      itens.push({
        arquivo,
        linha: info.linha,
        profundidade: info.profundidade,
        caminho: info.caminho,
        terso: `${arquivo}:${info.linha} afetado (nível ${info.profundidade}, via ${via})`,
      });
    }

    itens.sort((a, b) => a.profundidade - b.profundidade || compararTexto(a.arquivo, b.arquivo));
    return {
      sementes,
      profundidadeMax: profMax,
      itens,
      arquivos: itens.map((i) => i.arquivo),
    };
  }
}

export function criarMapaCodigo(dirProjeto: string): MapaCodigo {
  return new MapaCodigo(dirProjeto);
}
