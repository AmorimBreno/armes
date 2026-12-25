import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import { ErroFaltaNode, MAX_MENSAGEM_MCP, resolverPrograma, StdioMcpRunner, type McpConfig } from "../src/tecnicas/mcp.js";

/** Cliente MCP (src/tecnicas/mcp.ts) contra um servidor de mentira que faz o que servidor de verdade faz de ruim. */

const FALSO = resolve(import.meta.dirname, "fixtures/mcp-falso.mjs");
const pastas: string[] = [];
const abertos: StdioMcpRunner[] = [];
after(async () => {
  await Promise.all(abertos.map((r) => r.fecharEEsperar()));
  for (const p of pastas) rmSync(p, { recursive: true, force: true, maxRetries: 5 });
});

function falso(cfg: Record<string, unknown> = {}, o: Partial<McpConfig> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "armes-mcp-"));
  pastas.push(dir);
  const arq = join(dir, "falso.json");
  writeFileSync(arq, JSON.stringify(cfg));
  const r = new StdioMcpRunner(
    { comando: ["node", FALSO, arq], ferramentas: ["eco", "falha", "acento", "imagem", "gigante", "morre", "responde_e_sai", "cala", "neto", "ambiente", "pergunta", "cancelados"], timeoutMs: 15_000, ...o },
    dir,
  );
  abertos.push(r);
  return { r, dir };
}

const existe = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test("texto: acento partido entre dois blocos chega inteiro, e lixo no stdout não atrapalha", async () => {
  const { r } = falso({ lixo: true });
  assert.equal(await r.chamar("acento", {}), "são João");
  assert.equal((await r.chamarRico("eco", { texto: "olá" })).text, "eco: olá");
  assert.equal(await r.chamar("falha", {}), "erro: não deu");
  assert.equal((await r.chamarRico("falha", {})).text, "erro: não deu");
});

test("imagem de 3 MB chega ao modelo; `chamar` continua devolvendo só a marca", async () => {
  const { r } = falso();
  const bytes = 3 * 1024 * 1024;
  const o = await r.chamarRico("imagem", { bytes });
  assert.equal(o.text, "a tela\n[imagem 1]");
  assert.equal(o.images?.length, 1);
  assert.equal(o.images[0].mimeType, "image/png");
  assert.deepEqual(Buffer.from(o.images[0].data, "base64"), Buffer.alloc(bytes, 7));
  assert.equal(await r.chamar("imagem", { bytes: 10 }), "a tela\n[image]");
});

test("imagem que o modelo não aceita (tipo ou tamanho) vira texto que explica, em vez de derrubar o pedido", async () => {
  const { r } = falso();
  const svg = await r.chamarRico("imagem", { bytes: 10, tipo: "image/svg+xml" });
  assert.equal(svg.images, undefined);
  assert.match(svg.text, /image\/svg\+xml: formato que o modelo não lê/);
  const grande = await r.chamarRico("imagem", { bytes: 6 * 1024 * 1024 });
  assert.equal(grande.images, undefined);
  assert.match(grande.text, /6\.0 MB: acima do limite de 5 MB/);
});

test("mensagem acima do limite: erro claro, e a chamada seguinte funciona", async () => {
  const { r } = falso();
  await assert.rejects(r.chamarRico("gigante", { bytes: MAX_MENSAGEM_MCP + 1000 }), /passou de 20 MB/);
  assert.equal((await r.chamarRico("eco", { texto: "vivo" })).text, "eco: vivo");
});

test("listarTodas: junta as páginas, mostra as não liberadas e o que o servidor diz de só leitura", async () => {
  const ferramentas = [
    { name: "eco", description: "devolve", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } },
    { name: "apaga", description: "apaga tudo", annotations: { readOnlyHint: false, destructiveHint: true } },
    { name: "cala" },
  ];
  const { r } = falso({ ferramentas, porPagina: 2 }, { ferramentas: ["cala"] });
  assert.deepEqual(await r.listarTodas(), [
    { name: "eco", description: "devolve", inputSchema: { type: "object" }, soLeitura: true },
    { name: "apaga", description: "apaga tudo", soLeitura: false },
    { name: "cala" },
  ]);
  assert.deepEqual((await r.listarFerramentas()).map((t) => t.name), ["cala"], "a liberada está na segunda página");
  await assert.rejects(r.chamarRico("eco", {}), /não foi liberada/);
});

