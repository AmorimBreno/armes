/**
 * Processos em segundo plano da conversa. Aqui os processos são de verdade. Todos rodam `servidor.mjs` de uma pasta temporária
 * de nome único: no fim, com teste passando ou falhando, só quem tem essa pasta na linha de comando é encerrado.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { arvore, lerSistema } from "../src/agent/arvore-processos.js";
import { policyForMode } from "../src/agent/permissions.js";
import { Workspace } from "../src/agent/tools.js";
import type { CtxFerramenta } from "../src/conversa/tipos.js";
import { encerrarOrfaos, ferramentaProcesso, MAX_SAIDA_GUARDADA, Processos, rodarEmSegundoPlano } from "../src/conversa/ferramentas/processos.js";
import { ROOT } from "../src/core/config.js";

const base = mkdtempSync(join(tmpdir(), "armes-processos-"));
const marca = basename(base);

/** `servidor.mjs <nome> [filho]`: grava o próprio pid, sobe um filho se pedido e fica no ar. Sai sozinho em 90 s, por garantia. */
writeFileSync(
  join(base, "servidor.mjs"),
  `import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
const [, eu, nome, filho] = process.argv;
if (filho) spawn(process.execPath, [eu, filho], { stdio: "ignore" });
setTimeout(() => process.exit(0), 90_000);
writeFileSync(new URL(nome + ".pid", import.meta.url), String(process.pid));
console.log("no ar: " + nome);
`,
);

/** Linhas de comando com a pasta deste teste: nada além do que ele criou. */
function nossos(): number[] {
  const r =
    process.platform === "win32"
      ? spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", `Get-CimInstance Win32_Process | Where-Object { $_.Name -ne 'powershell.exe' -and $_.CommandLine -like '*${marca}*' } | ForEach-Object { $_.ProcessId }`], { encoding: "utf8", windowsHide: true })
      : spawnSync("sh", ["-c", `ps -A -o pid=,args= | grep '${marca}' | grep -v grep | awk '{print $1}'`], { encoding: "utf8" });
  return (r.stdout ?? "").split(/\s+/).filter(Boolean).map(Number);
}

const criados: Processos[] = [];
after(async () => {
  await Promise.all(criados.map((p) => p.pararTodos()));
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
async function ate<T>(f: () => T | undefined | null | false | Promise<T | undefined | null | false>, oque: string, ms = 20_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await pausa(25)) {
    const v = await f();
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
const servidor = (nome: string, filho = "") => `node "${join(base, "servidor.mjs").replaceAll("\\", "/")}" ${nome} ${filho}`.trim();

function processos(o: Partial<ConstructorParameters<typeof Processos>[0]> = {}) {
  const db = new DatabaseSync(":memory:");
  // o prazo de verdade é 5 s; a máquina dos testes pode estar carregada, e aqui importa que todos saiam
  const p = new Processos({ projeto: "proj", db, prazoMs: 30_000, ...o });
  criados.push(p);
  const linhas = () => db.prepare("SELECT pid, inicio, projeto, comando FROM conversa_processos").all() as { pid: number; inicio: string; projeto: string; comando: string }[];
  return { p, db, linhas };
}

function ctx(o: { modo?: CtxFerramenta["modo"]; onAsk?: () => "allow" | "deny"; signal?: AbortSignal } = {}): CtxFerramenta {
  const modo = o.modo ?? "autonomous";
  const ws = new Workspace(base, { policy: policyForMode(modo), ...(o.onAsk ? { onAsk: o.onAsk } : {}) });
  return { dir: base, ws, quem: "chefe", modo, dominios: new Set(), veImagem: true, ...(o.signal ? { signal: o.signal } : {}) };
}

test("npm run dev: parar encerra o servidor e o filho dele, e as linhas do banco saem (sem o segredo do comando)", async () => {
  const dir = join(base, "app");
  mkdirSync(dir);
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "app", private: true, scripts: { dev: "node ../servidor.mjs npm-pai npm-neto" } }));
  const { p, linhas } = processos();
  const { id } = p.iniciar(`cd "${dir.replaceAll("\\", "/")}" && MEU_TOKEN=abc123segredo npm run dev`, { cwd: base });
  const pids = [await pidDe("npm-pai"), await pidDe("npm-neto")];
  await ate(() => linhas().length, "linha no banco");
  assert.ok(linhas().every((l) => l.projeto === "proj" && l.comando.includes("npm run dev") && !l.comando.includes("abc123segredo") && /^\d+$/.test(l.inicio)));
  assert.deepEqual(p.listar().map((x) => x.id), [id]);
  let saida = "";
  await ate(() => (saida += p.ver(id).saida).includes("no ar: npm-pai"), "saída do servidor");
  assert.doesNotMatch(saida, /armes-grupo/);
  assert.doesNotMatch(p.ver(id).saida, /no ar/, "ver devolve só o que é novo");
  await p.parar(id);
  assert.deepEqual(pids.map(vivo), [false, false]);
  assert.deepEqual(p.listar(), []);
  assert.deepEqual(linhas(), []);
  const fim = p.ver(id);
  assert.equal(fim.rodando, false);
  assert.equal(fim.codigo, undefined, "encerrado por nós não tem código");
});

