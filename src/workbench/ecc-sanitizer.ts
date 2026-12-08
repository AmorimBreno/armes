import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { resolveInside } from "../agent/permissions.js";

export interface EccBlockRule {
  readonly pattern: string;
  readonly kind: "file" | "ext";
  readonly reason: string;
}

/**
 * Lista explícita de artefatos do ECC bloqueados na importação Zero-Execução do Armes.
 */
export const ECC_BLOCKLIST: readonly EccBlockRule[] = [
  {
    pattern: "architect.md",
    kind: "file",
    reason: "empurra microsserviços cedo demais e viola a diretriz monólito-modular-primeiro",
  },
  {
    pattern: "hooks.json",
    kind: "file",
    reason: "hooks automáticos executáveis são proibidos na política zero-execução",
  },
  {
    pattern: ".mcp.json",
    kind: "file",
    reason: "configuração de servidores MCP externos é proibida na importação",
  },
  {
    pattern: "mcp.json",
    kind: "file",
    reason: "configuração de servidores MCP externos é proibida na importação",
  },
  {
    pattern: ".sh",
    kind: "ext",
    reason: "script shell executável proibido (.sh)",
  },
  {
    pattern: ".ps1",
    kind: "ext",
    reason: "script PowerShell executável proibido (.ps1)",
  },
  {
    pattern: ".cmd",
    kind: "ext",
    reason: "script de comando Windows executável proibido (.cmd)",
  },
  {
    pattern: ".bat",
    kind: "ext",
    reason: "script Batch executável proibido (.bat)",
  },
  {
    pattern: ".exe",
    kind: "ext",
    reason: "binário executável proibido (.exe)",
  },
  {
    pattern: ".py",
    kind: "ext",
    reason: "script Python executável proibido (.py)",
  },
  {
    pattern: ".js",
    kind: "ext",
    reason: "script JavaScript executável proibido (.js)",
  },
  {
    pattern: ".mjs",
    kind: "ext",
    reason: "script ESM executável proibido (.mjs)",
  },
  {
    pattern: ".cjs",
    kind: "ext",
    reason: "script CommonJS executável proibido (.cjs)",
  },
] as const;

const DANGEROUS_FRONTMATTER_KEYS = new Set([
  "hooks",
  "command",
  "commands",
  "mcpservers",
  "mcp_servers",
  "script",
  "scripts",
  "bash",
  "pretooluse",
  "pre_tool_use",
  "posttooluse",
  "post_tool_use",
  "autorun",
  "auto_run",
]);

export interface SanitizeEccOptions {
  /** Limite máximo de linhas do cartão sanitizado (padrão: 110). */
  maxLines?: number;
}

export interface SanitizedEccResult {
  clean: string;
  stripped: string[];
  sha256: string;
  lines: number;
  estTokens: number;
}

export interface EccManifestItem {
  id: string;
  path: string;
  sha256: string;
  lines: number;
  estTokens: number;
  title?: string;
}

export interface EccManifest {
  schemaVersion: number;
  source: string;
  license: string;
  zeroExecutionPolicy: boolean;
  items: EccManifestItem[];
}

export interface VerifyEccManifestResult {
  ok: boolean;
  errors: string[];
  items: number;
}

/**
 * Verifica se um caminho ou nome de arquivo pertence à blocklist do ECC.
 */
export function isBlockedEccArtifact(pathOrName: string): { blocked: boolean; reason?: string } {
  const norm = pathOrName.replace(/\\/g, "/").trim();
  const base = basename(norm).toLowerCase();
  if (!base) {
    return { blocked: true, reason: "nome de artefato vazio" };
  }

  for (const rule of ECC_BLOCKLIST) {
    const pat = rule.pattern.toLowerCase();
    if (rule.kind === "file" && base === pat) {
      return { blocked: true, reason: rule.reason };
    }
    if (rule.kind === "ext" && base.endsWith(pat)) {
      return { blocked: true, reason: rule.reason };
    }
  }

  return { blocked: false };
}

