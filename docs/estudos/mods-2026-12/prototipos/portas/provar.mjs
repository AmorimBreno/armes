// Prova dos segredos pela entrada, com o núcleo real em modo demo e pasta de dados descartável. Na raiz do repositório:
//   node docs/estudos/mods-2026-12/prototipos/portas/provar.mjs
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const aqui = dirname(fileURLToPath(import.meta.url)), raiz = resolve(aqui, "../../../../..");
const tsx = pathToFileURL(join(raiz, "node_modules/tsx/dist/loader.mjs")).href, TOKEN = "segredo-de-teste-123456", dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const portaLivre = () => new Promise((ok) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
async function caso(nome, { avisa = true, linha, atraso = 0, espera }) {
  const dados = mkdtempSync(join(tmpdir(), "armes-portas-")), porta = await portaLivre();
  const env = { ...process.env, ARMES_PORT: String(porta), ARMES_DB: join(dados, "a.db"), ARMES_PROJECTS_DIR: join(dados, "p"), ARMES_PROJECT: join(dados, "x"), ARMES_MODE: "demo" }; delete env.ARMES_CORE_TOKEN;
  const p = spawn(process.execPath, ["--no-warnings", "--require", join(aqui, "vigia.cjs"), "--import", tsx, join(aqui, "nucleo.ts"), ...(avisa ? ["--segredos-pela-entrada"] : [])], { env, cwd: raiz, stdio: ["pipe", "ignore", "ignore"], windowsHide: true });
  let codigo = null; const saiu = new Promise((r) => p.on("exit", (c) => { codigo = c; r(); }));
  if (linha) setTimeout(() => p.stdin.writable && p.stdin.write(linha + "\n"), atraso);
  let sem = null, com = null;
  for (let i = 0; i < 150 && codigo === null && sem === null; i++) { try { sem = (await fetch(`http://127.0.0.1:${porta}/api/projects`)).status; } catch { await dorme(80); } }
  if (sem !== null) { com = (await fetch(`http://127.0.0.1:${porta}/api/projects`, { headers: { "x-armes-token": TOKEN } })).status; p.stdin.end(); await Promise.race([saiu, dorme(3000)]); if (codigo === null) p.kill(); }
  const veio = sem === null ? `não abriu a porta, saiu com código ${codigo}` : `sem token ${sem}, com token ${com}, fechar a entrada encerra: ${codigo === 0}`;
  for (let i = 0; i < 10; i++) try { rmSync(dados, { recursive: true, force: true }); break; } catch { await dorme(200); }
  const ok = veio === espera; console.log(`${ok ? "ok     " : "FALHOU "} ${nome}: ${veio}`); return ok;
}
const bom = JSON.stringify({ token: TOKEN }), aberto = "sem token 401, com token 200, fechar a entrada encerra: true", fechado = "não abriu a porta, saiu com código 3";
const r = await Promise.all([
  caso("segredo na hora", { linha: bom, espera: aberto }),
  caso("segredo 4 s depois", { linha: bom, atraso: 4000, espera: aberto }),
  caso("segredo ilegível", { linha: "isto não é JSON", espera: fechado }),
  caso("segredo nunca chega", { espera: fechado }),
  caso("navegador e testes, sem a opção: como hoje", { avisa: false, espera: "sem token 200, com token 200, fechar a entrada encerra: true" }),
]);
process.exit(r.every(Boolean) ? 0 : 1);
