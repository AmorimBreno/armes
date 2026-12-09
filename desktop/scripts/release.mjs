#!/usr/bin/env node
// Prepara uma versão para publicar: sobe a versão do app, gera o instalador e o arquivo de hash (SHA-256).
//   node scripts/release.mjs 1.0.1        (ou: npm run release -- 1.0.1)  gera o instalador AQUI
//   node scripts/release.mjs 1.0.1 --so-versao   só sobe a versão e mostra os comandos da tag (o GitHub Actions gera e publica o instalador)
// NÃO publica nada. No fim imprime o comando do GitHub para criar o release (você decide quando rodar).
// O app instalado procura a versão mais nova nos Releases do repositório e confere este hash antes de instalar.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || "")) { console.error("Uso: node scripts/release.mjs <x.y.z>   (ex.: 1.0.1)"); process.exit(1); }

const pkgPath = join(desktop, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const cmp = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
if (cmp(version, pkg.version) <= 0) { console.error(`A versão nova (${version}) precisa ser maior que a atual (${pkg.version}).`); process.exit(1); }
writeFileSync(pkgPath, readFileSync(pkgPath, "utf8").replace(/("version":\s*")[^"]+(")/, `$1${version}$2`));

if (process.argv.includes("--so-versao")) {
  console.log(`Versão do app: ${version}. Agora:
  git add desktop/package.json && git commit -m "chore: versão ${version}"
  git tag v${version}
  git push origin main v${version}
O GitHub Actions gera o instalador e publica o release (acompanhe na aba Actions).`);
  process.exit(0);
}

const r = spawnSync(process.execPath, [join(desktop, "scripts", "make-installer.mjs")], { cwd: desktop, stdio: "inherit" });
if (r.status !== 0) { console.error("O instalador falhou; a versão em package.json já foi alterada (volte com git checkout se quiser)."); process.exit(r.status || 1); }

const exe = join(desktop, "dist-installer", `Armes-Setup-${version}.exe`);
const sha = createHash("sha256").update(readFileSync(exe)).digest("hex");
writeFileSync(exe + ".sha256", `${sha}  Armes-Setup-${version}.exe\n`);
console.log(`\nSHA-256: ${sha}`);
console.log(`\nPara publicar (depois de commitar e dar push do código):\n  gh release create v${version} "${exe}" "${exe}.sha256" --repo AmorimBreno/armes --title "Armes ${version}" --notes "O que mudou nesta versão"`);