test("shell que sai e deixa dois servidores: continua rodando, e pararTodos não deixa sobra", async () => {
  const { p, linhas } = processos();
  const { id } = p.iniciar(`${servidor("solto-a", "solto-neto")} & ${servidor("solto-b")} > /dev/null 2>&1 &`, { cwd: base });
  const pids = await Promise.all(["solto-a", "solto-neto", "solto-b"].map(pidDe));
  await ate(() => pids.slice(0, 1).every((x) => linhas().some((l) => l.pid === x)), "os que sobraram estão no banco");
  assert.equal(p.ver(id).rodando, true);
  await p.pararTodos();
  assert.deepEqual(pids.map(vivo), [false, false, false]);
  assert.equal(p.ver(id).rodando, false);
  assert.deepEqual(linhas(), []);
});

test("comando que sai na hora volta com a saída e o código, sem linha no banco", async () => {
  const { p, linhas } = processos({ esperaMs: 20_000 });
  const r = await rodarEmSegundoPlano(p, { command: "echo instalação; echo ruim >&2; exit 3", segundo_plano: true }, ctx());
  assert.match(r, /instalação\n/);
  assert.match(r, /ruim\n/);
  assert.match(r, /\n\[exit 3\]$/);
  const f = ferramentaProcesso(p);
  assert.equal(await f.run({ id: "p1", acao: "ver" }, ctx()), "p1 terminou com código 3\n(nada novo na saída)");
  assert.match(String(await f.run({ id: "p1", acao: "parar" }, ctx())), /terminou com código 3/);
  assert.deepEqual(p.listar(), []);
  assert.deepEqual(linhas(), []);
  // saída e erro são dois canais: a ordem entre eles não é garantida
  const torto = await rodarEmSegundoPlano(p, { command: "echo antes\nif then" }, ctx());
  assert.match(torto, /^antes$/m);
  assert.match(torto, /syntax error[^]*\n\[exit 2\]$/);
  assert.doesNotMatch(torto, /armes-grupo/);
});