function stripDangerousFrontmatter(text: string): { content: string; stripped: string[] } {
  const stripped: string[] = [];
  if (!text.startsWith("---\n")) {
    return { content: text, stripped };
  }

  const lines = text.split("\n");
  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      endIdx = i;
      break;
    }
  }
  if (endIdx < 0) {
    return { content: text, stripped };
  }

  const fmLines = lines.slice(1, endIdx);
  const restLines = lines.slice(endIdx + 1);
  const keptFmLines: string[] = [];
  let skippingBlock = false;

  for (const line of fmLines) {
    const topKeyMatch = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:/.exec(line);
    if (topKeyMatch) {
      const key = topKeyMatch[1];
      if (DANGEROUS_FRONTMATTER_KEYS.has(key.toLowerCase())) {
        if (!stripped.includes(key)) stripped.push(key);
        skippingBlock = true;
        continue;
      }
      skippingBlock = false;
      keptFmLines.push(line);
      continue;
    }

    if (skippingBlock) {
      // Continuação indentada, item de lista YAML ou linha vazia dentro do bloco removido
      if (line.trim() === "" || /^[ \t]/.test(line) || /^\s*-\s/.test(line) || /^\s*#/.test(line)) {
        continue;
      }
      skippingBlock = false;
    }

    keptFmLines.push(line);
  }

  const hasSafeKeys = keptFmLines.some((l) => l.trim() !== "" && !l.trim().startsWith("#"));
  const body = restLines.join("\n").replace(/^\n+/, "");
  if (!hasSafeKeys) {
    return { content: body, stripped };
  }

  return {
    content: ["---", ...keptFmLines, "---", body].join("\n"),
    stripped,
  };
}

/**
 * Sanitiza um artefato Markdown do ECC sob política Zero-Execução:
 * - Rejeita imediatamente itens em `ECC_BLOCKLIST` (como `architect.md` e scripts).
 * - Remove chaves executáveis de frontmatter YAML (`hooks`, `mcpServers`, `command`, etc.).
 * - Remove comentários HTML `<!-- ... -->` contra prompt injection invisível.
 * - Impõe orçamento máximo de linhas (`maxLines ?? 110`).
 */
export function sanitizeEccMarkdown(
  pathOrName: string,
  raw: string,
  opts?: SanitizeEccOptions,
): SanitizedEccResult {
  const check = isBlockedEccArtifact(pathOrName);
  if (check.blocked) {
    throw new Error(`Artefato ECC bloqueado (${pathOrName}): ${check.reason}`);
  }

  const maxLines = Math.max(1, opts?.maxLines ?? 110);
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // 1. Remove comentários HTML (fechados e eventuais abertos até EOF)
  const withoutHtmlComments = normalized
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!--[\s\S]*$/g, "");

  // 2. Remove chaves executáveis/perigosas do frontmatter YAML
  const { content: withoutDangerousFm, stripped } = stripDangerousFrontmatter(
    withoutHtmlComments.trimStart(),
  );

  // 3. Normaliza excesso de linhas em branco consecutivas e espaços à direita
  const collapsed = withoutDangerousFm
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const rawLines = collapsed === "" ? [] : collapsed.split("\n");
  const boundedLines = rawLines.slice(0, maxLines);
  const clean = boundedLines.join("\n");
  const sha256 = createHash("sha256").update(clean, "utf8").digest("hex");
  const lines = boundedLines.length;
  const estTokens = Math.ceil(clean.length / 4);

  return {
    clean,
    stripped,
    sha256,
    lines,
    estTokens,
  };
}

function scanBlockedFilesInTree(rootDir: string, currentDir: string, errors: string[]): void {
  const entries = readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = join(currentDir, entry.name);
    const rel = relative(rootDir, abs).replace(/\\/g, "/");
    if (entry.isDirectory()) {
      scanBlockedFilesInTree(rootDir, abs, errors);
      continue;
    }
    const check = isBlockedEccArtifact(rel);
    if (check.blocked) {
      errors.push(`Arquivo proibido encontrado em ${rel}: ${check.reason}`);
    }
  }
}

