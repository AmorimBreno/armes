#!/usr/bin/env node
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Importador e Verificador Zero-Execução de Cartões Heurísticos MIT do ECC.
 *
 * Modos de uso:
 *   node scripts/import-ecc.mjs --sync-manifest [--ecc-dir <pasta>]
 *   node scripts/import-ecc.mjs --verify [--ecc-dir <pasta>]
 *   node scripts/import-ecc.mjs --import <pasta-origem> [--ecc-dir <pasta>]
 *
 * GARANTIA DE SEGURANÇA:
 * Este script opera exclusivamente com leitura/escrita estática de bytes (node:fs + node:crypto).
 * Nunca importa módulos externos, nunca invoca child_process e rejeita qualquer artefato executável
 * ou listados em ECC_BLOCKLIST (incluindo architect.md, hooks.json, .mcp.json e scripts).
 */

export const ECC_BLOCKLIST = [
  { pattern: "architect.md", kind: "file", reason: "empurra microsserviços cedo demais" },
  { pattern: "hooks.json", kind: "file", reason: "hooks automáticos executáveis proibidos" },
  { pattern: ".mcp.json", kind: "file", reason: "servidores MCP externos proibidos" },
  { pattern: "mcp.json", kind: "file", reason: "servidores MCP externos proibidos" },
  { pattern: ".sh", kind: "ext", reason: "script shell executável proibido (.sh)" },
  { pattern: ".ps1", kind: "ext", reason: "script PowerShell executável proibido (.ps1)" },
  { pattern: ".cmd", kind: "ext", reason: "script Windows executável proibido (.cmd)" },
  { pattern: ".bat", kind: "ext", reason: "script Batch executável proibido (.bat)" },
  { pattern: ".exe", kind: "ext", reason: "binário executável proibido (.exe)" },
  { pattern: ".py", kind: "ext", reason: "script Python executável proibido (.py)" },
  { pattern: ".js", kind: "ext", reason: "script JS executável proibido (.js)" },
  { pattern: ".mjs", kind: "ext", reason: "script ESM executável proibido (.mjs)" },
  { pattern: ".cjs", kind: "ext", reason: "script CommonJS executável proibido (.cjs)" },
];

const DANGEROUS_FM_KEYS = new Set([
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

/** Mapeamento determinístico dos 10 itens MIT curados para importação de árvores brutas do ECC. */
const CURATED_SLOTS = [
  { target: "01-api-design-rest-openapi.md", aliases: ["01-api-design-rest-openapi.md", "api-design.md", "rest-api-design.md"] },
  { target: "02-authz-object-level-bola.md", aliases: ["02-authz-object-level-bola.md", "authz-bola.md", "authorization.md"] },
  { target: "03-postgres-drizzle-patterns.md", aliases: ["03-postgres-drizzle-patterns.md", "postgres-patterns.md", "database-patterns.md"] },
  { target: "04-api-security-owasp.md", aliases: ["04-api-security-owasp.md", "security-review.md", "api-security.md"] },
  { target: "05-tdd-contract-verification.md", aliases: ["05-tdd-contract-verification.md", "tdd-workflow.md", "tdd.md"] },
  { target: "06-error-handling-observability.md", aliases: ["06-error-handling-observability.md", "error-handling.md", "observability.md"] },
  { target: "07-safe-db-migrations.md", aliases: ["07-safe-db-migrations.md", "database-migrations.md", "safe-migrations.md"] },
  { target: "08-code-review-anti-slop.md", aliases: ["08-code-review-anti-slop.md", "code-reviewer.md", "code-review.md"] },
  { target: "09-madr-evolutionary-arch.md", aliases: ["09-madr-evolutionary-arch.md", "adr.md", "madr.md"] },
  { target: "10-performance-resource-bounds.md", aliases: ["10-performance-resource-bounds.md", "performance.md", "resource-bounds.md"] },
];

export function isBlockedArtifact(pathOrName) {
  const base = basename(String(pathOrName).replace(/\\/g, "/")).toLowerCase();
  if (!base) return { blocked: true, reason: "nome vazio" };
  for (const rule of ECC_BLOCKLIST) {
    const pat = rule.pattern.toLowerCase();
    if (rule.kind === "file" && base === pat) return { blocked: true, reason: rule.reason };
    if (rule.kind === "ext" && base.endsWith(pat)) return { blocked: true, reason: rule.reason };
  }
  return { blocked: false };
}

function isInsideDir(rootReal, childReal) {
  const rel = relative(rootReal, childReal);
  if (rel === "") return true;
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep) && !rel.startsWith("../");
}

function stripDangerousFrontmatter(text) {
  const stripped = [];
  if (!text.startsWith("---\n")) return { content: text, stripped };
  const lines = text.split("\n");
  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      endIdx = i;
      break;
    }
  }
  if (endIdx < 0) return { content: text, stripped };

  const fmLines = lines.slice(1, endIdx);
  const restLines = lines.slice(endIdx + 1);
  const kept = [];
  let skipping = false;

  for (const line of fmLines) {
    const m = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:/.exec(line);
    if (m) {
      const key = m[1];
      if (DANGEROUS_FM_KEYS.has(key.toLowerCase())) {
        if (!stripped.includes(key)) stripped.push(key);
        skipping = true;
        continue;
      }
      skipping = false;
      kept.push(line);
      continue;
    }
    if (skipping) {
      if (line.trim() === "" || /^[ \t]/.test(line) || /^\s*-\s/.test(line) || /^\s*#/.test(line)) {
        continue;
      }
      skipping = false;
    }
    kept.push(line);
  }

  const hasSafe = kept.some((l) => l.trim() !== "" && !l.trim().startsWith("#"));
  const body = restLines.join("\n").replace(/^\n+/, "");
  if (!hasSafe) return { content: body, stripped };
  return { content: ["---", ...kept, "---", body].join("\n"), stripped };
}

