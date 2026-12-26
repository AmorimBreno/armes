/**
 * Parar e tempo esgotado no `bash` das ferramentas (Workspace.execAsync). No Windows, o Git Bash quebra a ligação entre pai e
 * filho quando um script dele abre outro programa: `npm run dev` deixava o servidor vivo. Os processos aqui são de verdade e
 * rodam arquivos de uma pasta temporária de nome único; no fim, só quem tem essa pasta na linha de comando é encerrado.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";
import { policyForMode } from "../src/agent/permissions.js";
import { Workspace } from "../src/agent/tools.js";
import { ROOT } from "../src/core/config.js";

const base = mkdtempSync(join(tmpdir(), "armes-bash-parar-"));
const servidor = join(base, "servidor.mjs");
/** grava o próprio pid, sobe um filho se pedido e fica no ar; sai sozinho em 90 s, por garantia */
writeFileSync(
  servidor,
  `import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
const [, eu, nome, filho] = process.argv;
if (filho) spawn(process.execPath, [eu, filho], { stdio: "ignore" });
setTimeout(() => process.exit(0), 90_000);
writeFileSync(new URL(nome + ".pid", import.meta.url), String(process.pid));
console.log("no ar: " + nome);
// só enche a saída com o filho no ar: antes disso, o comando seria encerrado sem ele ter nascido
if (nome === "cheia") {
  const espera = setInterval(() => {
    if (!existsSync(new URL(filho + ".pid", import.meta.url))) return;
    clearInterval(espera);
    console.log("x".repeat(5000));
  }, 20);
}
`,
);
const caminho = servidor.replaceAll("\\", "/");
const nomes = ["parar", "tempo", "cheia", "fechou"];
writeFileSync(join(base, "package.json"), JSON.stringify({ name: "app", private: true, scripts: Object.fromEntries(nomes.map((n) => [n, `node ${caminho} ${n} ${n}-neto`])) }));

function nossos(): number[] {
  const r =
    process.platform === "win32"
      ? spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", `Get-CimInstance Win32_Process | Where-Object { $_.Name -ne 'powershell.exe' -and $_.CommandLine -like '*${basename(base)}*' } | ForEach-Object { $_.ProcessId }`], { encoding: "utf8", windowsHide: true })
      : spawnSync("sh", ["-c", `ps -A -o pid=,args= | grep '${basename(base)}' | grep -v grep | awk '{print $1}'`], { encoding: "utf8" });
  return (r.stdout ?? "").split(/\s+/).filter(Boolean).map(Number);
}
after(() => {
  const sobra = nossos();
  for (const pid of sobra)
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      /* já saiu */
    }
  rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  assert.deepEqual(sobra, [], "sobrou processo depois dos testes");
});

const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
async function ate<T>(f: () => T | undefined | null | false, oque: string, ms = 20_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await pausa(25)) {
    const v = f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}
function vivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
const pidDe = (nome: string) => ate(() => existsSync(join(base, `${nome}.pid`)) && Number(readFileSync(join(base, `${nome}.pid`), "utf8")), `${nome} no ar`);
const doisPids = async (nome: string) => [await pidDe(nome), await pidDe(`${nome}-neto`)];
/** a varredura pode terminar depois da resposta, mas termina */
const morreram = (pids: number[]) => ate(() => !pids.some(vivo), `processos ${pids.join(" e ")} encerrados`, 10_000);
const ws = (bash: Partial<ReturnType<typeof policyForMode>["bash"]> = {}) => {
  const p = policyForMode("autonomous");
  return new Workspace(base, { policy: { ...p, bash: { ...p.bash, ...bash } } });
};

test("Parar no meio de `npm run dev` encerra o servidor e o filho dele", async () => {
  const ac = new AbortController();
  const chamada = ws().execAsync("bash", { command: "npm run parar" }, { signal: ac.signal });
  const pids = await doisPids("parar");
  ac.abort();
  assert.match(await chamada, /\[interrompido\]\n\[exit null\]$/);
  await morreram(pids);
});

test("tempo esgotado com o servidor em `&` encerra os dois", async () => {
  const chamada = ws().execAsync("bash", { command: "npm run tempo & wait", timeout_ms: 6_000 });
  const pids = await doisPids("tempo");
  assert.match(await chamada, /\[tempo esgotado\]\n\[exit null\]$/);
  await morreram(pids);
});

test("saída acima do limite também encerra a árvore inteira", async () => {
  const chamada = ws({ maxOutputBytes: 2000 }).execAsync("bash", { command: "npm run cheia" });
  const pids = await doisPids("cheia");
  assert.match(await chamada, /\[saída cortada\]\n\[exit null\]$/);
  await morreram(pids);
});

test("o aviso de grupo não aparece: mesma saída da versão síncrona, também nos erros", async () => {
  const w = ws();
  for (const command of ["echo 'ação'", "true", "printf sem-quebra", "echo a\nnao-existe-mesmo", "echo (", "echo a\nif then", "echo $LINENO; echo ruim >&2; exit 3", "# comentário\necho armes-grupo 12", "cat <<X\ndentro\nX"])
    assert.equal(await w.execAsync("bash", { command }), w.exec("bash", { command }), command);
});

test("núcleo que sai logo depois do Parar não deixa o servidor para trás", async () => {
  const script = join(base, "nucleo.mts");
  const url = (p: string) => JSON.stringify(pathToFileURL(join(ROOT, p)).href);
  writeFileSync(
    script,
    `import { existsSync } from "node:fs";
import { policyForMode } from ${url("src/agent/permissions.ts")};
import { Workspace } from ${url("src/agent/tools.ts")};
const ac = new AbortController();
const chamada = new Workspace(${JSON.stringify(base)}, { policy: policyForMode("autonomous") }).execAsync("bash", { command: "npm run fechou" }, { signal: ac.signal });
setTimeout(() => process.exit(9), 60_000).unref();
const olhar = setInterval(() => {
  if (!existsSync(${JSON.stringify(join(base, "fechou-neto.pid"))})) return;
  clearInterval(olhar);
  ac.abort();
  process.exit(0);
}, 25);
await chamada;
`,
  );
  const nucleo = spawn(process.execPath, ["--import", pathToFileURL(join(ROOT, "node_modules/tsx/dist/loader.mjs")).href, script], { stdio: ["ignore", "ignore", "inherit"], windowsHide: true });
  const saiu = new Promise<number | null>((ok) => nucleo.on("exit", ok));
  const pids = await doisPids("fechou");
  assert.equal(await saiu, 0);
  await morreram(pids);
});
