#!/usr/bin/env node
// Uso: node bench/verify.mjs <basic|medium> <diretório-da-solução>
// Imprime JSON: nota objetiva (testes ocultos), features, sintaxe, tamanho do código e tempo.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
process.on("unhandledRejection", () => {});
process.on("uncaughtException", () => {});
const here = dirname(fileURLToPath(import.meta.url));
const [task, dirArg] = process.argv.slice(2);
if (!task || !dirArg) { console.error("uso: verify.mjs <basic|medium> <dir>"); process.exit(64); }
const dir = resolve(dirArg);
function walk(d, out = []) {
  for (const n of readdirSync(d)) {
    if (n === "node_modules" || n.startsWith(".")) continue;
    const p = join(d, n); const s = statSync(p);
    s.isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}
const t0 = Date.now();
const files = walk(dir).filter((f) => /\.(mjs|js)$/.test(f) && !/[\\/]test[\\/]/.test(f));
let syntaxErrors = 0;
for (const f of files) if (spawnSync("node", ["--check", f]).status !== 0) syntaxErrors++;
const loc = files.reduce((s, f) => s + readFileSync(f, "utf8").split("\n").filter((l) => l.trim() && !l.trim().startsWith("//")).length, 0);
let testFiles = []; try { testFiles = walk(join(dir, "test")).filter((f) => /\.test\.mjs$/.test(f)); } catch {}
const visible = spawnSync("node", ["--test", ...testFiles], { cwd: dir, encoding: "utf8" });
const { default: verify } = await import(pathToFileURL(join(here, "tasks", task, "hidden", "verify.mjs")).href);
const res = await verify(dir);
console.log(JSON.stringify({ task, ...res, visibleTestsPass: visible.status === 0, sourceFiles: files.length, loc, syntaxErrors, verifyMs: Date.now() - t0 }, null, 2));
