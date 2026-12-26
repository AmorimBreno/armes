#!/usr/bin/env node
// Copia o núcleo do Armes (o servidor do harness) para dentro do app empacotado: <destino>/ (normalmente
// dist/Armes-win32-x64/resources/core). O app sobe dist/src/server/main.js com o Node embutido do Electron.
//   node scripts/stage-core.mjs <destino>            compila (npm run build:core na raiz) e copia
//   node scripts/stage-core.mjs <destino> --no-build  reaproveita o dist/ da raiz
// O que vai (a árvore mantém dist/src ao lado dos arquivos de dados: o ROOT do núcleo, src/core/config.ts,
// é calculado a partir de dist/src/core como "../../.."):
//   dist/src/**             o núcleo compilado (tsc)
//   package.json            "type": "module" (os .js de dist são ESM)
//   armes.config.yaml, agentes/, skills-ecc/, src/providers/pricing.yaml   lidos em tempo de execução a partir do ROOT
//   node_modules/           só as dependências de produção, pela package-lock.json da raiz (sem rede)
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(desktop, "..");
const dest = process.argv[2] && !process.argv[2].startsWith("--") ? resolve(process.argv[2]) : null;
if (!dest) { console.error("uso: node scripts/stage-core.mjs <destino> [--no-build]"); process.exit(2); }

if (!process.argv.includes("--no-build")) {
  // o tsc não apaga o que saiu do código: sem isto, módulos removidos iriam dentro do app
  rmSync(join(repo, "dist", "src"), { recursive: true, force: true });
  console.log("Compilando o núcleo (npm run build:core na raiz)…");
  const r = spawnSync("npm run build:core", { cwd: repo, stdio: "inherit", shell: true });
  if (r.status !== 0) { console.error("Falhou: npm run build:core"); process.exit(r.status || 1); }
}
const entry = join(repo, "dist", "src", "server", "main.js");
if (!existsSync(entry)) { console.error("Não achei " + entry + ". Rode npm run build:core na raiz."); process.exit(1); }

rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
const copy = (rel, opts) => {
  const from = join(repo, rel);
  if (!existsSync(from)) { console.error("Faltou " + from); process.exit(1); }
  cpSync(from, join(dest, rel), { recursive: true, dereference: true, ...opts });
};

copy("dist/src", { filter: (src) => !/\.(map|d\.ts)$/.test(src) });
copy("armes.config.yaml");
copy("agentes");
copy("skills-ecc");
copy("src/providers/pricing.yaml");
const pkg = JSON.parse(readFileSync(join(repo, "package.json"), "utf8"));
writeFileSync(join(dest, "package.json"), JSON.stringify({ name: pkg.name, version: pkg.version, private: true, type: "module", dependencies: pkg.dependencies }, null, 2) + "\n");

// Dependências de produção: as entradas da package-lock.json sem "dev": true. Pastas aninhadas vêm junto com a de cima.
const lock = JSON.parse(readFileSync(join(repo, "package-lock.json"), "utf8"));
const prod = Object.entries(lock.packages || {})
  .filter(([k, v]) => k.startsWith("node_modules/") && !v.dev && !k.slice("node_modules/".length).includes("/node_modules/"))
  .map(([k]) => k);
let missing = 0;
for (const k of prod) {
  const from = join(repo, k);
  if (!existsSync(from)) { if (!(lock.packages[k].optional)) { console.error("Dependência ausente: " + k + " (rode npm install na raiz)"); missing++; } continue; }
  cpSync(from, join(dest, k), { recursive: true, dereference: true });
}
if (missing) process.exit(1);

const size = (d) => { let n = 0; for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); n += e.isDirectory() ? size(p) : statSync(p).size; } return n; };
console.log(`Núcleo copiado para ${dest}: ${prod.length} pacotes de produção, ${Math.round(size(dest) / 1048576)} MB.`);