test("lista de ferramentas que nunca termina vira erro", async () => {
  const { r } = falso({ semFim: true });
  await assert.rejects(r.listarTodas(), /não termina/);
});

test("servidor que morre no meio: a chamada recebe o motivo, e a próxima falha na hora", async () => {
  const { r } = falso();
  await assert.rejects(r.chamarRico("morre", {}), /saiu \(código 3\): acabou a memória/);
  assert.equal(r.vivo, false);
  const t0 = Date.now();
  await assert.rejects(r.chamarRico("eco", {}), /saiu \(código 3\)/);
  assert.ok(Date.now() - t0 < 1000, "não espera o prazo da chamada");
});

test("servidor que responde e sai em seguida: a resposta não se perde", async () => {
  const { r } = falso();
  assert.equal((await r.chamarRico("responde_e_sai", {})).text, "última palavra");
});

test("servidor que cai ao abrir ou não se apresenta: erro com o motivo", async () => {
  await assert.rejects(falso({ sair: true }).r.listarTodas(), /saiu \(código 4\): faltou um arquivo/);
  await assert.rejects(falso({ mudo: true }, { timeoutAbrirMs: 400 }).r.listarTodas(), /sem resposta em 0 s \(initialize\)/);
});

test("ferramenta que não responde: o prazo e o Parar soltam a chamada e avisam o servidor", async () => {
  const { r } = falso({}, { timeoutMs: 700, timeoutAbrirMs: 15_000 });
  assert.equal((await r.chamarRico("eco", {})).text, "eco: ");
  await assert.rejects(r.chamarRico("cala", {}), /sem resposta em 1 s \(tools\/call\)/);
  const ac = new AbortController();
  const p = r.chamarRico("cala", {}, ac.signal);
  setImmediate(() => ac.abort());
  await assert.rejects(p, /interrompido/);
  await assert.rejects(r.chamarRico("eco", {}, ac.signal), /interrompido/, "já parado: nem chega ao servidor");
  const avisos = JSON.parse((await r.chamarRico("cancelados", {})).text) as { reason: string }[];
  assert.deepEqual(avisos.map((a) => a.reason), ["tempo esgotado", "parado pelo usuário"]);
});

test("pedido do servidor com o mesmo número da chamada não é confundido com a resposta", async () => {
  const { r } = falso();
  assert.equal((await r.chamarRico("pergunta", {})).text, '["ok",-32601]');
});

test("ambiente: o servidor não recebe segredo do Armes, e recebe o aprovado e as pastas de programas", async () => {
  process.env.ARMES_TESTE_TOKEN = "segredo";
  try {
    const { r, dir } = falso({}, { env: { MODO: "teste" } });
    // o texto passa de 16 mil caracteres só se o ambiente inteiro vazar
    const { cwd, env } = JSON.parse((await r.chamarRico("ambiente", {})).text) as { cwd: string; env: Record<string, string> };
    assert.equal(realpathSync(cwd), realpathSync(dir));
    assert.equal(env.ARMES_TESTE_TOKEN, undefined);
    assert.equal(env.MODO, "teste");
    if (process.platform === "win32") assert.equal(env.APPDATA, process.env.APPDATA);
    assert.deepEqual(readdirSync(dir).sort(), ["falso.json", "falso.json.aberturas"], "nada de lixo na pasta do projeto");
  } finally {
    delete process.env.ARMES_TESTE_TOKEN;
  }
});

test("fecharEEsperar: só volta quando o servidor e o neto dele saíram; quem esperava recebe o motivo", async () => {
  const { r, dir } = falso();
  const neto = Number((await r.chamarRico("neto", {})).text);
  const servidor = Number(readFileSync(join(dir, "falso.json.aberturas"), "utf8"));
  assert.ok(existe(neto) && existe(servidor));
  const pendente = assert.rejects(r.chamarRico("cala", {}), /foi fechado/);
  const t0 = Date.now();
  await r.fecharEEsperar();
  assert.equal(existe(servidor), false);
  assert.equal(existe(neto), false);
  assert.ok(Date.now() - t0 < 8000, "não ficou esperando até o prazo");
  await pendente;
  assert.equal(r.vivo, false);
  await r.fecharEEsperar(); // de novo não faz nada
});

test("fechar e chamar em seguida: o processo antigo, ao sair, não derruba o novo", async () => {
  const { r, dir } = falso();
  await r.chamar("eco", {});
  r.fechar();
  assert.equal(await r.chamar("eco", { texto: "de novo" }), "eco: de novo");
  assert.equal(readFileSync(join(dir, "falso.json.aberturas"), "utf8").trim().split("\n").length, 2);
});

