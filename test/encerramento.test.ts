/**
 * Fechar o app sem deixar processo (T1.14; docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seção 3.4). Processos de verdade: o core.cjs
 * sobe um núcleo de mentira (escrito aqui), e o main.ts de verdade roda em modo demo. O caminho dentro do Electron
 * (will-quit em main.cjs) fica de fora.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { pathToFileURL } from "node:url";
import { ROOT } from "../src/core/config.js";

interface Nucleo {
  start(): Promise<boolean>;
  stop(): Promise<void>;
  restart(): Promise<{ ok: boolean; url: string | null; moved: boolean; reason?: string }>;
  matarJa(): void;
  readonly url: string | null;
  readonly pid: number | null;
}
const { createCore } = createRequire(import.meta.url)("../desktop/src/core.cjs") as { createCore(o: object): Nucleo };
const VIGIA = join(ROOT, "desktop", "src", "core-watchdog.cjs");

const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
async function ate<T>(f: () => Promise<T | undefined | null | false> | T | undefined | null | false, oque: string, ms = 30_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await pausa(20)) {
    const v = await f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}
const vivo = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

const RAIZ = mkdtempSync(join(tmpdir(), "armes-encerramento-"));
const nucleos: Nucleo[] = [];
const filhos: ChildProcess[] = [];

/**
 * O núcleo de mentira anota em registro.txt quando sobe (e se um anterior ainda estava vivo) e quando sai.
 * FALSO=lento leva 1 s para fechar; GET /travar bloqueia o processo inteiro, como um laço infinito, sem gastar CPU.
 */
const FALSO = `
const fs = require("node:fs"), http = require("node:http"), path = require("node:path");
const registro = path.join(path.dirname(process.env.ARMES_DB), "registro.txt");
const anota = (l) => fs.appendFileSync(registro, l + "\\n");
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const antes = fs.existsSync(registro) ? [...fs.readFileSync(registro, "utf8").matchAll(/^subiu (\\d+)/gm)].map((m) => Number(m[1])) : [];
anota("subiu " + process.pid + (antes.some(vivo) ? " com o anterior vivo" : ""));
process.on("exit", () => anota("saiu " + process.pid));
if (process.env.FALSO === "lento") process.on("armes:encerrar", () => { anota("pediram " + process.pid); setTimeout(() => process.exit(0), 1000); });
http.createServer((req, res) => {
  res.end("{}");
  if (req.url === "/travar") setTimeout(() => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0), 50);
}).listen(Number(process.env.ARMES_PORT), "127.0.0.1");
`;
mkdirSync(join(RAIZ, "falso", "dist", "src", "server"), { recursive: true });
writeFileSync(join(RAIZ, "falso", "dist", "src", "server", "main.js"), FALSO);
process.env.ARMES_CORE_DIR = join(RAIZ, "falso");

function nucleo(nome: string, falso = "") {
  const dados = join(RAIZ, nome);
  const erros: string[] = [];
  const n = createCore({
    app: { isPackaged: false, getPath: () => dados }, appRoot: join(ROOT, "desktop"), keystore: { getKey: () => null }, env: () => ({ FALSO: falso }),
    log: (nivel: string, m: string) => { if (nivel === "error") erros.push(m); },
  });
  nucleos.push(n);
  return { n, erros, registro: () => readFileSync(join(dados, "registro.txt"), "utf8").trim().split("\n") };
}