test("o quinto é recusado; depois de pararTodos a conversa volta a iniciar", async () => {
  const { p } = processos({ esperaMs: 1 });
  const nomes = ["q1", "q2", "q3", "q4"];
  for (const n of nomes) assert.match(await rodarEmSegundoPlano(p, { command: servidor(n) }, ctx()), /^processo p\d em segundo plano/);
  assert.match(await rodarEmSegundoPlano(p, { command: servidor("q5") }, ctx()), /^erro: já há 4 processos em segundo plano \(p1: .*p4: /);
  const pids = await Promise.all(nomes.map(pidDe));
  await p.pararTodos();
  assert.deepEqual(pids.map(vivo), [false, false, false, false]);
  assert.equal(existsSync(join(base, "q5.pid")), false);
  const { id } = p.iniciar("echo de novo", { cwd: base });
  await p.aguardar(id, 20_000);
  assert.match(p.ver(id).saida, /de novo/);
});

test("nada inicia quando a política nega, o usuário nega, o modo é planejar ou o trabalho foi parado", async () => {
  const { p } = processos();
  const marcar = `node -e "require('fs').writeFileSync('iniciou.txt','x')"`;
  const roda = (command: string, c: CtxFerramenta) => rodarEmSegundoPlano(p, { command, segundo_plano: true }, c);
  assert.match(await roda(`${marcar}; sudo ls`, ctx()), /^erro: bloqueado pela política/);
  assert.match(await roda(marcar, ctx({ modo: "plan" })), /^erro: bloqueado pela política/);
  let perguntas = 0;
  const nega = ctx({ modo: "default", onAsk: () => (perguntas++, "deny") });
  assert.match(await roda("npm run dev", nega), /^erro: requer aprovação/);
  assert.equal(perguntas, 1);
  // instalação e rede perguntam até no autônomo (seção 5.10 do plano)
  assert.match(await roda("npx pacote@1", ctx({ onAsk: () => (perguntas++, "deny") })), /^erro: requer aprovação/);
  assert.equal(perguntas, 2);
  const ja = new AbortController();
  ja.abort();
  assert.equal(await roda("echo oi", ctx({ signal: ja.signal })), "erro: interrompido");
  assert.match(await roda("  ", ctx()), /^erro: bash precisa de command/);
  assert.deepEqual(p.listar(), []);
  assert.throws(() => p.ver("p1"), /não há processo/, "nenhum chegou a existir");
  assert.equal(existsSync(join(base, "iniciou.txt")), false);
});

test("id desconhecido, ação inválida e pasta que não existe voltam como erro explicado", async () => {
  const { p } = processos();
  const f = ferramentaProcesso(p);
  assert.match(String(await f.run({ id: "p9", acao: "ver" }, ctx())), /^erro: não há processo "p9" \(nenhum está rodando\)/);
  assert.match(String(await f.run({ id: "p9", acao: "parar" }, ctx())), /^erro: não há processo "p9"/);
  assert.match(String(await f.run({ id: "p9", acao: "reiniciar" }, ctx())), /^erro: `acao`/);
  await assert.rejects(p.parar("p9"), /não há processo/);
  const { id } = p.iniciar("echo oi", { cwd: join(base, "nao-existe") });
  await p.aguardar(id, 20_000);
  const r = p.ver(id);
  assert.equal(r.rodando, false);
  assert.match(r.saida, /^erro: .*ENOENT/);
});

test("chave de provedor no ambiente do núcleo não chega ao processo", async (t: TestContext) => {
  const antes = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "sk-falsa-do-nucleo";
  t.after(() => void (antes === undefined ? delete process.env.OPENROUTER_API_KEY : (process.env.OPENROUTER_API_KEY = antes)));
  const { p } = processos();
  const mostrar = `node -e "console.log('ambiente', JSON.stringify(process.env))"`;
  const a = p.iniciar(mostrar, { cwd: base });
  const b = p.iniciar(mostrar, { cwd: base, env: { ...process.env, tavily_api_key: "tv-falsa", OUTRA: "passa" } });
  await Promise.all([p.aguardar(a.id, 20_000), p.aguardar(b.id, 20_000)]);
  const [sa, sb] = [p.ver(a.id).saida, p.ver(b.id).saida];
  assert.match(sa, /ambiente \{/);
  assert.doesNotMatch(sa + sb, /sk-falsa-do-nucleo|OPENROUTER_API_KEY/);
  if (process.platform === "win32") assert.doesNotMatch(sb, /tv-falsa/);
  assert.match(sb, /"OUTRA":"passa"/);
});

test("a saída guardada é circular e não parte letra com acento", async () => {
  const { p } = processos();
  const { id } = p.iniciar(`node -e "process.stdout.write('começo' + 'ç'.repeat(300000) + 'fim')"`, { cwd: base });
  await p.aguardar(id, 20_000);
  const { saida, codigo } = p.ver(id);
  assert.equal(codigo, 0);
  assert.match(saida, /^\[… 1000\d\d caracteres mais antigos descartados …\]\nç+fim$/);
  assert.equal(saida.length - saida.indexOf("\n") - 1, MAX_SAIDA_GUARDADA);
  assert.equal(p.ver(id).saida, "");
});

test("sem a lista do sistema (PowerShell bloqueado) parar ainda encerra a árvore", async () => {
  const { p, linhas } = processos({ ler: () => Promise.reject(new Error("bloqueado")) });
  const { id } = p.iniciar(`${servidor("sem-lista", "sem-lista-neto")} & wait`, { cwd: base });
  const pids = [await pidDe("sem-lista"), await pidDe("sem-lista-neto")];
  await p.parar(id);
  assert.deepEqual(pids.map(vivo), [false, false]);
  assert.equal(p.ver(id).rodando, false);
  assert.deepEqual(linhas(), []);
});

/** Um núcleo à parte, com banco em arquivo, que sobe um servidor e avisa quando a linha dele está no banco. */
function outroNucleo(nome: string, depois: string) {
  const arquivo = join(base, `${nome}.db`);
  const script = join(base, `${nome}.mts`);
  const url = (p: string) => JSON.stringify(pathToFileURL(join(ROOT, p)).href);
  writeFileSync(
    script,
    `import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { Processos } from ${url("src/conversa/ferramentas/processos.ts")};
const db = new DatabaseSync(${JSON.stringify(arquivo)});
const p = new Processos({ projeto: "proj", db });
p.iniciar(${JSON.stringify(`${servidor(`${nome}-pai`, `${nome}-neto`)} & wait`)}, { cwd: ${JSON.stringify(base)} });
setTimeout(() => process.exit(9), 60_000).unref();
const olhar = setInterval(() => {
  if (!existsSync(${JSON.stringify(join(base, `${nome}-neto.pid`))}) || !db.prepare("SELECT 1 FROM conversa_processos").get()) return;
  clearInterval(olhar);
  console.log("pronto");
  ${depois}
}, 50);
`,
  );
  const nucleo = spawn(process.execPath, ["--import", pathToFileURL(join(ROOT, "node_modules/tsx/dist/loader.mjs")).href, script], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true });
  let saida = "";
  nucleo.stdout.on("data", (b: Buffer) => (saida += b.toString()));
  const saiu = new Promise<number | null>((ok) => nucleo.on("exit", (c) => ok(c)));
  return { nucleo, saiu, arquivo, pronto: () => ate(() => saida.includes("pronto"), `${nome} pronto`, 40_000) };
}

test("núcleo encerrado à força deixa o servidor vivo, e a próxima abertura o encerra pela tabela", async () => {
  const n = outroNucleo("queda", "");
  await n.pronto();
  const pids = [await pidDe("queda-pai"), await pidDe("queda-neto")];
  n.nucleo.kill("SIGKILL");
  await n.saiu;
  assert.deepEqual(pids.map(vivo), [true, true], "o servidor sobrevive à queda (é o caso que este teste cobre)");
  const db = new DatabaseSync(n.arquivo);
  try {
    // sem a lista do sistema ninguém é tocado, e as linhas ficam para a próxima abertura
    assert.equal(await encerrarOrfaos(db, { ler: () => Promise.reject(new Error("bloqueado")) }), 0);
    assert.ok(db.prepare("SELECT 1 FROM conversa_processos").get());
    assert.ok((await encerrarOrfaos(db)) >= 2);
    assert.deepEqual(pids.map(vivo), [false, false]);
    assert.equal(db.prepare("SELECT 1 FROM conversa_processos").get(), undefined);
    assert.equal(await encerrarOrfaos(db), 0);
  } finally {
    db.close();
  }
});

test("núcleo que sai sem passar por close() encerra as árvores no process.on(exit)", async () => {
  const n = outroNucleo("saida", "process.exit(0);");
  await n.pronto();
  const pids = [await pidDe("saida-pai"), await pidDe("saida-neto")];
  assert.equal(await n.saiu, 0);
  await ate(() => !pids.some(vivo), "servidor e filho encerrados", 5_000);
});

test("mesmo pid com outra hora de início não é tocado", async () => {
  const outro = spawn(process.execPath, [join(base, "servidor.mjs"), "alheio"], { stdio: "ignore", windowsHide: true });
  try {
    const pid = await pidDe("alheio");
    const eu = (await lerSistema()).find((x) => x.pid === pid);
    assert.ok(eu);
    const db = new DatabaseSync(":memory:");
    assert.equal(await encerrarOrfaos(db), 0, "cria a tabela num banco novo");
    db.prepare("INSERT INTO conversa_processos VALUES (?,?,?,?)").run(pid, String(eu.inicio - 60_000_000), "proj", "npm run dev");
    db.prepare("INSERT INTO conversa_processos VALUES (?,?,?,?)").run(pid, "", "proj", "linha estragada");
    assert.equal(await encerrarOrfaos(db), 0);
    assert.equal(vivo(pid), true);
    assert.equal(db.prepare("SELECT 1 FROM conversa_processos").get(), undefined, "linha que não casa com ninguém sai");
  } finally {
    outro.kill("SIGKILL");
  }
});

test("árvore: grupo e pai valem; filho mais velho que o pai, pid reaproveitado e o próprio núcleo, não", () => {
  const s = 10_000_000;
  const nos = [
    { pid: 10, pai: 1, inicio: 5 * s },
    { pid: 11, pai: 10, inicio: 6 * s, grupo: 700 },
    // o do meio morreu: só o grupo liga este ao shell
    { pid: 12, pai: 999, inicio: 7 * s, grupo: 700 },
    { pid: 13, pai: 12, inicio: 8 * s },
    // o pid 10 já foi de outro programa, que tinha este filho
    { pid: 20, pai: 10, inicio: 2 * s },
    { pid: 30, pai: 1, inicio: 9 * s, grupo: 800 },
    { pid: process.pid, pai: 13, inicio: 9 * s, grupo: 700 },
    { pid: 40, pai: 41, inicio: 9 * s },
  ];
  const pids = (...a: Parameters<typeof arvore>) => arvore(...a).map((n) => n.pid);
  assert.deepEqual(pids(nos, [{ pid: 10, inicio: 5 * s }], []), [10, 11, 12, 13], "do mais velho ao mais novo");
  assert.deepEqual(pids(nos, [{ pid: 10, inicio: 4 * s }], []), [], "mesmo pid, outra hora");
  assert.deepEqual(pids(nos, [], [700]), [11, 12, 13]);
  assert.deepEqual(pids(nos, [{ pid: 41, inicio: s }], []), [], "raiz morta não puxa filho: o pid pode ter sido de outro");
  assert.deepEqual(pids(nos, [], [], [{ pid: 41, inicio: s }]), [40], "salvo se fomos nós que acabamos de encerrar");
});
