#!/usr/bin/env node
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertNoSymlinkInside,
  ECC_BLOCKLIST,
  isBlockedEccArtifact,
  MAX_SKILL_LINES,
  sanitizeEccMarkdown,
  scanImportedContent,
  verifyEccManifest,
} from "../src/workbench/ecc-sanitizer.ts";

/**
 * Importador e Verificador Zero-Execução de Cartões Heurísticos MIT do ECC.
 *
 * Modos de uso:
 *   node scripts/import-ecc.mjs --sync-manifest [--write] [--ecc-dir <pasta>]
 *   node scripts/import-ecc.mjs --verify [--ecc-dir <pasta>]
 *   node scripts/import-ecc.mjs --import <pasta-origem> [--force] [--ecc-dir <pasta>]
 *
 * GARANTIA DE SEGURANÇA:
 * Este script opera exclusivamente com leitura/escrita estática de bytes (node:fs) e reutiliza
 * diretamente a fonte única de regras em `src/workbench/ecc-sanitizer.ts` (sem duplicar blocklist
 * nem limites de linha). Nunca invoca child_process, recusa links simbólicos, recusa excesso de
 * linhas sem corte silencioso e recusa conteúdo suspeito na varredura de segurança.
 */

export {
  ECC_BLOCKLIST,
  MAX_SKILL_LINES,
  isBlockedEccArtifact as isBlockedArtifact,
  scanImportedContent,
  verifyEccManifest as verifyManifest,
};

export function sanitizeMarkdown(pathOrName, raw, maxLinesOrOpts = MAX_SKILL_LINES) {
  const opts = typeof maxLinesOrOpts === "number" ? { maxLines: maxLinesOrOpts } : maxLinesOrOpts;
  return sanitizeEccMarkdown(pathOrName, raw, opts);
}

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

function extractTitle(markdown, fallbackId) {
  const fmTitle = /^title:\s*(.+)$/m.exec(markdown);
  if (fmTitle) return fmTitle[1].trim().replace(/^['"]|['"]$/g, "");
  const h1 = /^#\s+(.+)$/m.exec(markdown);
  if (h1) return h1[1].trim();
  return fallbackId;
}

function walkMarkdownCandidates(rootDir) {
  const rootAbs = resolve(rootDir);
  if (lstatSync(rootAbs).isSymbolicLink()) {
    throw new Error(`Link simbólico recusado na origem: ${rootDir}`);
  }

  const found = [];
  const blockedSkipped = [];

  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const abs = join(dir, entry.name);
      const rel = relative(rootAbs, abs).replace(/\\/g, "/");

      if (entry.isSymbolicLink() || lstatSync(abs).isSymbolicLink()) {
        throw new Error(`Link simbólico recusado na origem: ${rel}`);
      }

      if (entry.isDirectory()) {
        walk(abs);
        continue;
      }

      const blk = isBlockedEccArtifact(rel);
      if (blk.blocked) {
        blockedSkipped.push({ path: rel, reason: blk.reason });
        continue;
      }
      if (entry.name.toLowerCase().endsWith(".md") && entry.name.toLowerCase() !== "readme.md") {
        found.push({ abs, rel, base: entry.name.toLowerCase() });
      }
    }
  }

  walk(rootAbs);
  return { found, blockedSkipped };
}

/**
 * Compara os cartões em `<eccDir>/skills/` com `<eccDir>/manifest.json`.
 * Por padrão (`write = false`) apenas compara e NÃO grava nada no disco.
 * Só atualiza cartões divergentes e `manifest.json` quando `write: true` (`--write`) é passado explicitamente.
 */