/**
 * Verifica a integridade completa do diretório `bancadas/ecc`:
 * - Presença e validade da licença MIT (`LICENSE`);
 * - Ausência total de arquivos bloqueados na árvore;
 * - Presença e validade de `manifest.json` e correspondência exata de SHA-256 de todos os itens.
 */
export function verifyEccManifest(eccDir: string): VerifyEccManifestResult {
  const errors: string[] = [];
  if (!eccDir || !existsSync(eccDir)) {
    return { ok: false, errors: [`Diretório ECC não encontrado: ${eccDir}`], items: 0 };
  }

  const licensePath = join(eccDir, "LICENSE");
  if (!existsSync(licensePath) || !statSync(licensePath).isFile()) {
    errors.push("Arquivo LICENSE ausente em bancadas/ecc/LICENSE");
  } else {
    const licenseText = readFileSync(licensePath, "utf8");
    if (!/MIT License|Permission is hereby granted/i.test(licenseText)) {
      errors.push("Arquivo LICENSE não contém texto válido da licença MIT");
    }
  }

  scanBlockedFilesInTree(eccDir, eccDir, errors);

  const manifestPath = join(eccDir, "manifest.json");
  if (!existsSync(manifestPath) || !statSync(manifestPath).isFile()) {
    errors.push("Arquivo manifest.json ausente em bancadas/ecc/manifest.json");
    return { ok: false, errors, items: 0 };
  }

  let manifest: EccManifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as EccManifest;
  } catch (err) {
    errors.push(`manifest.json inválido: ${(err as Error).message}`);
    return { ok: false, errors, items: 0 };
  }

  if (manifest.license !== "MIT") {
    errors.push(`Licença inesperada no manifest.json: ${String(manifest.license)}`);
  }
  if (!Array.isArray(manifest.items) || manifest.items.length === 0) {
    errors.push("manifest.json não contém itens verificados");
    return { ok: false, errors, items: 0 };
  }

  for (const item of manifest.items) {
    if (!item || typeof item.path !== "string" || typeof item.sha256 !== "string") {
      errors.push("Item malformado em manifest.json");
      continue;
    }

    const blockCheck = isBlockedEccArtifact(item.path);
    if (blockCheck.blocked) {
      errors.push(`Item bloqueado listado no manifest (${item.path}): ${blockCheck.reason}`);
      continue;
    }

    let resolved: string;
    try {
      resolved = resolveInside(eccDir, item.path);
    } catch {
      errors.push(`Caminho fora de bancadas/ecc no manifest: ${item.path}`);
      continue;
    }

    if (!existsSync(resolved) || !statSync(resolved).isFile()) {
      errors.push(`Arquivo listado no manifest não existe: ${item.path}`);
      continue;
    }

    const rawText = readFileSync(resolved, "utf8").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const actualSha = createHash("sha256").update(rawText, "utf8").digest("hex");
    if (actualSha !== item.sha256) {
      errors.push(
        `SHA-256 divergente em ${item.path}: esperado ${item.sha256}, obtido ${actualSha}`,
      );
    }

    if (/<!--[\s\S]*?-->/.test(rawText)) {
      errors.push(`Comentário HTML não sanitizado detectado em ${item.path}`);
    }

    const sanitized = sanitizeEccMarkdown(item.path, rawText);
    if (sanitized.stripped.length > 0) {
      errors.push(
        `Chaves executáveis de frontmatter presentes em ${item.path}: ${sanitized.stripped.join(", ")}`,
      );
    }
    if (rawText.split("\n").length > 110) {
      errors.push(`Orçamento de linhas excedido em ${item.path}: ${rawText.split("\n").length} > 110`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    items: manifest.items.length,
  };
}
