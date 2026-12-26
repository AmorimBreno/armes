import { closeSync, existsSync, lstatSync, openSync, readFileSync, readSync, readdirSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";

/**
 * Árvore e leitura de arquivos da pasta de um projeto, sem nunca sair dela.
 *
 * Recusa: caminho absoluto (POSIX, unidade do Windows, UNC), segmento `..`, byte nulo e qualquer link simbólico ou
 * junção no caminho (cada segmento passa por `lstat`). Erros saem como `ProjectFileError` com mensagem em
 * português e sem o caminho absoluto da máquina.
 */

/** Pastas que nunca aparecem na árvore (nem são lidas por `readProjectFile`). */
export const TREE_IGNORE = new Set([".git", ".armes", "node_modules"]);

/** O que o Armes põe no `.gitignore` quando a pasta é um repositório Git: as pastas dele, e as senhas do projeto fora do repositório (o modelo sem senha entra). */
export const IGNORE_DAS_PASTAS = [".armes/", ".scratch/"];
export const IGNORE_DAS_SENHAS = [".env*", "!.env.example", "!.env.exemplo", "!.env.sample", "!.env.template"];

/** Só tem linhas do Armes: versões antigas criavam este arquivo em toda pasta, e sem Git ele não serve a ninguém, então a árvore não o mostra. */
function gitignoreSoDoArmes(arq: string): boolean {
  try {
    if (lstatSync(arq).size > 1024) return false;
    const linhas = readFileSync(arq, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return linhas.length > 0 && linhas.every((l) => IGNORE_DAS_PASTAS.includes(l) || IGNORE_DAS_SENHAS.includes(l));
  } catch {
    return false;
  }
}

/** Nome como o Windows compara: minúsculas, sem ponto/espaço no fim e sem fluxo NTFS (`.ARMES.`, `.Git::$DATA`). */
export function normName(name: string): string {
  return name.toLowerCase().replace(/:.*$/, "").replace(/[. ]+$/, "");
}
/** `.git` em qualquer nível ou `.armes`/`node_modules` na raiz, sem diferenciar maiúsculas. */
function isProtected(parts: string[]): boolean {
  const n = parts.map(normName);
  return TREE_IGNORE.has(n[0]) || n.includes(".git") || n.includes(".armes");
}

export interface TreeNode {
  name: string;
  type: "dir" | "file";
  children?: TreeNode[];
  /** a pasta tem mais conteúdo do que o limite de profundidade ou de itens deixou listar */
  truncated?: boolean;
}

export class ProjectFileError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 413 | 415 = 400,
  ) {
    super(message);
    this.name = "ProjectFileError";
  }
}

/** Valida e resolve `rel` dentro de `root`. Devolve o caminho absoluto e o relativo normalizado (com `/`). */
export function safeResolve(root: string, rel: string): { abs: string; rel: string } {
  if (typeof rel !== "string" || !rel.trim()) throw new ProjectFileError("informe o caminho do arquivo (path)");
  if (rel.includes("\0")) throw new ProjectFileError("caminho inválido");
  if (rel.length > 1024) throw new ProjectFileError("caminho longo demais");
  if (isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || /^[\\/]/.test(rel)) throw new ProjectFileError("caminho absoluto não é aceito: use um caminho relativo à pasta do projeto", 403);
  const parts = rel.split(/[\\/]+/).filter((p) => p && p !== ".");
  if (parts.some((p) => p === "..")) throw new ProjectFileError("caminho com .. não é aceito", 403);
  if (!parts.length) throw new ProjectFileError("informe o caminho do arquivo (path)");
  if (isProtected(parts)) throw new ProjectFileError("pasta protegida", 403);
  const base = resolve(root);
  let cur = base;
  for (const p of parts) {
    cur = join(cur, p);
    let st;
    try {
      st = lstatSync(cur);
    } catch {
      throw new ProjectFileError("arquivo não encontrado", 404);
    }
    if (st.isSymbolicLink()) throw new ProjectFileError("links simbólicos não são seguidos", 403);
    // link físico: o mesmo conteúdo pode estar fora da pasta (ex.: `mklink /H x C:\fora\segredo`)
    if (st.isFile() && st.nlink > 1) throw new ProjectFileError("arquivo com link físico não é servido", 403);
  }
  // defesa extra (junções no Windows nem sempre aparecem como link): o caminho real precisa ficar dentro da pasta
  const real = realpathSync(cur);
  const r = relative(realpathSync(base), real);
  if (r.startsWith("..") || isAbsolute(r)) throw new ProjectFileError("caminho fora da pasta do projeto", 403);
  return { abs: cur, rel: parts.join("/") };
}

/**
 * Árvore da pasta (formato do front: `{ name, type, children }`), pastas primeiro e em ordem alfabética. Ignora
 * `.git`, `.armes`, `node_modules`, links simbólicos e o `.gitignore` que o Armes deixou numa pasta sem Git. Limites: profundidade e total de itens.
 */
export function listTree(root: string, opts: { maxDepth?: number; maxItems?: number } = {}): { tree: TreeNode[]; truncated: boolean; count: number } {
  const maxDepth = opts.maxDepth ?? 6;
  const maxItems = opts.maxItems ?? 2000;
  let count = 0;
  let truncated = false;
  const walk = (dir: string, depth: number): TreeNode[] => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    entries = entries
      .filter((e) => !TREE_IGNORE.has(normName(e.name)) && !e.isSymbolicLink() && (e.isDirectory() || e.isFile()))
      .filter((e) => !(depth === 0 && e.name === ".gitignore" && !existsSync(join(dir, ".git")) && gitignoreSoDoArmes(join(dir, e.name))))
      .sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1));
    const out: TreeNode[] = [];
    for (const e of entries) {
      if (count >= maxItems) {
        truncated = true;
        break;
      }
      count++;
      if (e.isDirectory()) {
        const node: TreeNode = { name: e.name, type: "dir" };
        if (depth + 1 >= maxDepth) {
          node.children = [];
          node.truncated = true;
          truncated = true;
        } else node.children = walk(join(dir, e.name), depth + 1);
        out.push(node);
      } else out.push({ name: e.name, type: "file" });
    }
    return out;
  };
  const tree = walk(resolve(root), 0);
  return { tree, truncated, count };
}

/** Lê um arquivo de texto do projeto (até `maxBytes`; o resto é cortado e marcado). Arquivo binário é recusado. */
export function readProjectFile(root: string, rel: string, maxBytes = 256 * 1024): { path: string; size: number; content: string; truncated: boolean } {
  const { abs, rel: clean } = safeResolve(root, rel);
  const st = lstatSync(abs);
  if (st.isDirectory()) throw new ProjectFileError("o caminho é uma pasta: use a árvore (tree)");
  if (!st.isFile()) throw new ProjectFileError("não é um arquivo comum", 403);
  const n = Math.min(st.size, maxBytes);
  const buf = Buffer.alloc(n);
  const fd = openSync(abs, "r");
  try {
    readSync(fd, buf, 0, n, 0);
  } finally {
    closeSync(fd);
  }
  if (buf.subarray(0, 8192).includes(0)) throw new ProjectFileError("arquivo binário: só arquivos de texto são lidos", 415);
  return { path: clean, size: st.size, content: buf.toString("utf8"), truncated: st.size > maxBytes };
}
