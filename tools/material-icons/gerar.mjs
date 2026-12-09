// Gera os ícones do Material Icon Theme que o app usa (https://github.com/material-extensions/vscode-material-icon-theme, MIT).
// Uso:  node tools/material-icons/gerar.mjs <pasta do pacote npm "material-icon-theme">
//   ex.: npm install material-icon-theme@5.41.0 --ignore-scripts   (numa pasta temporária)
//        node tools/material-icons/gerar.mjs C:\temp\x\node_modules\material-icon-theme
// Escreve:
//   design/catalogo/vendor/material-icons/icons/*.svg        os SVGs (só os que o mapa referencia)
//   design/catalogo/vendor/material-icons/LICENSE e LEIA-ME.md
//   design/catalogo/components/app/material-map.js            window.MaterialMap (extensões, nomes de arquivo e de pasta → nome do ícone)
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const pkgDir = resolve(process.argv[2] || "");
if (!process.argv[2] || !existsSync(join(pkgDir, "dist", "material-icons.json"))) {
  console.error("Informe a pasta do pacote npm material-icon-theme (a que tem dist/material-icons.json).");
  process.exit(1);
}
const root = resolve(import.meta.dirname, "..", "..");
const vend = join(root, "design", "catalogo", "vendor", "material-icons");
const iconsOut = join(vend, "icons");
const m = JSON.parse(readFileSync(join(pkgDir, "dist", "material-icons.json"), "utf8"));
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));

const usados = new Set([m.file, m.folder, m.folderExpanded]);
const pega = (obj) => { const o = {}; for (const [k, v] of Object.entries(obj || {})) { o[k] = v; usados.add(v); } return o; };

const mapa = {
  file: m.file, folder: m.folder, folderOpen: m.folderExpanded,
  fileExtensions: pega(m.fileExtensions), fileNames: pega(m.fileNames),
  folderNames: pega(m.folderNames), folderNamesOpen: pega(m.folderNamesExpanded),
  light: { fileExtensions: pega(m.light?.fileExtensions), fileNames: pega(m.light?.fileNames), folderNames: pega(m.light?.folderNames) },
};

rmSync(iconsOut, { recursive: true, force: true });
mkdirSync(iconsOut, { recursive: true });
let n = 0;
for (const id of usados) {
  const def = m.iconDefinitions[id];
  if (!def) continue;
  const nome = def.iconPath.split("/").pop();
  const orig = join(pkgDir, "icons", nome);
  if (!existsSync(orig)) continue;
  copyFileSync(orig, join(iconsOut, nome));
  n++;
}
copyFileSync(join(pkgDir, "LICENSE"), join(vend, "LICENSE"));
writeFileSync(join(vend, "LEIA-ME.md"), `# Material Icon Theme (ícones de arquivo e pasta)

Ícones de https://github.com/material-extensions/vscode-material-icon-theme, versão ${pkg.version}, licença MIT (o texto está em LICENSE nesta pasta).
Não edite os SVGs à mão: rode \`node tools/material-icons/gerar.mjs <pasta do pacote npm>\` para atualizar (veja o cabeçalho do script).
O mapa (extensão, nome de arquivo e de pasta → ícone) fica em \`components/app/material-map.js\`; o código que usa é \`components/app/file-icons.js\`.
`);
// nome do ícone → arquivo (para quando o nome do ícone difere do nome do arquivo)
const arquivos = {};
for (const id of usados) { const def = m.iconDefinitions[id]; if (def) arquivos[id] = def.iconPath.split("/").pop().replace(/\.svg$/, ""); }
const dif = Object.fromEntries(Object.entries(arquivos).filter(([k, v]) => k !== v));
mapa.arquivos = dif;
writeFileSync(join(root, "design", "catalogo", "components", "app", "material-map.js"),
  "/* Gerado por tools/material-icons/gerar.mjs (Material Icon Theme " + pkg.version + ", MIT). Não edite à mão. */\n"
  + "window.MaterialMap = " + JSON.stringify(mapa) + ";\n");
console.log(`${n} ícones copiados; versão ${pkg.version}`);
console.log("extensões:", Object.keys(mapa.fileExtensions).length, "| nomes de arquivo:", Object.keys(mapa.fileNames).length, "| pastas:", Object.keys(mapa.folderNames).length);