test("programa que não existe: erro claro, sem processo", async () => {
  const { r } = falso({}, { comando: ["armes-programa-que-nao-existe"] });
  await assert.rejects(r.listarTodas(), process.platform === "win32" ? /não foi encontrado neste computador/ : /não abriu/);
});

// ---------------------------------------------------------------- resolverPrograma

const win = (arquivos: string[], path: string, nodeDoArmes: string | null = null) => ({ windows: true, path, nodeDoArmes, existe: (a: string) => arquivos.includes(a) });
const NODE = "C:\\Program Files\\nodejs";
const NPM = `${NODE}\\node_modules\\npm\\bin\\npx-cli.js`;

test("npx no Windows vira node com o npx-cli.js, isolado da pasta do projeto", () => {
  const o = win([`${NODE}\\npx.cmd`, `${NODE}\\node.exe`, NPM], `C:\\Windows;${NODE}`);
  const esperado = [`${NODE}\\node.exe`, NPM, "--prefix", NODE, "-y", "pacote@1.2.3"];
  assert.deepEqual(resolverPrograma(["npx", "-y", "pacote@1.2.3"], o), esperado);
  assert.deepEqual(resolverPrograma(["npx.cmd", "-y", "pacote@1.2.3"], o), esperado);
});

test("npx: pula atalho de gerenciador de versões e acha o node em outra pasta", () => {
  const npm = "C:\\Users\\b\\AppData\\Roaming\\npm";
  const cli = `${npm}\\node_modules\\npm\\bin\\npx-cli.js`;
  const o = win(["C:\\volta\\npx.cmd", `${npm}\\npx.cmd`, cli, `${NODE}\\node.exe`], `C:\\volta;${npm};${NODE}`);
  assert.deepEqual(resolverPrograma(["npx", "x"], o), [`${NODE}\\node.exe`, cli, "--prefix", npm, "x"]);
});

test("sem Node instalado: falta-node, inclusive com o npx.cmd e sem o node", () => {
  for (const [comando, o] of [
    [["npx", "x"], win([], "C:\\Windows")],
    [["npx", "x"], win([`${NODE}\\npx.cmd`, NPM], NODE)],
    [["node", "x.js"], win([], "C:\\Windows")],
    [["npx", "x"], { windows: false, path: "/usr/bin", nodeDoArmes: null, existe: () => false }],
  ] as const) {
    assert.throws(() => resolverPrograma([...comando], o), (e: unknown) => e instanceof ErroFaltaNode && e.codigo === "falta-node");
  }
});

test("node: o do Armes quando serve; dentro do Electron, o do PATH", () => {
  assert.deepEqual(resolverPrograma(["node", "x.js"], win([], "", "C:\\armes\\node.exe")), ["C:\\armes\\node.exe", "x.js"]);
  assert.deepEqual(resolverPrograma(["node", "x.js"], win([`${NODE}\\node.exe`], NODE)), [`${NODE}\\node.exe`, "x.js"]);
});

test("outros programas: caminho completo, nunca o da pasta do projeto, e atalho .cmd é recusado com explicação", () => {
  assert.deepEqual(resolverPrograma(["uvx", "x"], win(["C:\\uv\\uvx.exe"], ".;C:\\uv")), ["C:\\uv\\uvx.exe", "x"]);
  assert.throws(() => resolverPrograma(["uvx", "x"], win(["uvx.exe", ".\\uvx.exe"], ".;;sub")), /não foi encontrado/, "PATH relativo não vale");
  assert.throws(() => resolverPrograma(["maestro", "mcp"], win(["C:\\m\\maestro.bat"], "C:\\m")), /atalho \.cmd ou \.bat/);
  assert.throws(() => resolverPrograma(["C:\\m\\maestro.bat"], win([], "")), /atalho \.cmd ou \.bat/);
  assert.deepEqual(resolverPrograma(["C:\\m\\m.exe", "a"], win([], "")), ["C:\\m\\m.exe", "a"]);
  assert.throws(() => resolverPrograma([], win([], "")), /vazio/);
});

test("nesta máquina, o npx resolvido existe", { skip: process.platform !== "win32" }, () => {
  const [node, cli] = resolverPrograma(["npx", "x"]);
  assert.ok(existsSync(node) && existsSync(cli));
});
