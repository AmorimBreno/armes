// Prova do isolamento com o Electron que o app já usa. Na raiz do repositório, pelo PowerShell:
//   node docs/estudos/mods-2026-12/prototipos/isolamento/rodar.mjs                    os itens leves (cerca de 1 minuto)
//   node docs/estudos/mods-2026-12/prototipos/isolamento/rodar.mjs --so=cabecalhos    só um item
//   node docs/estudos/mods-2026-12/prototipos/isolamento/rodar.mjs --provar           desliga cada defesa, uma por vez, e exige que o teste falhe
//   ... --com-placa   inclui os itens que sobrecarregam a placa de vídeo. CUIDADO: em 22/12/2026 essa carga fez o Windows reiniciar o
//                     driver de vídeo (a tela pisca, e programas que usam a placa podem fechar). Só com tudo salvo e o computador na tomada.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const LEVES = ["cabecalhos", "rede-mod", "rede-artefato", "rede-oculta", "sandbox", "navegacao", "navegacao-oculta", "permissoes-oculta", "placa-oculta", "foco", "porta-taxa", "porta-tamanho", "janela", "memoria-pagina", "memoria-mod", "fechar", "janela-fechada", "travado", "morte", "vizinhos", "processo", "fontes", "arquivos-do-vizinho", "calmo"];
const PESADOS = ["placa", "placa-de-fora"];
const aqui = dirname(fileURLToPath(import.meta.url)), comPlaca = process.argv.includes("--com-placa"), args = process.argv.slice(2).filter((a) => a !== "--com-placa");
if (!comPlaca) {
  const pedidos = args.filter((a) => /^--(so|provar)=/.test(a)).flatMap((a) => a.split("=")[1].split(","));
  if (pedidos.some((p) => PESADOS.includes(p))) { console.error("esse item sobrecarrega a placa de vídeo: leia o aviso no topo deste arquivo e use --com-placa"); process.exit(1); }
  if (args.some((a) => a.startsWith("--provar"))) args.push("--sem-placa"); else if (!args.some((a) => a.startsWith("--so="))) args.push("--so=" + LEVES.join(","));
}
let raiz = aqui; while (!existsSync(join(raiz, "desktop", "node_modules", "electron"))) { const cima = dirname(raiz); if (cima === raiz) { console.error("não achei desktop/node_modules/electron"); process.exit(1); } raiz = cima; }
const el = join(raiz, "desktop", "node_modules", "electron");
const env = { ...process.env, ISO_ELECTRON: join(el, "dist", readFileSync(join(el, "path.txt"), "utf8").trim()), ISO_FONTE: resolve(raiz, "desktop/node_modules/@fontsource/geist/files/geist-latin-400-normal.woff2") }; delete env.ELECTRON_RUN_AS_NODE;
process.exit(spawnSync(process.execPath, [join(aqui, "desktop", "tools", "isolamento.mjs"), ...args], { env, stdio: "inherit" }).status ?? 1);
