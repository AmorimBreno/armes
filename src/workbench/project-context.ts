import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, posix, relative } from "node:path";
import { isInside, isWindowsAbsolute, resolveInside } from "../agent/permissions.js";

export interface LoadProjectContextOptions {
  /** Limite máximo de caracteres do bloco retornado (padrão: 12_000). */
  maxChars?: number;
}

export interface ProjectContextResult {
  /** Bloco estático `<memoria_projeto>...</memoria_projeto>` pronto para prefixo cacheável, ou `""` se vazio. */
  block: string;
  /** Caminhos relativos (formato POSIX) dos arquivos efetivamente carregados, em ordem determinística. */
  files: string[];
  /** Tamanho final em caracteres de `block`. */
  chars: number;
  /** Indica se o conteúdo precisou ser truncado pelo orçamento `maxChars`. */
  truncated: boolean;
}

const DEFAULT_MAX_CHARS = 12_000;
const ENTRY_CANDIDATES = ["AGENTS.md", "CLAUDE.md", ".claude/CLAUDE.md"] as const;
const OPEN_TAG = "<memoria_projeto>\n";
const CLOSE_TAG = "\n</memoria_projeto>";
const TRUNCATION_NOTICE = "\n...[truncado]";

/**
 * Verifica se um caminho relativo dentro do projeto referencia segredo ou interno proibido
 * (`.env`, `.env.*` exceto `.env.example`, `.git/**`, `*.pem`, `*.key`, chaves privadas).
 */
export function isBlockedProjectContextPath(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!norm) return true;
  const segments = norm.split("/");
  for (const seg of segments) {
    if (seg.toLowerCase() === ".git") return true;
  }
  const base = basename(norm).toLowerCase();
  if (base === ".env") return true;
  if (base.startsWith(".env.") && base !== ".env.example") return true;
  if (base.endsWith(".pem") || base.endsWith(".key") || base.endsWith(".p12") || base.endsWith(".pfx")) {
    return true;
  }
  if (base === "id_rsa" || base === "id_ed25519" || base === "id_ecdsa" || base === "id_dsa") {
    return true;
  }
  return false;
}

function toPosixRel(rootReal: string, targetAbs: string): string {
  return relative(rootReal, targetAbs).replace(/\\/g, "/");
}

/**
 * Tenta resolver um alvo de diretiva `@caminho/arquivo.md` com validação estrita:
 * - Impede fuga por `../`, caminhos absolutos ou symlinks para fora de `projectRoot`.
 * - Bloqueia `.env`, `.env.*` (exceto `.env.example`), `.git/**`, `*.pem`, `*.key` tanto no caminho lógico quanto no realpath.
 */
function resolveSafeInclude(
  rootReal: string,
  currentRelPosix: string,
  rawTarget: string,
): { realFile: string; relPosix: string } | null {
  const target = rawTarget.trim();
  if (!target || target.includes("\0")) return null;
  if (target.startsWith("/") || target.startsWith("~") || isWindowsAbsolute(target)) return null;

  // Bloqueio imediato se o texto bruto já aponta para arquivo sensível
  const rawBase = basename(target.replace(/\\/g, "/")).toLowerCase();
  if (rawBase === ".env" || (rawBase.startsWith(".env.") && rawBase !== ".env.example")) return null;
  if (rawBase.endsWith(".pem") || rawBase.endsWith(".key")) return null;

  const currentDir = posix.dirname(currentRelPosix);
  const candidates: string[] = [];
  if (target.startsWith("./") || target.startsWith("../")) {
    candidates.push(posix.join(currentDir, target.replace(/\\/g, "/")));
  } else {
    candidates.push(target.replace(/\\/g, "/"));
    if (currentDir && currentDir !== ".") {
      candidates.push(posix.join(currentDir, target.replace(/\\/g, "/")));
    }
  }

  for (const candidate of candidates) {
    let resolved: string;
    try {
      resolved = resolveInside(rootReal, candidate);
    } catch {
      continue;
    }

    const logicalRel = toPosixRel(rootReal, resolved);
    if (isBlockedProjectContextPath(logicalRel)) return null;
    if (!existsSync(resolved)) continue;

    let realFile: string;
    try {
      realFile = realpathSync(resolved);
    } catch {
      continue;
    }
    if (!isInside(rootReal, realFile)) return null;

    const realRel = toPosixRel(rootReal, realFile);
    if (isBlockedProjectContextPath(realRel)) return null;

    try {
      if (!statSync(realFile).isFile()) continue;
    } catch {
      continue;
    }

    return { realFile, relPosix: realRel };
  }

  return null;
}

