#!/usr/bin/env node
// Só para empacotar: copia para desktop/renderer APENAS o que o app final (components/app/app.html) usa:
// as folhas de estilo e os scripts que ele carrega (e os @import do CSS). O catálogo, as páginas de estudo
// e os fundamentos não entram no executável. Em desenvolvimento o app lê design/catalogo direto.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = resolve(desktop, "..", "design", "catalogo");
const OUT = join(desktop, "renderer");
const ENTRY = join(SRC, "components", "app", "app.html");
if (!existsSync(ENTRY)) { console.error("Não achei " + ENTRY); process.exit(1); }

const files = new Set();
function add(file) {
  file = normalize(file);
  if (files.has(file)) return;
  if (!file.startsWith(SRC + sep)) throw new Error("Arquivo fora do design: " + file);
  if (!existsSync(file)) { console.warn("[renderer] referenciado e ausente: " + relative(SRC, file)); return; }
  files.add(file);
  const text = readFileSync(file, "utf8");
  const base = dirname(file);
  const local = (u) => u && !/^([a-z][a-z0-9+.-]*:|\/\/|#|data:)/i.test(u);
  if (file.endsWith(".html")) {
    for (const m of text.matchAll(/<(?:link|script)\b[^>]*?(?:href|src)="([^"]+)"/g)) if (local(m[1])) add(join(base, m[1].split(/[?#]/)[0]));
  } else if (file.endsWith(".css")) {
    for (const m of text.matchAll(/@import\s+(?:url\()?["']?([^"')]+)["']?\)?/g)) if (local(m[1])) add(join(base, m[1]));
    for (const m of text.matchAll(/url\(["']?([^"')]+)["']?\)/g)) if (local(m[1])) add(join(base, m[1].split(/[?#]/)[0]));
  }
}
add(ENTRY);

rmSync(OUT, { recursive: true, force: true });
for (const f of files) {
  const to = join(OUT, relative(SRC, f));
  mkdirSync(dirname(to), { recursive: true });
  cpSync(f, to);
}
// Imagens que os dados do app referenciam por JS (ex.: as referências do projeto Armes): não aparecem no HTML, então copia a pasta inteira.
const ASSETS = join(SRC, "assets");
let assetCount = 0;
if (existsSync(ASSETS)) {
  cpSync(ASSETS, join(OUT, "assets"), { recursive: true });
  const count = (d) => readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(join(d, e.name)) : 1), 0);
  assetCount = count(join(OUT, "assets"));
}
// Bibliotecas de terceiros carregadas sob demanda por JS (Prettier standalone, só no 1º "Formatar"): não aparecem no HTML, então copia a pasta vendor/ inteira.
const VENDOR = join(SRC, "vendor");
let vendorCount = 0;
if (existsSync(VENDOR)) {
  cpSync(VENDOR, join(OUT, "vendor"), { recursive: true });
  const countV = (d) => readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? countV(join(d, e.name)) : 1), 0);
  vendorCount = countV(join(OUT, "vendor"));
}
console.log(`renderer/ pronto para empacotar: ${files.size} arquivos do app + ${assetCount} imagens + ${vendorCount} arquivos de vendor/ (sem catálogo nem páginas de estudo).`);
