/**
 * Prova prática dos prompts: as ferramentas do app que o agente da sessão não tem, pelas funções de verdade.
 *
 *   node node_modules/tsx/dist/cli.mjs bench/prompts/ferramenta.ts <pasta do caso> <ferramenta> '<argumentos em JSON>'
 *
 * Ferramentas: usar_skill, analisar_imagem e capturar_tela, só as que o especialista do caso tem. Com `-` no lugar dos
 * argumentos, eles vêm da entrada padrão. Cada chamada fica em <pasta do caso>/chamadas.jsonl.
 *
 * A imagem que o app poria na conversa vira um caminho para abrir. O modelo que não vê imagem recebe só as medidas, como no app.
 */
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fauxToolCall } from "@earendil-works/pi-ai";
import { Ajustes } from "../../src/ajustes/index.js";
import type { Cartoes } from "../../src/conversa/cartoes.js";
import { CaixaDeFerramentas, workspace } from "../../src/conversa/ferramentas.js";
import { desktopDoAmbiente } from "../../src/conversa/ferramentas/desktop.js";
import { hostDoProjeto, type DepsConversa } from "../../src/conversa/projeto.js";
import { RegistroConversa } from "../../src/conversa/registro.js";
import { novoCtx, type CapacidadesDesktop } from "../../src/conversa/tipos.js";
import { loadConfig, ROOT } from "../../src/core/config.js";

const NOMES = ["usar_skill", "analisar_imagem", "capturar_tela"];
const uso = (motivo: string): never => {
  console.error(`erro: ${motivo}\nuso: ferramenta.ts <pasta do caso> <${NOMES.join(" | ")}> '<argumentos em JSON>'`);
  process.exit(2);
};

const [pastaArg, nome = "", bruto = "{}"] = process.argv.slice(2);
if (!pastaArg) uso("falta a pasta do caso");
const pasta = resolve(pastaArg);
const projeto = join(pasta, "projeto");
if (!existsSync(join(pasta, "caso.json")) || !existsSync(projeto)) uso(`${pasta} não é a pasta de um caso`);
if (!NOMES.includes(nome)) uso(`${nome || "(nenhuma)"} não é feita aqui`);
let args: Record<string, unknown> = {};
try {
  args = JSON.parse(bruto === "-" ? readFileSync(0, "utf8") : bruto) as Record<string, unknown>;
  if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("não é um objeto");
} catch (e) {
  uso(`argumentos: ${(e as Error).message}`);
}
const caso = JSON.parse(readFileSync(join(pasta, "caso.json"), "utf8")) as { agente: string; modelo: string };

const dados = mkdtempSync(join(tmpdir(), "armes-ferramenta-"));

/** A captura do app, num Electron que só vive durante esta chamada. */
async function abrirDesktop(): Promise<{ desktop: CapacidadesDesktop; fechar(): Promise<void> }> {
  const electron = createRequire(resolve(ROOT, "desktop/package.json"))("electron") as string;
  const p = spawn(electron, [resolve(ROOT, "bench/prompts/janela.cjs"), dados], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, PROVA_PAI: String(process.pid) } });
  const saiu = new Promise<void>((ok) => p.once("exit", () => ok()));
  let erros = "";
  p.stderr.on("data", (b: Buffer) => (erros += b));
  const { url, token } = await new Promise<{ url: string; token: string }>((ok, falha) => {
    let texto = "";
    const prazo = setTimeout(() => falha(new Error(`o Electron não abriu em 30 s. ${erros.slice(-300)}`)), 30_000);
    p.stdout.on("data", (b: Buffer) => {
      texto += b;
      const linha = /^\{.*\}$/m.exec(texto)?.[0];
      if (!linha) return;
      clearTimeout(prazo);
      ok(JSON.parse(linha) as { url: string; token: string });
    });
    p.once("error", falha);
    p.once("exit", () => falha(new Error(`o Electron fechou antes da hora. ${erros.slice(-300)}`)));
  });
  return {
    desktop: desktopDoAmbiente({ ARMES_CAPTURA_URL: url, ARMES_CAPTURA_TOKEN: token })!,
    fechar: async () => {
      p.kill();
      await Promise.race([saiu, new Promise((ok) => setTimeout(ok, 5000))]);
    },
  };
}