export function syncManifest(eccDir, opts = {}) {
  const write = Boolean(opts.write);
  if (!existsSync(eccDir)) {
    throw new Error(`Diretório ECC não encontrado: ${eccDir}`);
  }
  if (lstatSync(eccDir).isSymbolicLink()) {
    throw new Error(`Link simbólico recusado no diretório ECC: ${eccDir}`);
  }

  const skillsDir = assertNoSymlinkInside(eccDir, "skills");
  if (!existsSync(skillsDir)) {
    throw new Error(`Diretório de skills não encontrado: ${skillsDir}`);
  }

  const skillEntries = readdirSync(skillsDir, { withFileTypes: true });
  const mdFiles = [];
  for (const entry of skillEntries) {
    const rel = `skills/${entry.name}`;
    const abs = join(skillsDir, entry.name);
    if (entry.isSymbolicLink() || lstatSync(abs).isSymbolicLink()) {
      throw new Error(`Link simbólico recusado em ${rel}`);
    }
    const blk = isBlockedEccArtifact(rel);
    if (blk.blocked) {
      throw new Error(`Artefato ECC bloqueado (${rel}): ${blk.reason}`);
    }
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
      mdFiles.push(entry.name);
    }
  }
  mdFiles.sort((a, b) => a.localeCompare(b));

  if (mdFiles.length === 0) {
    throw new Error(`Nenhum cartão .md encontrado em ${skillsDir}`);
  }

  const diffs = [];
  const pendingWrites = [];
  const items = [];

  for (const file of mdFiles) {
    const rel = `skills/${file}`;
    const abs = assertNoSymlinkInside(eccDir, rel);
    const raw = readFileSync(abs, "utf8");
    const sanitized = sanitizeEccMarkdown(file, raw, { maxLines: MAX_SKILL_LINES });
    if (raw !== sanitized.clean) {
      diffs.push(`Cartão difere da forma sanitizada: ${rel}`);
      pendingWrites.push({ abs, content: sanitized.clean });
    }
    const id = file.replace(/\.md$/i, "");
    items.push({
      id,
      title: extractTitle(sanitized.clean, id),
      path: rel,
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

  const expectedManifestJson = JSON.stringify(manifest, null, 2) + "\n";
  const manifestPath = assertNoSymlinkInside(eccDir, "manifest.json");
  const manifestExists = existsSync(manifestPath);
  const currentManifestJson = manifestExists ? readFileSync(manifestPath, "utf8") : null;
  if (!manifestExists) {
    diffs.push("manifest.json ausente");
  } else if (currentManifestJson !== expectedManifestJson) {
    diffs.push("manifest.json diverge dos cartões atuais em skills/");
  }

  if (!write) {
    return {
      ok: diffs.length === 0,
      written: false,
      diffs,
      manifest,
    };
  }

  for (const fileWrite of pendingWrites) {
    writeFileSync(fileWrite.abs, fileWrite.content, "utf8");
  }
  if (!manifestExists || currentManifestJson !== expectedManifestJson) {
    writeFileSync(manifestPath, expectedManifestJson, "utf8");
  }

  return {
    ok: true,
    written: true,
    diffs,
    manifest,
  };
}

/**
 * Importa e sanitiza cartões MIT de `sourceDir` para `eccDir`.
 * Recusa sobrescrever uma pasta de destino que já contém cartões `.md`, salvo se `force: true` (`--force`).
 */
export function importFromSource(sourceDir, eccDir, opts = {}) {
  const force = Boolean(opts.force);
  if (!existsSync(sourceDir)) {
    throw new Error(`Pasta de origem não encontrada: ${sourceDir}`);
  }
  if (lstatSync(sourceDir).isSymbolicLink()) {
    throw new Error(`Link simbólico recusado na origem: ${sourceDir}`);
  }
  if (existsSync(eccDir) && lstatSync(eccDir).isSymbolicLink()) {
    throw new Error(`Link simbólico recusado no destino: ${eccDir}`);
  }

  const skillsDir = join(eccDir, "skills");
  if (existsSync(skillsDir)) {
    assertNoSymlinkInside(eccDir, "skills");
    const existingCards = readdirSync(skillsDir).filter((f) => f.toLowerCase().endsWith(".md"));
    if (existingCards.length > 0 && !force) {
      throw new Error(
        `Pasta de destino já contém ${existingCards.length} cartão(ões) .md em ${skillsDir}. Importação recusada para não sobrescrever cartões existentes (use --force para sobrescrever explicitamente).`,
      );
    }
  }

  const { found, blockedSkipped } = walkMarkdownCandidates(sourceDir);

  // Valida e sanitiza todos os candidatos em memória antes de gravar qualquer arquivo
  const preparedCards = [];
  const usedPaths = new Set();

  for (const slot of CURATED_SLOTS) {
    const match = found.find(
      (f) =>
        !usedPaths.has(f.abs) &&
        slot.aliases.some(
          (alias) =>
            f.base === alias.toLowerCase() || f.rel.toLowerCase().endsWith("/" + alias.toLowerCase()),
        ),
    );
    if (!match) continue;
    usedPaths.add(match.abs);
    const safeSrc = assertNoSymlinkInside(sourceDir, match.rel);
    const raw = readFileSync(safeSrc, "utf8");
    const sanitized = sanitizeEccMarkdown(slot.target, raw, { maxLines: MAX_SKILL_LINES });
    preparedCards.push({ target: slot.target, clean: sanitized.clean });
  }

  // Fallback: se a pasta de origem contiver cartões .md avulsos (até completar 10), sanitiza os restantes
  if (preparedCards.length === 0 && found.length > 0) {
    for (const candidate of found.slice(0, 10)) {
      const safeSrc = assertNoSymlinkInside(sourceDir, candidate.rel);
      const raw = readFileSync(safeSrc, "utf8");
      const sanitized = sanitizeEccMarkdown(candidate.base, raw, { maxLines: MAX_SKILL_LINES });
      preparedCards.push({ target: candidate.base, clean: sanitized.clean });
    }
  }

  if (preparedCards.length === 0) {
    throw new Error(`Nenhum cartão .md válido encontrado na origem: ${sourceDir}`);
  }

  // Lê LICENSE antes de gravar (recusando symlink)
  const srcLicense = join(sourceDir, "LICENSE");
  const dstLicense = join(eccDir, "LICENSE");
  let licenseToCopy = null;
  if (!existsSync(dstLicense) && existsSync(srcLicense)) {
    const safeLic = assertNoSymlinkInside(sourceDir, "LICENSE");
    licenseToCopy = readFileSync(safeLic, "utf8").replace(/\r\n/g, "\n");
  }

  mkdirSync(skillsDir, { recursive: true });
  if (licenseToCopy !== null) {
    writeFileSync(dstLicense, licenseToCopy, "utf8");
  }

  for (const card of preparedCards) {
    const dstPath = assertNoSymlinkInside(eccDir, `skills/${card.target}`);
    writeFileSync(dstPath, card.clean, "utf8");
  }

  const syncRes = syncManifest(eccDir, { write: true });
  return {
    importedCount: preparedCards.length,
    blockedSkipped,
    totalManifestItems: syncRes.manifest.items.length,
  };
}

function parseCliArgs(argv) {
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const defaultEccDir = resolve(scriptDir, "..", "bancadas", "ecc");
  let mode = null;
  let sourceDir = null;
  let eccDir = defaultEccDir;
  let write = false;
  let force = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--sync-manifest") mode = "sync";
    else if (arg === "--verify") mode = "verify";
    else if (arg === "--write") write = true;
    else if (arg === "--force") force = true;
    else if (arg === "--import") {
      mode = "import";
      sourceDir = argv[++i] ?? null;
    } else if (arg === "--ecc-dir") {
      eccDir = resolve(argv[++i] ?? defaultEccDir);
    }
  }
  return { mode, sourceDir, eccDir, write, force };
}

const invokedDirectly =
  process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (invokedDirectly) {
  const { mode, sourceDir, eccDir, write, force } = parseCliArgs(process.argv.slice(2));
  try {
    if (mode === "sync") {
      const res = syncManifest(eccDir, { write });
      if (!res.ok) {
        console.error(
          `[import-ecc] Divergência encontrada (${res.diffs.length}); nada foi gravado (passe --write para atualizar):`,
        );
        for (const d of res.diffs) console.error(`  - ${d}`);
        process.exit(1);
      }
      if (res.written) {
        console.log(
          `[import-ecc] manifest.json sincronizado com sucesso (${res.manifest.items.length} itens MIT).`,
        );
      } else {
        console.log(
          `[import-ecc] OK: manifest.json e ${res.manifest.items.length} cartões MIT estão sincronizados.`,
        );
      }
    } else if (mode === "verify") {
      const res = verifyEccManifest(eccDir);
      if (!res.ok) {
        console.error(`[import-ecc] FALHA na verificação (${res.errors.length} erro(s)):`);
        for (const e of res.errors) console.error(`  - ${e}`);
        process.exit(1);
      }
      console.log(
        `[import-ecc] OK: ${res.items} itens MIT verificados com SHA-256 íntegro, limite único (${MAX_SKILL_LINES} linhas) e zero artefatos executáveis.`,
      );
    } else if (mode === "import") {
      if (!sourceDir) {
        console.error(
          "Uso: node scripts/import-ecc.mjs --import <pasta-origem> [--force] [--ecc-dir <destino>]",
        );
        process.exit(1);
      }
      const res = importFromSource(resolve(sourceDir), eccDir, { force });
      console.log(
        `[import-ecc] Importados ${res.importedCount} cartões sanitizados (${res.blockedSkipped.length} artefatos bloqueados ignorados; ${res.totalManifestItems} itens no manifest).`,
      );
    } else {
      console.error(
        "Uso: node scripts/import-ecc.mjs <--sync-manifest [--write] | --verify | --import <pasta> [--force]> [--ecc-dir <pasta>]",
      );
      process.exit(1);
    }
  } catch (err) {
    console.error(`[import-ecc] Erro: ${err.message}`);
    process.exit(1);
  }
}
