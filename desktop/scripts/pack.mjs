#!/usr/bin/env node
// Empacota o Armes num executável do Windows: desktop/dist/Armes-win32-x64/Armes.exe
// Passos: fontes locais → copia o design para renderer/ → @electron/packager → núcleo em resources/core (stage-core.mjs).
//   node scripts/pack.mjs
//   node scripts/pack.mjs --no-core-build   não recompila o núcleo (usa o dist/ que já está na raiz)
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const run = (script, ...args) => {
  const r = spawnSync(process.execPath, [join(desktop, "scripts", script), ...args], { cwd: desktop, stdio: "inherit" });
  if (r.status !== 0) { console.error(`Falhou: ${script}`); process.exit(r.status || 1); }
};

if (!existsSync(join(desktop, "fonts", "fonts.css"))) run("build-fonts.mjs");
run("stage-renderer.mjs");

const mod = await import("@electron/packager");
const packager = mod.packager || mod.default;
const electronVersion = JSON.parse(readFileSync(join(desktop, "node_modules", "electron", "package.json"), "utf8")).version;
// ARMES_DIST muda a pasta de saída (útil se algum programa estiver segurando dist/ aberta e o Windows não deixar apagar).
const out = join(desktop, process.env.ARMES_DIST || "dist");
const target = join(out, "Armes-win32-x64");
rmSync(target, { recursive: true, force: true });

console.log(`Empacotando Armes (Electron ${electronVersion})…`);
const paths = await packager({
  dir: desktop,
  out,
  name: "Armes",
  executableName: "Armes",
  platform: "win32",
  arch: "x64",
  electronVersion,
  overwrite: true,
  asar: false, // o app é pequeno; sem asar o protocolo lê os arquivos direto e abre mais rápido
  prune: false,
  icon: join(desktop, "build", "armes.ico"),
  appCopyright: "Armes",
  win32metadata: { CompanyName: "Armes", FileDescription: "Armes", ProductName: "Armes", InternalName: "Armes", OriginalFilename: "Armes.exe" },
  // A casca não tem dependências em tempo de execução: só entram src, fonts, renderer, build e package.json.
  // O núcleo e as dependências dele são copiados depois, para resources/core (stage-core.mjs).
  ignore: [/^\/node_modules(\/|$)/, /^\/tools(\/|$)/, /^\/scripts(\/|$)/, /^\/dist[^/]*(\/|$)/, /^\/\.scratch(\/|$)/, /^\/package-lock\.json$/, /^\/\.gitignore$/, /^\/\.env[^/]*$/, /^\/README\.md$/, /^\/DISTRIBUICAO\.md$/],
  quiet: true,
});

const exe = join(paths[0] || target, "Armes.exe");
if (!existsSync(exe)) { console.error("O empacotamento terminou mas Armes.exe não apareceu em " + target); process.exit(1); }
// O processo principal tem o token do núcleo e a chave: um script da máquina não pode abrir o depurador dele (o do núcleo, core.cjs fecha).
const { flipFuses, FuseVersion, FuseV1Options } = await import("@electron/fuses");
await flipFuses(exe, { version: FuseVersion.V1, [FuseV1Options.EnableNodeCliInspectArguments]: false });
// O Electron traz 55 idiomas do Chromium (~48 MB). O app é em português: ficam pt-BR e en-US (o Chromium exige o en-US).
const locales = join(dirname(exe), "locales");
if (existsSync(locales)) {
  let removed = 0;
  for (const f of readdirSync(locales)) if (f.endsWith(".pak") && !["pt-BR.pak", "en-US.pak"].includes(f)) { rmSync(join(locales, f), { force: true }); removed++; }
  console.log(`Idiomas do Chromium: removidos ${removed}, mantidos pt-BR e en-US.`);
}
// O núcleo (servidor do harness) vai ao lado do app, em resources/core: o main.cjs sobe dist/src/server/main.js com o Node do Electron.
run("stage-core.mjs", join(dirname(exe), "resources", "core"), ...(process.argv.includes("--no-core-build") ? ["--no-build"] : []));
writeFileSync(join(out, ".packed.json"), JSON.stringify({ at: Date.now(), exe }));
const mb = (function size(d) { let n = 0; for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); n += e.isDirectory() ? size(p) : statSync(p).size; } return n; })(dirname(exe)) / 1048576;
console.log(`Pronto: ${exe} (${Math.round(mb)} MB)`);
