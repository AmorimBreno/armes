#!/usr/bin/env node
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TecnicaRegistry } from "../src/tecnicas/registry.ts";
import { gerarStocktakeTecnicas, lerMetricasStocktakeSomenteLeitura } from "../src/tecnicas/stocktake.ts";

/**
 * Inventário periódico de técnicas (ECON-21 — `npm run tecnicas:stocktake`).
 *
 * Modos de uso:
 *   npx tsx scripts/stocktake-tecnicas.mjs
 *   npx tsx scripts/stocktake-tecnicas.mjs --json
 *   npx tsx scripts/stocktake-tecnicas.mjs --db <caminho.db> --dias 60
 *
 * GARANTIA SOMENTE LEITURA:
 * Este script apenas lê o registro de técnicas (`tecnicas/`, `bancadas/ecc` e, se existir,
 * `<ARMES_DATA_DIR>/tecnicas`) e consulta o SQLite de métricas em modo `readOnly: true` quando
 * o arquivo já existe. NUNCA cria, grava ou altera nenhum arquivo.
 */

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "..");

export function parseCliArgs(argv) {
  let json = false;
  let dbPath = process.env.ARMES_DB ? resolve(process.env.ARMES_DB) : null;
  let diasInativo = 60;
  let tecnicasDir = resolve(repoRoot, "tecnicas");
  let eccDir = resolve(repoRoot, "bancadas", "ecc");
  let userDir = process.env.ARMES_DATA_DIR ? resolve(process.env.ARMES_DATA_DIR, "tecnicas") : null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--json") {
      json = true;
    } else if (arg === "--db" && argv[i + 1]) {
      dbPath = resolve(argv[++i]);
    } else if (arg === "--dias" && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n >= 1) diasInativo = Math.floor(n);
    } else if (arg === "--tecnicas-dir" && argv[i + 1]) {
      tecnicasDir = resolve(argv[++i]);
    } else if (arg === "--ecc-dir" && argv[i + 1]) {
      eccDir = resolve(argv[++i]);
    } else if (arg === "--user-dir" && argv[i + 1]) {
      userDir = resolve(argv[++i]);
    }
  }

  // Descobre banco local existente somente se já existir (jamais cria arquivo)
  if (!dbPath) {
    const candidatos = [
      process.env.ARMES_DATA_DIR ? join(resolve(process.env.ARMES_DATA_DIR), "armes.db") : null,
      resolve(repoRoot, ".armes", "armes.db"),
    ].filter(Boolean);
    dbPath = candidatos.find((p) => existsSync(p)) ?? null;
  }

  return { json, dbPath, diasInativo, tecnicasDir, eccDir, userDir };
}

export function executarStocktakeCli(opts = {}) {
  const fontes = [{ dir: opts.tecnicasDir ?? resolve(repoRoot, "tecnicas"), origem: "embutida" }];
  if (opts.userDir && existsSync(opts.userDir)) {
    fontes.push({ dir: opts.userDir, origem: "usuario" });
  }
  const eccDir = opts.eccDir ?? resolve(repoRoot, "bancadas", "ecc");
  const registry = new TecnicaRegistry({
    fontes,
    ...(existsSync(eccDir) ? { eccDir } : {}),
  });

  const metricasMap = opts.dbPath ? lerMetricasStocktakeSomenteLeitura(opts.dbPath) : new Map();
  const relatorio = gerarStocktakeTecnicas({
    tecnicas: registry.list(),
    metricasDe: (id) => metricasMap.get(id) ?? { amostras: 0, taxaSucesso: null, ultimoUsoEm: null },
    diasInativo: opts.diasInativo ?? 60,
  });

  return { relatorio, issues: registry.issues() };
}

const invokedDirectly =
  process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (invokedDirectly) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    const { relatorio } = executarStocktakeCli(args);
    if (args.json) {
      process.stdout.write(`${JSON.stringify(relatorio, null, 2)}\n`);
    } else {
      process.stdout.write(`${relatorio.resumoMarkdown}\n`);
    }
  } catch (err) {
    console.error(`[stocktake-tecnicas] Erro: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
