#!/usr/bin/env node
// Gera o instalador do Windows: desktop/dist-installer/Armes-Setup-<versão>.exe
// Instalação por usuário (não pede administrador): copia o app para %LOCALAPPDATA%\Programs\Armes,
// cria os atalhos "Armes" na Área de Trabalho e no Menu Iniciar e registra o desinstalador.
// Passos: empacota (scripts/pack.mjs) e embrulha a pasta empacotada com o electron-builder (NSIS).
//   node scripts/make-installer.mjs            empacota e gera o instalador
//   node scripts/make-installer.mjs --no-pack  reaproveita o dist/Armes-win32-x64 que já existe
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packed = join(desktop, process.env.ARMES_DIST || "dist", "Armes-win32-x64");
const run = (cmd, args, opts) => {
  const r = spawnSync(cmd, args, { cwd: desktop, stdio: "inherit", shell: process.platform === "win32" && /\.cmd$/.test(cmd), ...opts });
  if (r.status !== 0) { console.error(`Falhou: ${cmd} ${args.join(" ")}`); process.exit(r.status || 1); }
};

if (process.platform !== "win32") { console.error("O instalador é só para Windows."); process.exit(1); }
if (!process.argv.includes("--no-pack")) run(process.execPath, [join(desktop, "scripts", "pack.mjs")]);
if (!existsSync(join(packed, "Armes.exe"))) { console.error("Não achei " + join(packed, "Armes.exe") + ". Rode sem --no-pack."); process.exit(1); }

const out = join(desktop, "dist-installer");
rmSync(out, { recursive: true, force: true });
const builder = join(desktop, "node_modules", ".bin", "electron-builder.cmd");
run(builder, ["--prepackaged", packed, "--win", "nsis", "--x64", "--publish", "never"]);

const exe = existsSync(out) ? readdirSync(out).find((f) => /^Armes-Setup-.*\.exe$/.test(f)) : null;
if (!exe) { console.error("O electron-builder terminou, mas o instalador não apareceu em " + out); process.exit(1); }
console.log(`\nPronto: ${join(out, exe)} (${Math.round(statSync(join(out, exe)).size / 1048576)} MB)`);