export function sanitizeMarkdown(pathOrName, raw, maxLines = 110) {
  const check = isBlockedArtifact(pathOrName);
  if (check.blocked) {
    throw new Error(`Artefato ECC bloqueado (${pathOrName}): ${check.reason}`);
  }
  const normalized = String(raw).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const noHtml = normalized.replace(/<!--[\s\S]*?-->/g, "").replace(/<!--[\s\S]*$/g, "");
  const { content: noFm, stripped } = stripDangerousFrontmatter(noHtml.trimStart());
  const collapsed = noFm
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const rawLines = collapsed === "" ? [] : collapsed.split("\n");
  const bounded = rawLines.slice(0, maxLines);
  const clean = bounded.join("\n");
  const sha256 = createHash("sha256").update(clean, "utf8").digest("hex");
  return {
    clean,
    stripped,
    sha256,
    lines: bounded.length,
    estTokens: Math.ceil(clean.length / 4),
  };
}

function extractTitle(markdown, fallbackId) {
  const fmTitle = /^title:\s*(.+)$/m.exec(markdown);
  if (fmTitle) return fmTitle[1].trim().replace(/^['"]|['"]$/g, "");
  const h1 = /^#\s+(.+)$/m.exec(markdown);
  if (h1) return h1[1].trim();
  return fallbackId;
}

function walkMarkdownCandidates(rootDir) {
  const found = [];
  const blockedSkipped = [];
  const rootReal = realpathSync(rootDir);

  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const abs = join(dir, entry.name);
      let real;
      try {
        real = realpathSync(abs);
      } catch {
        continue;
      }
      if (!isInsideDir(rootReal, real)) continue;

      if (entry.isDirectory()) {
        walk(real);
        continue;
      }
      const rel = relative(rootReal, real).replace(/\\/g, "/");
      const blk = isBlockedArtifact(rel);
      if (blk.blocked) {
        blockedSkipped.push({ path: rel, reason: blk.reason });
        continue;
      }
      if (entry.name.toLowerCase().endsWith(".md") && entry.name.toLowerCase() !== "readme.md") {
        found.push({ abs: real, rel, base: entry.name.toLowerCase() });
      }
    }
  }

  walk(rootReal);
  return { found, blockedSkipped };
}