/** Processo com o core-watchdog.cjs carregado, como o app faz; `ipc` deixa o teste mandar um sinal que o Windows não entrega. */
function comVigia(args: string[], env: NodeJS.ProcessEnv = {}) {
  const p = spawn(process.execPath, ["--require", VIGIA, ...args], { cwd: ROOT, env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe", "ipc"] });
  filhos.push(p);
  let saida = "";
  p.stdout!.on("data", (d) => { saida += d; });
  p.stderr!.on("data", (d) => { saida += d; });
  const fim = new Promise<number | null>((ok) => p.once("exit", (c) => ok(c)));
  return { p, fim, saida: () => saida };
}

/** O src/server/main.ts em modo demo. O Windows não entrega SIGINT nem SIGTERM a outro processo: p.send("SIGTERM") dispara o evento lá dentro. */
function servidorReal(antes = "") {
  const dados = mkdtempSync(join(RAIZ, "real-"));
  const preparo = join(dados, "preparo.cjs");
  writeFileSync(preparo, `process.on("message", (s) => process.emit(s)); process.channel.unref(); ${antes}`);
  const db = join(dados, "armes.db");
  const tsx = pathToFileURL(join(ROOT, "node_modules", "tsx", "dist", "loader.mjs")).href;
  return { db, ...comVigia(["--require", preparo, "--import", tsx, join(ROOT, "src", "server", "main.ts")],
    { ARMES_PORT: "0", ARMES_MODE: "demo", ARMES_DB: db, ARMES_PROJECTS_DIR: join(dados, "projetos"), ARMES_PROJECT: join(dados, "projeto") }) };
}

after(async () => {
  delete process.env.ARMES_CORE_DIR;
  for (const n of nucleos) n.matarJa();
  for (const p of filhos) p.kill("SIGKILL");
  await Promise.all(nucleos.map((n) => n.stop()));
  rmSync(RAIZ, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

describe("fechar o app sem deixar processo", { concurrency: true }, () => {
  test("filho que leva 1 s para fechar sai sozinho; stop() duas vezes espera a mesma saída", async () => {
    const { n, erros, registro } = nucleo("lento", "lento");
    assert.equal(await n.start(), true);
    const pid = n.pid!;
    const t0 = Date.now();
    const primeira = n.stop();
    let segundaVoltou = false;
    const segunda = n.stop().then(() => { segundaVoltou = true; });
    await ate(() => registro().includes(`pediram ${pid}`), "o pedido de encerramento");
    assert.equal(segundaVoltou, false, "a segunda chamada não volta antes de o filho sair");
    await Promise.all([primeira, segunda]);
    assert.ok(Date.now() - t0 >= 950, "esperou o filho fechar");
    assert.equal(vivo(pid), false);
    assert.deepEqual(registro(), [`subiu ${pid}`, `pediram ${pid}`, `saiu ${pid}`], "saiu pelo próprio process.exit, não derrubado");
    assert.deepEqual(erros, []);
    await n.stop(); // depois de tudo fechado também não trava
  });

  test("filho travado, que ignora o stdin, é derrubado aos 5 s", async () => {
    const { n, erros, registro } = nucleo("travado");
    assert.equal(await n.start(), true);
    const pid = n.pid!;
    await fetch(`${n.url}/travar`).then((r) => r.text());
    await pausa(150); // o bloqueio começa 50 ms depois da resposta e, travado, o filho não tem como avisar
    const t0 = Date.now();
    await n.stop();
    const ms = Date.now() - t0;
    assert.ok(ms >= 4900 && ms < 7000, `derrubado em ${ms} ms`);
    assert.equal(vivo(pid), false);
    assert.deepEqual(registro(), [`subiu ${pid}`], "não passou pela saída normal");
    assert.match(erros.join("\n"), /não saiu em 5 s; derrubando/);
  });

  test("restart() só sobe depois que o anterior saiu, na mesma porta", async () => {
    const { n, registro } = nucleo("reinicio", "lento");
    assert.equal(await n.start(), true);
    const antes = { pid: n.pid!, url: n.url };
    const r = await n.restart();
    assert.deepEqual({ ok: r.ok, url: r.url, moved: r.moved }, { ok: true, url: antes.url, moved: false });
    assert.notEqual(n.pid, antes.pid);
    assert.deepEqual(registro(), [`subiu ${antes.pid}`, `pediram ${antes.pid}`, `saiu ${antes.pid}`, `subiu ${n.pid}`]);
    await n.stop();
  });

  test("fechar no meio de um reinício não deixa um núcleo novo para trás", async () => {
    const { n, registro } = nucleo("reinicio-fechado", "lento");
    assert.equal(await n.start(), true);
    const pid = n.pid!;
    const reinicio = n.restart();
    await ate(() => registro().includes(`pediram ${pid}`), "o pedido de encerramento");
    await n.stop();
    assert.equal((await reinicio).ok, false);
    assert.equal(n.pid, null);
    assert.equal(registro().filter((l) => l.startsWith("subiu")).length, 1);
  });

  test("matarJa() derruba na hora, mesmo o filho que já estava fechando", async () => {
    const { n, registro } = nucleo("matar", "lento");
    assert.equal(await n.start(), true);
    const pid = n.pid!;
    const saida = n.stop();
    n.matarJa();
    await saida;
    assert.equal(vivo(pid), false);
    assert.ok(!registro().includes(`saiu ${pid}`));
  });

  // com o depurador aberto, um script do projeto leria na memória do núcleo o token que saiu do ambiente dele
  test("outro processo não abre o depurador do núcleo", { skip: process.platform !== "win32" }, async () => {
    const { n } = nucleo("depurador");
    assert.equal(await n.start(), true);
    assert.throws(() => (process as unknown as { _debugProcess(pid: number): void })._debugProcess(n.pid!));
    await n.stop();
  });

  test("core-watchdog: sem ninguém ouvindo, o fim do stdin encerra na hora", async () => {
    const { p, fim } = comVigia(["-e", "setInterval(() => {}, 1000); process.send('pronto')"]);
    await new Promise((ok) => p.once("message", ok));
    const t0 = Date.now();
    p.stdin!.end();
    assert.equal(await fim, 0);
    assert.ok(Date.now() - t0 < 3000, "não esperou o prazo de 4 s");
  });

  test("core-watchdog: avisa quem ouve uma vez só e encerra aos 4 s se ele não sair", async () => {
    const { p, fim, saida } = comVigia(["-e", "setInterval(() => {}, 1000); process.on('armes:encerrar', () => console.log('avisado')); process.send('pronto')"]);
    await new Promise((ok) => p.once("message", ok));
    const t0 = Date.now();
    p.stdin!.end();
    assert.equal(await fim, 0);
    const ms = Date.now() - t0;
    assert.ok(ms >= 3900 && ms < 6500, `encerrou em ${ms} ms`);
    assert.equal(saida().match(/avisado/g)?.length, 1);
  });

  test("main.ts de verdade: close() que nunca termina não prende a saída além de 3 s", async () => {
    const { fim, saida, p } = servidorReal("require(\"node:http\").Server.prototype.close = function () { return this; };");
    await ate(() => /Modo demonstração/.test(saida()) || p.exitCode !== null, "o servidor subir");
    const t0 = Date.now();
    p.send("SIGTERM"); // com o stdin aberto, o prazo do core-watchdog não entra na conta
    assert.equal(await fim, 0, saida());
    const ms = Date.now() - t0;
    assert.ok(ms >= 2900 && ms < 6000, `saiu em ${ms} ms`);
  });

  test("main.ts de verdade: a senha do app sai do ambiente na abertura, e um hook do git não a herda", async () => {
    const { p, fim, saida } = servidorReal('process.env.ARMES_CORE_TOKEN = process.env.ARMES_CAPTURA_TOKEN = "senha-de-teste"; process.on("ver", () => process.send(Object.keys(process.env).filter((k) => /^ARMES_.*TOKEN/.test(k))));');
    await ate(() => /Modo demonstração/.test(saida()) || p.exitCode !== null, "o servidor subir");
    const nomes = new Promise((ok) => p.once("message", ok));
    p.send("ver");
    assert.deepEqual(await nomes, []);
    p.send("SIGTERM");
    assert.equal(await fim, 0, saida());
  });

  // O SQLite só apaga o arquivo -wal quando o banco é fechado: sem ele, o close() do servidor rodou até o fim.
  for (const [nome, pedir] of [
    ["o fim do stdin", (p: ChildProcess) => { p.stdin!.end(); }],
    ["SIGTERM", (p: ChildProcess) => { p.send("SIGTERM"); }],
    ["SIGINT duas vezes", (p: ChildProcess) => { p.send("SIGINT"); p.send("SIGINT"); }],
  ] as const) {
    test(`main.ts de verdade: com ${nome}, fecha os bancos e sai`, async () => {
      const { p, fim, saida, db } = servidorReal();
      await ate(() => /Modo demonstração/.test(saida()) || p.exitCode !== null, "o servidor subir");
      assert.ok(existsSync(`${db}-wal`), `o banco está aberto (${saida()})`);
      pedir(p);
      assert.equal(await fim, 0, saida());
      assert.equal(existsSync(`${db}-wal`), false, "saiu sem fechar o banco");
    });
  }
});
