#!/usr/bin/env node
// Abre o Armes (app de desktop do design novo, pasta desktop/) com um comando só.
// Instala o que faltar, empacota se o design ou o código mudou e abre a janela.
// Usado por Armes.vbs / Armes.cmd (Windows); em Mac/Linux abre direto pelo Electron.
//
//   node scripts/launch.mjs            garante que está pronto e abre o app
//   node scripts/launch.mjs --check    só verifica (código de saída 0 = pronto, 1 = falta instalar/empacotar)
//   node scripts/launch.mjs --setup    instala e empacota, sem abrir (mostra o progresso)
//   node scripts/launch.mjs --dev      abre pelo Electron sem empacotar (lê design/catalogo ao vivo)
import { spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const desktop = join(root, "desktop");
const arg = process.argv[2];
const win = process.platform === "win32";
const exe = join(desktop, "dist", "Armes-win32-x64", "Armes.exe");

const [maj, min] = process.versions.node.split(".").map(Number);
if (maj < 22 || (maj === 22 && min < 13)) {
  console.error(`O Armes precisa do Node 22.13 ou mais novo (você tem ${process.versions.node}). Baixe em https://nodejs.org`);
  process.exit(2);
}

const mtime = (p) => (existsSync(p) ? statSync(p).mtimeMs : 0);
const SKIP = new Set(["node_modules", "dist", "renderer", "fonts", ".scratch", ".armes", ".git", "tools", "scripts"]);

/** Maior data de modificação de uma pasta (recursivo), ignorando o que não faz parte do app. */
function newest(dir) {
  let m = 0;
  if (!existsSync(dir)) return 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    m = Math.max(m, e.isDirectory() ? newest(p) : mtime(p));
  }
  return m;
}

function electronBinary() {
  const pathFile = join(desktop, "node_modules", "electron", "path.txt");
  if (!existsSync(pathFile)) return undefined;
  const bin = join(desktop, "node_modules", "electron", "dist", readFileSync(pathFile, "utf8").trim());
  return existsSync(bin) ? bin : undefined;
}

const needsInstall = () =>
  !electronBinary() ||
  !existsSync(join(desktop, "fonts", "fonts.css")) ||
  mtime(join(desktop, "package-lock.json")) > mtime(join(desktop, "node_modules", ".package-lock.json"));

function needsPack() {
  if (!win) return false;
  const built = mtime(exe);
  if (!built) return true;
  const src = Math.max(newest(join(root, "design", "catalogo")), newest(join(desktop, "src")), newest(join(desktop, "build")), mtime(join(desktop, "package.json")), newest(join(root, "src")), newest(join(root, "bancadas")), newest(join(root, "workflows")), mtime(join(root, "armes.config.yaml")));
  return src > built;
}

const ready = () => !needsInstall() && !needsPack();

function run(cmd, args, cwd) {
  console.log(`\n> ${cmd} ${args.join(" ")}`);
  // no Windows o npm é um .cmd, que precisa de shell
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: win && cmd.startsWith("npm") });
  return r.status === 0;
}

function setup() {
  if (needsInstall()) {
    console.log("Instalando dependências (só na primeira vez, pode levar alguns minutos)…");
    if (!run(win ? "npm.cmd" : "npm", ["install", "--no-audit", "--no-fund"], desktop)) { console.error("\nFalhou: npm install"); process.exit(1); }
  }
  if (needsPack()) {
    console.log("Empacotando o Armes…");
    if (!run(process.execPath, [join(desktop, "scripts", "pack.mjs")], desktop)) console.error("\nO empacotamento falhou; o app abrirá direto pelo Electron.");
  }
}

if (arg === "--check") process.exit(ready() ? 0 : 1);

if (arg !== "--dev" && !ready()) setup();
if (arg === "--setup") { console.log("\nTudo pronto."); process.exit(0); }

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
mkdirSync(join(root, ".armes"), { recursive: true });
const log = openSync(join(root, ".armes", "electron.log"), "a");

let cmd, args;
if (arg !== "--dev" && win && existsSync(exe) && !needsPack()) { cmd = exe; args = []; }
else {
  cmd = electronBinary();
  args = [desktop];
  if (!cmd) { console.error("Não encontrei o Electron depois da instalação. Rode `npm install` na pasta desktop e veja a mensagem de erro."); process.exit(1); }
}
const child = spawn(cmd, args, { cwd: desktop, env, detached: true, stdio: ["ignore", log, log], windowsHide: false });
child.unref();
closeSync(log);
