// Roda um protótipo com o Electron que o app já usa. Exemplos, a partir da raiz do repositório:
//   node docs/estudos/mods-2026-12/prototipos/rodar.mjs pagina-oculta
//   node docs/estudos/mods-2026-12/prototipos/rodar.mjs painel-existente
//   node docs/estudos/mods-2026-12/prototipos/rodar.mjs conferidor --jeito=arvore --cena=custo --pasta=exemplo
// A janela abre quase transparente e fora do foco. Nada do app é alterado, e nenhum dado da pessoa é lido.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const aqui = dirname(fileURLToPath(import.meta.url)), raiz = resolve(aqui, "../../../.."), [nome, ...resto] = process.argv.slice(2);
if (!nome || !existsSync(join(aqui, nome, "package.json"))) { console.error("uso: rodar.mjs <pagina-oculta|painel-existente|conferidor> [opções]"); process.exit(1); }
const el = join(raiz, "desktop", "node_modules", "electron"), bin = join(el, "dist", readFileSync(join(el, "path.txt"), "utf8").trim());
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const r = spawnSync(bin, [join(aqui, nome), ...resto.map((a) => (a.startsWith("--pasta=") ? "--pasta=" + resolve(aqui, nome, a.slice(8)) : a))], { env, encoding: "utf8", timeout: 70000, windowsHide: true });
process.stdout.write(r.stdout || ""); process.exit(r.status ?? 1);
