#!/usr/bin/env node
// Abre o Armes com um comando só: instala as dependências se faltarem, compila se o código mudou
// e abre a janela. Usado por Armes.vbs / Armes.cmd (Windows), mas roda em qualquer sistema.
//
//   node scripts/launch.mjs            garante que está pronto e abre o app
//   node scripts/launch.mjs --check    só verifica (código de saída 0 = pronto, 1 = falta instalar/compilar)
//   node scripts/launch.mjs --setup    instala e compila, sem abrir (mostra o progresso)
import { spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = process.argv[2];
const win = process.platform === "win32";

const [maj, min] = process.versions.node.split(".").map(Number);
if (maj < 22 || (maj === 22 && min < 13)) {
  console.error(`O Armes precisa do Node 22.13 ou mais novo (você tem ${process.versions.node}). Baixe em https://nodejs.org`);
  process.exit(2);
}

const mtime = (p) => (existsSync(p) ? statSync(p).mtimeMs : 0);

/** Maior data de modificação de uma pasta (recursivo), ignorando o que não é código-fonte. */
function newest(dir) {
  let m = 0;
  if (!existsSync(dir)) return 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist", "ui-dist", ".armes", ".git"].includes(e.name)) continue;
    const p = join(dir, e.name);
    m = Math.max(m, e.isDirectory() ? newest(p) : mtime(p));
  }
  return m;
}

function electronBinary() {
  const pathFile = join(root, "node_modules", "electron", "path.txt");
  if (!existsSync(pathFile)) return undefined;
  const bin = join(root, "node_modules", "electron", "dist", readFileSync(pathFile, "utf8").trim());
  return existsSync(bin) ? bin : undefined;
}

const needsInstall = () =>
  !electronBinary() || mtime(join(root, "package-lock.json")) > mtime(join(root, "node_modules", ".package-lock.json"));

function needsBuild() {
  const built = Math.min(mtime(join(root, "dist", "electron", "main.js")), mtime(join(root, "ui-dist", "index.html")));
  if (!built) return true;
  const src = Math.max(
    ...["src", "electron", "ui", "workflows"].map((d) => newest(join(root, d))),
    mtime(join(root, "armes.config.yaml")),
    mtime(join(root, "package.json")),
  );
  return src > built;
}

const ready = () => !needsInstall() && !needsBuild();

function npm(args) {
  console.log(`\n> npm ${args.join(" ")}`);
  // no Windows o npm é um .cmd, que precisa de shell
  const r = spawnSync(win ? "npm.cmd" : "npm", args, { cwd: root, stdio: "inherit", shell: win });
  if (r.status !== 0) {
    console.error(`\nFalhou: npm ${args.join(" ")}`);
    process.exit(r.status ?? 1);
  }
}

function setup() {
  if (needsInstall()) {
    console.log("Instalando dependências (só na primeira vez, pode levar alguns minutos)…");
    npm(["install"]);
  }
  if (needsBuild()) {
    console.log("Compilando o Armes…");
    npm(["run", "build"]);
  }
}

if (arg === "--check") process.exit(ready() ? 0 : 1);

if (!ready()) setup();
if (arg === "--setup") {
  console.log("\nTudo pronto.");
  process.exit(0);
}

const bin = electronBinary();
if (!bin) {
  console.error("Não encontrei o Electron depois da instalação. Rode `npm install` na pasta do Armes e veja a mensagem de erro.");
  process.exit(1);
}
mkdirSync(join(root, ".armes"), { recursive: true });
const log = openSync(join(root, ".armes", "electron.log"), "a");
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(bin, ["."], { cwd: root, env, detached: true, stdio: ["ignore", log, log], windowsHide: false });
child.unref();
closeSync(log);