const inicio = Date.now();
let resposta = "";
const imagens: string[] = [];
let janela: Awaited<ReturnType<typeof abrirDesktop>> | undefined;
const cfg = loadConfig();
const ajustes = new Ajustes({ cfg, dataDir: dados, dbPath: ":memory:", repoTecnicasDir: resolve(ROOT, "tecnicas"), eccDir: resolve(ROOT, "bancadas/ecc") });
const registro = new RegistroConversa(":memory:");
try {
  if (nome !== "usar_skill") janela = await abrirDesktop();
  const deps: DepsConversa = {
    projeto: "prova",
    dir: () => projeto,
    tipo: () => "web",
    nomeChefe: () => "Chefe",
    modoPermissao: () => "acceptEdits",
    nivel: () => "medio",
    conselho: () => false,
    memoria: () => undefined,
    cfg: () => cfg,
    makeLlm: () => { throw new Error("a prova não chama modelo"); },
    agentesDirs: [{ dir: resolve(ROOT, "agentes"), origem: "armes" }],
    skillsDirs: [resolve(ROOT, "agentes/skills"), resolve(ROOT, "bancadas/ecc/skills")],
    mcp: () => [],
    snapshot: async () => undefined,
    diff: async () => undefined,
    comandosDeTeste: () => [],
    registro,
    mensagem: () => {},
    fecharCartao: () => {},
    evento: () => {},
    custo: () => {},
    veImagem: (id) => ajustes.veImagem(id),
    ...(janela ? { desktop: janela.desktop } : {}),
  };
  const h = hostDoProjeto(deps);
  const esp = caso.agente === "principal" ? undefined : h.especialistas().find((e) => e.id === caso.agente);
  if (!esp && caso.agente !== "principal") throw new Error(`não achei o especialista ${caso.agente}`);
  const caixa = new CaixaDeFerramentas(h);
  const signal = AbortSignal.timeout(120_000);
  // site de fora pediria a permissão da pessoa; na prova não há quem responda
  const cartoes = { pedirPermissao: async () => "deny" } as unknown as Cartoes;
  const conjunto = await caixa.montar({ quem: esp?.nome ?? "Chefe", ...(esp ? { esp } : {}), ctx: novoCtx("m", "raiz", ""), ws: workspace(h, cartoes, signal, { nome: esp?.nome ?? "Chefe" }), signal, modelo: caso.modelo, proprias: [] });
  const out = conjunto.tools.some((t) => t.name === nome) ? await conjunto.exec(fauxToolCall(nome, args), signal) : undefined;
  resposta = out === undefined ? `erro: ${nome} não está na lista de ferramentas de ${caso.agente}` : typeof out === "string" ? out : out.text;
  // a captura já está em .scratch/capturas/ e a imagem analisada já é do projeto; só a cópia reduzida precisa de um arquivo
  const guardadas = /^Guardada em (.+)$/m.exec(resposta)?.[1].split(", ");
  const vindas = typeof out === "object" && out ? (out.images ?? []) : [];
  if (guardadas && vindas.length) imagens.push(...guardadas.map((g) => join(projeto, g)));
  else for (const i of vindas) {
    const original = typeof args.path === "string" ? resolve(projeto, args.path) : "";
    if (original && existsSync(original) && readFileSync(original).toString("base64") === i.data) imagens.push(original);
    else {
      mkdirSync(join(projeto, ".scratch"), { recursive: true });
      const copia = join(projeto, ".scratch", `reduzida-${Date.now()}.png`);
      writeFileSync(copia, Buffer.from(i.data, "base64"));
      imagens.push(copia);
    }
  }
} catch (e) {
  resposta = `erro: ${(e as Error).message}`;
} finally {
  await janela?.fechar();
  registro.close();
  ajustes.close();
  try {
    rmSync(dados, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    // o Electron pode demorar a soltar a pasta; ela é temporária
  }
}
appendFileSync(join(pasta, "chamadas.jsonl"), `${JSON.stringify({ quando: new Date(inicio).toISOString(), ferramenta: nome, args, ok: !/^erro/.test(resposta), ms: Date.now() - inicio, resposta: resposta.slice(0, 1500), caracteres: resposta.length, ...(imagens.length ? { imagens } : {}) })}\n`);
console.log(resposta);
if (imagens.length) console.log(`\nA imagem veio junto. Abra com Read para ver: ${imagens.map((i) => i.replace(/\\/g, "/")).join(" , ")}`);
process.exit(0);
