import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import { resolveInside } from "../agent/permissions.js";
import { isBlockedEccArtifact, sanitizeEccMarkdown, verifyEccManifest } from "./ecc-sanitizer.js";

/**
 * Carregador de skills (SKILL.md ou cartões .md) de uma pasta.
 * Só lê e sanitiza texto: nunca executa nada.
 *
 * - `index()` devolve um índice pequeno (nome + descrição de 1 linha).
 * - `load(nome)` carrega o corpo sob demanda, dentro de um orçamento fixo de caracteres
 *   (acumulado em todas as cargas do mesmo carregador).
 */

export interface SkillLoaderOptions {
  /** Pasta com `*.md` ou `<skill>/SKILL.md`. */
  dir: string;
  /** Se informado, `verifyEccManifest(manifestRoot)` precisa passar; manifesto adulterado recusa o carregador. */
  manifestRoot?: string;
  /** Orçamento total de caracteres de corpos carregados (padrão 8000). */
  maxChars?: number;
  /** Tamanho máximo da descrição no índice (padrão 120). */
  maxDescriptionChars?: number;
  /** Linhas por guia (padrão: as 110 da ECC). */
  maxLines?: number;
  /** Texto que vem dentro do app: sai como está, sem o filtro de conteúdo importado, que recusa endereços e comandos como `npx`. */
  doApp?: boolean;
}

export interface SkillIndexEntry {
  name: string;
  description: string;
}

export interface LoadedSkill {
  name: string;
  content: string;
  chars: number;
  truncated: boolean;
}

export interface SkillLoader {
  index(): SkillIndexEntry[];
  /** Índice formatado, uma linha por skill (`- nome: descrição`). */
  indexText(): string;
  load(name: string): LoadedSkill;
  /** Caracteres ainda disponíveis no orçamento. */
  remaining(): number;
}

const DEFAULT_MAX_CHARS = 8_000;
const DEFAULT_DESC_CHARS = 120;
const TRUNCATION_NOTICE = "\n...[truncado]";

interface Candidate {
  name: string;
  relPath: string;
  description: string;
}

function parseFrontmatter(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  const norm = text.replace(/\r\n/g, "\n");
  if (!norm.startsWith("---\n")) return out;
  const lines = norm.split("\n");
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") break;
    const m = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:\s*(.*)$/.exec(lines[i]);
    if (m) out[m[1].toLowerCase()] = m[2].trim().replace(/^['"]|['"]$/g, "");
  }
  return out;
}

function firstBodyLine(text: string): string {
  const norm = text.replace(/\r\n/g, "\n");
  let body = norm;
  if (norm.startsWith("---\n")) {
    const end = norm.indexOf("\n---", 4);
    if (end >= 0) body = norm.slice(end + 4);
  }
  for (const line of body.split("\n")) {
    const t = line.trim().replace(/^#+\s*/, "");
    if (t) return t;
  }
  return "";
}

function oneLine(s: string, max: number): string {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, Math.max(0, max - 1))}…`;
}

function isSafeName(name: string): boolean {
  return name.length > 0 && !name.includes("..") && !/[\\/\0]/.test(name);
}

export function createSkillLoader(opts: SkillLoaderOptions): SkillLoader {
  if (!opts.dir || !existsSync(opts.dir) || !statSync(opts.dir).isDirectory()) {
    throw new Error(`Pasta de skills não encontrada: ${opts.dir}`);
  }
  if (opts.manifestRoot) {
    const res = verifyEccManifest(opts.manifestRoot);
    if (!res.ok) {
      throw new Error(`Manifesto ECC recusado: ${res.errors.join("; ")}`);
    }
  }

  const dirReal = realpathSync(opts.dir);
  const maxChars = Math.max(1, opts.maxChars ?? DEFAULT_MAX_CHARS);
  const descMax = Math.max(8, opts.maxDescriptionChars ?? DEFAULT_DESC_CHARS);
  let used = 0;

  const candidates = new Map<string, Candidate>();
  const cache = new Map<string, LoadedSkill>();

  const addCandidate = (idName: string, relPath: string) => {
    if (isBlockedEccArtifact(relPath).blocked) return;
    let raw: string;
    try {
      const abs = resolveInside(dirReal, relPath);
      if (!statSync(abs).isFile()) return;
      raw = readFileSync(abs, "utf8");
    } catch {
      return;
    }
    const fm = parseFrontmatter(raw);
    const name = fm.name || fm.id || idName;
    if (!isSafeName(name) || candidates.has(name)) return;
    const description = oneLine(fm.description || fm.title || firstBodyLine(raw) || name, descMax);
    candidates.set(name, { name, relPath, description });
  };

  const entries = readdirSync(dirReal, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    if (e.isFile() && e.name.toLowerCase().endsWith(".md") && e.name.toLowerCase() !== "readme.md") {
      addCandidate(e.name.replace(/\.md$/i, ""), e.name);
    } else if (e.isDirectory() && isSafeName(e.name)) {
      const skillFile = join(dirReal, e.name, "SKILL.md");
      if (existsSync(skillFile)) addCandidate(e.name, `${e.name}/SKILL.md`);
    }
  }

  return {
    index() {
      return [...candidates.values()]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ name, description }) => ({ name, description }));
    },
    indexText() {
      return this.index()
        .map((e) => `- ${e.name}: ${e.description}`)
        .join("\n");
    },
    load(name: string): LoadedSkill {
      if (!isSafeName(name)) throw new Error(`Nome de skill inválido: ${name}`);
      const cached = cache.get(name);
      if (cached) return cached;
      const cand = candidates.get(name);
      if (!cand) throw new Error(`Skill desconhecida: ${name}`);

      const left = maxChars - used;
      if (left <= 0) throw new Error(`Orçamento de skills esgotado (${maxChars} caracteres)`);

      const abs = resolveInside(dirReal, cand.relPath);
      const raw = readFileSync(abs, "utf8");
      let content = opts.doApp ? raw.replace(/\r\n/g, "\n").trim() : sanitizeEccMarkdown(cand.relPath, raw, opts.maxLines ? { maxLines: opts.maxLines } : undefined).clean;
      let truncated = false;
      if (content.length > left) {
        const keep = left - TRUNCATION_NOTICE.length;
        content = keep > 0 ? `${content.slice(0, keep)}${TRUNCATION_NOTICE}` : content.slice(0, left);
        truncated = true;
      }
      used += content.length;
      const result: LoadedSkill = { name, content, chars: content.length, truncated };
      cache.set(name, result);
      return result;
    },
    remaining() {
      return Math.max(0, maxChars - used);
    },
  };
}
