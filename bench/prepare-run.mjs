#!/usr/bin/env node
// Cria uma pasta isolada para uma execução: node bench/prepare-run.mjs <tarefa> <destino> (substitui prepare-run.sh; funciona no Windows).
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function prepareRun(task, dest) {
  const here = dirname(fileURLToPath(import.meta.url));
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  cpSync(join(here, "tasks", task, "template"), dest, { recursive: true });
  cpSync(join(here, "tasks", task, "TASK.md"), join(dest, "TASK.md"));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [task, dest] = process.argv.slice(2);
  if (!task || !dest) { console.error("uso: prepare-run.mjs <tarefa> <destino>"); process.exit(2); }
  prepareRun(task, dest);
}