export function syncManifest(eccDir) {
  const skillsDir = join(eccDir, "skills");
  if (!existsSync(skillsDir)) {
    throw new Error(`Diretório de skills não encontrado: ${skillsDir}`);
  }

  const mdFiles = readdirSync(skillsDir)
    .filter((f) => f.toLowerCase().endsWith(".md"))
    .sort((a, b) => a.localeCompare(b));

  if (mdFiles.length === 0) {
    throw new Error(`Nenhum cartão .md encontrado em ${skillsDir}`);
  }

  const items = [];
  for (const file of mdFiles) {
    const abs = join(skillsDir, file);
    const raw = readFileSync(abs, "utf8");
    const sanitized = sanitizeMarkdown(file, raw, 95);
    if (raw !== sanitized.clean) {
      writeFileSync(abs, sanitized.clean, "utf8");
    }
    const id = file.replace(/\.md$/i, "");
    items.push({
      id,
      title: extractTitle(sanitized.clean, id),
      path: `skills/${file}`,
      sha256: sanitized.sha256,
      lines: sanitized.lines,
      estTokens: sanitized.estTokens,
    });
  }

  const manifest = {
    schemaVersion: 1,
    source: "everything-claude-code (curated MIT adaptation for Armes)",
    license: "MIT",
    zeroExecutionPolicy: true,
    blockedArtifacts: ECC_BLOCKLIST.map((r) => (r.kind === "ext" ? `*${r.pattern}` : r.pattern)),
    items,
  };

  const manifestPath = join(eccDir, "manifest.json");
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  return manifest;
}

export function verifyManifest(eccDir) {
  const errors = [];
  if (!existsSync(eccDir)) {
    return { ok: false, errors: [`Diretório ECC não existe: ${eccDir}`], items: 0 };
  }

  const licensePath = join(eccDir, "LICENSE");
  if (!existsSync(licensePath)) {
    errors.push("LICENSE ausente em bancadas/ecc/LICENSE");
  } else {
    const lic = readFileSync(licensePath, "utf8");
    if (!/MIT License|Permission is hereby granted/i.test(lic)) {
      errors.push("LICENSE não corresponde à licença MIT");
    }
  }

  function scanTree(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name);
      const rel = relative(eccDir, abs).replace(/\\/g, "/");
      if (entry.isDirectory()) {
        scanTree(abs);
      } else {
        const blk = isBlockedArtifact(rel);
        if (blk.blocked) errors.push(`Artefato proibido em ${rel}: ${blk.reason}`);
      }
    }
  }
  scanTree(eccDir);

  const manifestPath = join(eccDir, "manifest.json");
  if (!existsSync(manifestPath)) {
    errors.push("manifest.json ausente");
    return { ok: false, errors, items: 0 };
  }

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (err) {
    errors.push(`manifest.json inválido: ${err.message}`);
    return { ok: false, errors, items: 0 };
  }

  if (manifest.license !== "MIT") errors.push(`Licença inválida: ${manifest.license}`);
  if (!Array.isArray(manifest.items) || manifest.items.length === 0) {
    errors.push("Lista items vazia em manifest.json");
    return { ok: false, errors, items: 0 };
  }

  const eccReal = realpathSync(eccDir);
  for (const item of manifest.items) {
    const blk = isBlockedArtifact(item.path);
    if (blk.blocked) {
      errors.push(`Item bloqueado no manifest (${item.path}): ${blk.reason}`);
      continue;
    }
    const targetAbs = resolve(eccReal, item.path);
    if (!existsSync(targetAbs) || !statSync(targetAbs).isFile()) {
      errors.push(`Arquivo ausente: ${item.path}`);
      continue;
    }
    const targetReal = realpathSync(targetAbs);
    if (!isInsideDir(eccReal, targetReal)) {
      errors.push(`Caminho escapa do diretório ECC: ${item.path}`);
      continue;
    }
    const text = readFileSync(targetReal, "utf8").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const sha = createHash("sha256").update(text, "utf8").digest("hex");
    if (sha !== item.sha256) {
      errors.push(`SHA-256 inválido em ${item.path}: esperado ${item.sha256}, atual ${sha}`);
    }
    if (text.split("\n").length > 110) {
      errors.push(`Excesso de linhas em ${item.path}: ${text.split("\n").length}`);
    }
  }

  return { ok: errors.length === 0, errors, items: manifest.items.length };
}

