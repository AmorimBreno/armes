#!/usr/bin/env node
// Gera desktop/fonts/ (fonts.css + woff2) a partir de @fontsource: fontes locais, sem internet.
// Roda sozinho depois do npm install (postinstall) e dá para rodar na mão: node scripts/build-fonts.mjs
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(desktop, "fonts");
// [família no CSS, pacote @fontsource, pesos pedidos pelo design]
const FONTS = [
  ["Geist", "geist", [400, 500, 600]],
  ["Geist Mono", "geist-mono", [400, 500]],
  ["Instrument Sans", "instrument-sans", [500, 600, 700]],
  // só a página de tipografia do catálogo usa as próximas quatro
  ["Schibsted Grotesk", "schibsted-grotesk", [500, 600, 700]],
  ["Hanken Grotesk", "hanken-grotesk", [400, 500, 600]],
  ["Onest", "onest", [500, 600, 700]],
  ["Figtree", "figtree", [400, 500, 600]],
];

const missing = FONTS.filter(([, pkg]) => !existsSync(join(desktop, "node_modules", "@fontsource", pkg)));
if (missing.length) { console.warn("[fontes] faltam pacotes @fontsource (" + missing.map((m) => m[1]).join(", ") + "); o app usará fontes do sistema até rodar npm install."); process.exit(0); }

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "files"), { recursive: true });
let css = "/* Gerado por scripts/build-fonts.mjs a partir de @fontsource. Fontes locais, sem internet. */\n";
let n = 0;
for (const [family, pkg, weights] of FONTS) {
  const base = join(desktop, "node_modules", "@fontsource", pkg);
  for (const w of weights) {
    const src = readFileSync(join(base, `${w}.css`), "utf8");
    for (const m of src.matchAll(/\/\*\s*([a-z0-9-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)) {
      const id = m[1];
      if (!/-(latin|latin-ext)-\d+-normal$/.test(id)) continue; // pt-BR só precisa de latin e latin-ext
      const from = join(base, "files", `${id}.woff2`);
      if (!existsSync(from)) continue;
      cpSync(from, join(OUT, "files", `${id}.woff2`));
      const range = (m[2].match(/unicode-range:\s*([^;]+);/) || [])[1];
      // font-display: block — as fontes são locais e carregam em milissegundos; trocar de fonte no meio da animação faria o texto pular.
      css += `@font-face{font-family:"${family}";font-style:normal;font-weight:${w};font-display:block;src:url("./files/${id}.woff2") format("woff2");${range ? `unicode-range:${range};` : ""}}\n`;
      n++;
    }
  }
}
writeFileSync(join(OUT, "fonts.css"), css);
console.log(`[fontes] ${n} @font-face locais em desktop/fonts`);