function expandContextFile(
  rootReal: string,
  realFile: string,
  relPosix: string,
  seen: Set<string>,
  loadedFiles: string[],
): string {
  seen.add(realFile);
  loadedFiles.push(relPosix);

  const raw = readFileSync(realFile, "utf8").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = raw.split("\n");
  const outLines: string[] = [];
  let inFence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      outLines.push(line);
      continue;
    }
    if (inFence) {
      outLines.push(line);
      continue;
    }

    // Caso 1: linha é uma diretiva de inclusão isolada (`@docs/regras.md` ou `- @docs/regras.md`)
    const standaloneMatch = /^(?:[-*]\s+)?@([^\s,;()<>'"`]+)\s*$/.exec(trimmed);
    if (standaloneMatch) {
      const targetToken = standaloneMatch[1];
      const inc = resolveSafeInclude(rootReal, relPosix, targetToken);
      if (inc) {
        if (!seen.has(inc.realFile)) {
          const childBody = expandContextFile(rootReal, inc.realFile, inc.relPosix, seen, loadedFiles);
          if (childBody) {
            outLines.push(`### [${inc.relPosix}]\n${childBody}`);
          }
        }
      }
      // Se foi bloqueado (ex.: @../../foradaraiz.txt ou @.env) ou já visto, ignora sem vazar nem falhar
      continue;
    }

    // Caso 2: menções inline `@caminho/arquivo.md` dentro de uma frase
    outLines.push(line);
    const inlineMatches = line.matchAll(/(?:^|(?<=\s))@([^\s,;()<>'"`]+)/g);
    for (const m of inlineMatches) {
      const cleanedToken = m[1].replace(/[.:;!?]+$/, "");
      const inc = resolveSafeInclude(rootReal, relPosix, cleanedToken);
      if (inc && !seen.has(inc.realFile)) {
        const childBody = expandContextFile(rootReal, inc.realFile, inc.relPosix, seen, loadedFiles);
        if (childBody) {
          outLines.push(`### [${inc.relPosix}]\n${childBody}`);
        }
      }
    }
  }

  return outLines.join("\n").trim();
}

/**
 * Carrega a memória estática do projeto (`AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`)
 * expandindo inclusões `@caminho/relativo.md` seguras dentro de `projectRoot`.
 * Sem timestamps nem dados voláteis para preservar 100% do `stablePrefix` de KV-cache.
 */
export function loadProjectContext(
  projectRoot: string,
  opts?: LoadProjectContextOptions,
): ProjectContextResult {
  const maxChars = Math.max(64, opts?.maxChars ?? DEFAULT_MAX_CHARS);
  if (!projectRoot || !existsSync(projectRoot)) {
    return { block: "", files: [], chars: 0, truncated: false };
  }

  let rootReal: string;
  try {
    rootReal = realpathSync(projectRoot);
  } catch {
    return { block: "", files: [], chars: 0, truncated: false };
  }

  const seen = new Set<string>();
  const loadedFiles: string[] = [];
  const sections: string[] = [];

  for (const candidate of ENTRY_CANDIDATES) {
    let resolved: string;
    try {
      resolved = resolveInside(rootReal, candidate);
    } catch {
      continue;
    }
    if (!existsSync(resolved)) continue;

    let realFile: string;
    try {
      realFile = realpathSync(resolved);
    } catch {
      continue;
    }
    if (!isInside(rootReal, realFile)) continue;

    const relPosix = toPosixRel(rootReal, realFile);
    if (isBlockedProjectContextPath(relPosix)) continue;
    if (seen.has(realFile)) continue;

    try {
      if (!statSync(realFile).isFile()) continue;
    } catch {
      continue;
    }

    const content = expandContextFile(rootReal, realFile, relPosix, seen, loadedFiles);
    sections.push(`## [${relPosix}]\n${content}`);
  }

  if (loadedFiles.length === 0) {
    return { block: "", files: [], chars: 0, truncated: false };
  }

  const body = sections.join("\n\n").trim();
  const wrapperLen = OPEN_TAG.length + CLOSE_TAG.length;

  if (wrapperLen + body.length <= maxChars) {
    const block = `${OPEN_TAG}${body}${CLOSE_TAG}`;
    return { block, files: loadedFiles, chars: block.length, truncated: false };
  }

  const allowedWithNotice = maxChars - wrapperLen - TRUNCATION_NOTICE.length;
  const slicedBody =
    allowedWithNotice > 0
      ? `${body.slice(0, allowedWithNotice)}${TRUNCATION_NOTICE}`
      : body.slice(0, Math.max(0, maxChars - wrapperLen));
  const block = `${OPEN_TAG}${slicedBody}${CLOSE_TAG}`;
  return {
    block,
    files: loadedFiles,
    chars: block.length,
    truncated: true,
  };
}