export function importFromSource(sourceDir, eccDir) {
  if (!existsSync(sourceDir)) {
    throw new Error(`Pasta de origem não encontrada: ${sourceDir}`);
  }

  const { found, blockedSkipped } = walkMarkdownCandidates(sourceDir);
  const skillsDir = join(eccDir, "skills");
  mkdirSync(skillsDir, { recursive: true });

  // Copia LICENSE se existir na origem e ainda não existir no destino
  const srcLicense = join(sourceDir, "LICENSE");
  const dstLicense = join(eccDir, "LICENSE");
  if (!existsSync(dstLicense) && existsSync(srcLicense)) {
    const licText = readFileSync(srcLicense, "utf8").replace(/\r\n/g, "\n");
    writeFileSync(dstLicense, licText, "utf8");
  }

  let importedCount = 0;
  const usedPaths = new Set();

  for (const slot of CURATED_SLOTS) {
    const match = found.find(
      (f) =>
        !usedPaths.has(f.abs) &&
        slot.aliases.some((alias) => f.base === alias.toLowerCase() || f.rel.toLowerCase().endsWith("/" + alias.toLowerCase())),
    );
    if (!match) continue;
    usedPaths.add(match.abs);
    const raw = readFileSync(match.abs, "utf8");
    const sanitized = sanitizeMarkdown(slot.target, raw, 95);
    writeFileSync(join(skillsDir, slot.target), sanitized.clean, "utf8");
    importedCount++;
  }

  // Fallback: se a pasta de origem contiver cartões .md avulsos (até completar 10), sanitiza os restantes
  if (importedCount === 0 && found.length > 0) {
    for (const candidate of found.slice(0, 10)) {
      const raw = readFileSync(candidate.abs, "utf8");
      const sanitized = sanitizeMarkdown(candidate.base, raw, 95);
      writeFileSync(join(skillsDir, candidate.base), sanitized.clean, "utf8");
      importedCount++;
    }
  }

  const manifest = syncManifest(eccDir);
  return { importedCount, blockedSkipped, totalManifestItems: manifest.items.length };
}

function parseCliArgs(argv) {
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const defaultEccDir = resolve(scriptDir, "..", "bancadas", "ecc");
  let mode = null;
  let sourceDir = null;
  let eccDir = defaultEccDir;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--sync-manifest") mode = "sync";
    else if (arg === "--verify") mode = "verify";
    else if (arg === "--import") {
      mode = "import";
      sourceDir = argv[++i] ?? null;
    } else if (arg === "--ecc-dir") {
      eccDir = resolve(argv[++i] ?? defaultEccDir);
    }
  }
  return { mode, sourceDir, eccDir };
}

const invokedDirectly =
  process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (invokedDirectly) {
  const { mode, sourceDir, eccDir } = parseCliArgs(process.argv.slice(2));
  try {
    if (mode === "sync") {
      const manifest = syncManifest(eccDir);
      console.log(`[import-ecc] manifest.json sincronizado com sucesso (${manifest.items.length} itens MIT).`);
    } else if (mode === "verify") {
      const res = verifyManifest(eccDir);
      if (!res.ok) {
        console.error(`[import-ecc] FALHA na verificação (${res.errors.length} erro(s)):`);
        for (const e of res.errors) console.error(`  - ${e}`);
        process.exit(1);
      }
      console.log(`[import-ecc] OK: ${res.items} itens MIT verificados com SHA-256 íntegro e zero artefatos executáveis.`);
    } else if (mode === "import") {
      if (!sourceDir) {
        console.error("Uso: node scripts/import-ecc.mjs --import <pasta-origem> [--ecc-dir <destino>]");
        process.exit(1);
      }
      const res = importFromSource(resolve(sourceDir), eccDir);
      console.log(
        `[import-ecc] Importados ${res.importedCount} cartões sanitizados (${res.blockedSkipped.length} artefatos bloqueados ignorados; ${res.totalManifestItems} itens no manifest).`,
      );
    } else {
      console.error("Uso: node scripts/import-ecc.mjs <--sync-manifest | --verify | --import <pasta>> [--ecc-dir <pasta>]");
      process.exit(1);
    }
  } catch (err) {
    console.error(`[import-ecc] Erro: ${err.message}`);
    process.exit(1);
  }
}
