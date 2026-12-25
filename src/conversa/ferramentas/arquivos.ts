import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { open, readdir, readFile, stat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { Worker } from "node:worker_threads";
import type { ToolOutput } from "../../agent/loop.js";
import { arquivoDeSegredo, isInside, protectedPath, resolveInside } from "../../agent/permissions.js";
import { tipoDaImagem, VER_IMAGEM_MAX_BYTES } from "../../projects/imagens.js";
import type { CtxFerramenta, FerramentaDaConversa } from "../tipos.js";
import { TOOL_GLOB, TOOL_GREP, TOOL_READ_FILE } from "./descricoes.js";

/**
 * Ler e procurar na pasta do projeto, sem terminal (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T1.3). Os três recusam o que sai da
 * pasta, a pasta interna do Armes e arquivo de segredo; `grep` e `glob` não seguem links.
 */

const MAX_LINHAS = 2_000;
const MAX_CARACTERES = 50_000;
/** acima disto, abrir o arquivo inteiro na memória para mostrar um pedaço não compensa */
const MAX_LEITURA = 20 * 1024 * 1024;
const MAX_BUSCA = 2 * 1024 * 1024;
const MAX_RESULTADOS = 200;
const MAX_CONTEXTO = 10;
const PRAZO_MS = 10_000;
/** nunca valem uma busca */
const INTERNAS = ["node_modules", ".git", ".armes"];
const FORA_DA_BUSCA = "node_modules, .git, .armes, dist e o que o .gitignore lista";

const txt = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const nf = (n: number) => n.toLocaleString("pt-BR");
const tamanho = (b: number) => (b < 1024 ? `${b} bytes` : b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`);
const barras = (p: string) => p.replace(/\\/g, "/");
/** ausente → undefined; o que não é número → NaN */
const inteiroDe = (v: unknown) => (v === undefined || v === null || v === "" ? undefined : Math.trunc(Number(v)));

// ---------------------------------------------------------------- caminho

/** `abs` é o caminho real; `rel`, o pedido, a partir da raiz ("" = a própria raiz) */
export interface CaminhoLiberado { abs: string; rel: string }

/** O caminho pode ser lido? Confere o pedido e o que ele é de verdade: um link ou o nome curto do Windows (`ENV~1`) também levam ao `.env`. */
export function resolverLeitura(dir: string, pedido: string): CaminhoLiberado | { motivo: string } {
  try {
    const raiz = realpathSync.native(dir);
    // nome acentuado vindo de um Mac fica gravado decomposto, e o modelo escreve composto
    const p = [pedido, pedido.normalize("NFC"), pedido.normalize("NFD")].find((x) => !x.includes("\0") && existsSync(resolve(dir, x))) ?? pedido;
    const seguro = resolveInside(dir, p);
    const abs = existsSync(seguro) ? realpathSync.native(seguro) : seguro;
    const real = barras(relative(raiz, abs));
    const pedida = barras(relative(resolve(dir), resolve(dir, p)));
    const rel = pedida.startsWith("..") ? real : pedida;
    for (const r of [rel, real]) {
      if (arquivoDeSegredo(r)) return { motivo: `${rel} é arquivo de segredo e não abre aqui; para saber que variáveis existem, veja o .env.example ou pergunte ao usuário` };
      const interno = protectedPath(r, false);
      if (interno) return { motivo: interno };
    }
    return existsSync(seguro) && !isInside(raiz, abs) ? { motivo: "caminho fora do espaço de trabalho" } : { abs, rel };
  } catch (e) {
    return { motivo: (e as Error).message };
  }
}

/** Confere o caminho e deixa a chamada na auditoria, liberada ou não. Devolve o texto do erro quando não pode. */
async function liberar(nome: string, args: Record<string, unknown>, pedido: string, ctx: CtxFerramenta): Promise<CaminhoLiberado | string> {
  const c = resolverLeitura(ctx.dir, pedido);
  const r = await ctx.ws.autorizar(nome, args, "motivo" in c ? { action: "deny", reason: c.motivo } : { action: "allow", reason: "ok" }, ctx.signal);
  return "motivo" in c || !r.ok ? (r.erro ?? "erro: leitura recusada") : c;
}

// ---------------------------------------------------------------- read_file

async function comecoDo(abs: string): Promise<Buffer> {
  const f = await open(abs, "r");
  try {
    const { buffer, bytesRead } = await f.read(Buffer.alloc(8192), 0, 8192, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await f.close();
  }
}

async function ler(c: CaminhoLiberado, args: Record<string, unknown>, ctx: CtxFerramenta, aoLer?: AoLer): Promise<string | ToolOutput> {
  const offset = inteiroDe(args.offset), limit = inteiroDe(args.limit);
  if (Number.isNaN(offset) || Number.isNaN(limit)) return "erro: offset e limit são números inteiros a partir de 1";
  if (!existsSync(c.abs)) return `erro: não existe: ${c.rel}. Para achar pelo nome, use glob.`;
  const st = await stat(c.abs);
  if (st.isDirectory()) return `erro: ${c.rel || "."} é uma pasta; use list_dir ou glob`;
  if (!st.isFile()) return `erro: ${c.rel} não é um arquivo comum`;
  const comeco = await comecoDo(c.abs);
  const mime = tipoDaImagem(comeco);
  if (mime) {
    if (st.size > VER_IMAGEM_MAX_BYTES) return `erro: ${c.rel} tem ${tamanho(st.size)}; imagem para o modelo vai até 5 MB`;
    const text = `imagem ${c.rel} (${mime}, ${tamanho(st.size)})`;
    if (!ctx.veImagem) return `${text}. O modelo deste agente não vê imagens.`;
    return { text, images: [{ type: "image", data: (await readFile(c.abs)).toString("base64"), mimeType: mime }] };
  }
  if (/\.(png|jpe?g|gif|webp)$/i.test(c.rel)) return `erro: ${c.rel} não é uma imagem válida (${tamanho(st.size)})`;
  // UTF-16 é o que o `>` do PowerShell antigo grava: tem bytes nulos e é texto
  const utf16 = comeco[0] === 0xff && comeco[1] === 0xfe;
  if (!utf16 && comeco.includes(0)) return `erro: ${c.rel} é um arquivo binário (${tamanho(st.size)})`;
  if (st.size > MAX_LEITURA) return `erro: ${c.rel} tem ${tamanho(st.size)}, demais para abrir aqui; pegue um pedaço com bash (head, tail ou sed -n)`;

  const inteiro = new TextDecoder(utf16 ? "utf-16le" : "utf-8").decode(await readFile(c.abs, ctx.signal ? { signal: ctx.signal } : {}));
  const linhas = inteiro.split(/\r?\n/);
  if (linhas.at(-1) === "") linhas.pop();
  const total = linhas.length;
  if (!total) return `${c.rel}: arquivo vazio`;
  const de = Math.max(1, offset ?? 1);
  if (de > total) return `erro: ${c.rel} tem ${nf(total)} linha(s); offset ${nf(de)} passa do fim`;
  const quantas = Math.min(Math.max(1, limit || MAX_LINHAS), MAX_LINHAS);

  const saida: string[] = [];
  const avisos: string[] = [];
  let usados = 0;
  for (let i = de - 1; i < total && saida.length < quantas; i++) {
    const l = `${i + 1}\t${linhas[i]}`;
    if (usados + l.length > MAX_CARACTERES) {
      if (saida.length) break;
      // uma linha só já estoura (arquivo minificado): mostra o começo dela, senão ela nunca seria lida
      saida.push(l.slice(0, MAX_CARACTERES));
      avisos.push(`a linha ${nf(i + 1)} tem ${nf(linhas[i].length)} caracteres e foi cortada; para achar algo nela, use grep no modo linhas`);
      break;
    }
    saida.push(l);
    usados += l.length + 1;
  }
  const ate = de + saida.length - 1;
  if (ate < total) avisos.push(`linhas ${nf(de)} a ${nf(ate)} de ${nf(total)}; para continuar, offset: ${ate + 1}`);
  else if (de > 1) avisos.push(`fim do arquivo, ${nf(total)} linhas`);
  // a numeração esconde o \r; em edit_file quem acerta é o app (`comQuebraDoArquivo`), mas um script pelo bash precisa saber
  if (/\r\n/.test(inteiro)) avisos.push("o arquivo usa CRLF, e edit_file já acerta a quebra de linha");
  aoLer?.({ path: c.rel, de, ate });
  return saida.join("\n") + avisos.map((a) => `\n[${a}]`).join("");
}

/**
 * `edit_file` compara o texto exato, e o modelo escreve `\n` porque não vê o `\r`. Num arquivo CRLF, o trecho e o que entra no lugar
 * passam a ter a quebra dele. Arquivo que mistura as duas só muda se o trecho, como veio, não existe.
 */
export function comQuebraDoArquivo(dir: string, args: Record<string, unknown>): Record<string, unknown> {
  const { path, old, new: novo } = args;
  if (typeof path !== "string" || typeof old !== "string" || typeof novo !== "string" || !/(?<!\r)\n/.test(old + novo)) return args;
  const c = resolverLeitura(dir, path);
  let texto: string;
  try {
    // o que não abre aqui quem recusa, com o motivo, é edit_file
    if ("motivo" in c || statSync(c.abs).size > MAX_LEITURA) return args;
    texto = readFileSync(c.abs, "utf8");
  } catch {
    return args;
  }
  const misturado = /(?<!\r)\n/.test(texto);
  if (!texto.includes("\r\n") || (misturado && texto.includes(old))) return args;
  const crlf = (s: string) => s.replace(/\r?\n/g, "\r\n");
  return misturado && !texto.includes(crlf(old)) ? args : { ...args, old: crlf(old), new: crlf(novo) };
}

// ---------------------------------------------------------------- padrões de nome

/**
 * Casa uma sequência com um padrão em que certos elementos valem "qualquer coisa". Sem regex de propósito: o padrão também
 * vem do .gitignore do repositório, e `*a*a*a*a*b` numa regex travaria o app.
 */
function casaCom<P, T>(padrao: readonly P[], itens: readonly T[], estrela: (p: P) => boolean, igual: (p: P, t: T) => boolean): boolean {
  let p = 0, i = 0, voltaP = -1, voltaI = 0;
  while (i < itens.length) {
    if (p < padrao.length && estrela(padrao[p])) { voltaP = p++; voltaI = i; }
    else if (p < padrao.length && igual(padrao[p], itens[i])) { p++; i++; }
    else if (voltaP >= 0) { p = voltaP + 1; i = ++voltaI; }
    else return false;
  }
  while (p < padrao.length && estrela(padrao[p])) p++;
  return p === padrao.length;
}

/** o Windows e o Mac não distinguem maiúsculas no nome; o acento pode vir composto ou decomposto */
const nomeIgual = (s: string) => (process.platform === "linux" ? s.normalize("NFC") : s.normalize("NFC").toLowerCase());

/** um caractere do nome: `*`, ou o teste do caractere (`?`, `[a-z]`, `[!a]`, ele mesmo) */
type Peca = "*" | ((c: string) => boolean);
function pecas(segmento: string): Peca[] {
  const out: Peca[] = [];
  for (let i = 0; i < segmento.length; i++) {
    const c = segmento[i];
    const fecha = c === "[" ? segmento.indexOf("]", i + 2) : -1;
    if (c === "*") { if (out.at(-1) !== "*") out.push("*"); }
    else if (c === "?") out.push(() => true);
    else if (fecha > 0) {
      const nega = segmento[i + 1] === "!" || segmento[i + 1] === "^";
      const dentro = segmento.slice(i + (nega ? 2 : 1), fecha);
      const faixas: [string, string][] = [];
      for (let j = 0; j < dentro.length; j++) {
        if (dentro[j + 1] === "-" && j + 2 < dentro.length) { faixas.push([dentro[j], dentro[j + 2]]); j += 2; }
        else faixas.push([dentro[j], dentro[j]]);
      }
      out.push((x) => faixas.some(([a, b]) => x >= a && x <= b) !== nega);
      i = fecha;
    } else {
      const literal = c === "\\" && i + 1 < segmento.length ? segmento[++i] : c;
      out.push((x) => x === literal);
    }
  }
  return out;
}

/** `{ts,tsx}` vira um padrão para cada; além de 64, fica como está */
function semChaves(padrao: string): string[] {
  let prontos = [padrao];
  for (let volta = 0; volta < 6; volta++) {
    const novos = prontos.flatMap((p) => {
      const m = /\{([^{}]*,[^{}]*)\}/.exec(p);
      return m ? m[1].split(",").map((x) => p.slice(0, m.index) + x + p.slice(m.index + m[0].length)) : [p];
    });
    if (novos.length === prontos.length || novos.length > 64) break;
    prontos = novos;
  }
  return prontos;
}

function compilarNome(padrao: string): (rel: string) => boolean {
  const segmentos = nomeIgual(padrao).split("/").map((s) => (s === "**" ? ("**" as const) : pecas(s)));
  const casaSegmento = (p: Peca[], s: string) => casaCom(p, [...s], (x) => x === "*", (x, c) => x !== "*" && x(c));
  return (rel) => casaCom(segmentos, nomeIgual(rel).split("/"), (p) => p === "**", (p, s) => p !== "**" && casaSegmento(p, s));
}

/** Padrão de `glob`. Sem barra vale em qualquer pasta, como nas ferramentas de busca de linha de comando. */
function compilarGlob(padrao: string): (rel: string) => boolean {
  const p = barras(padrao).replace(/^(\.?\/)+/, "");
  const testes = semChaves(p.includes("/") ? p : `**/${p}`).map(compilarNome);
  return (rel) => testes.some((t) => t(rel));
}

/** O .gitignore da raiz: vale a última linha que casa, e `!` desfaz. Os das subpastas não são lidos. */
function lerGitignore(raiz: string): (rel: string, pasta: boolean) => boolean {
  const regras: { casa: (rel: string) => boolean; soPasta: boolean; volta: boolean }[] = [];
  try {
    const arq = join(raiz, ".gitignore");
    if (statSync(arq).size > 256 * 1024) return () => false;
    for (const bruta of readFileSync(arq, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
      let l = bruta.trimEnd();
      if (!l || l.startsWith("#")) continue;
      const volta = l.startsWith("!");
      if (volta) l = l.slice(1);
      const soPasta = l.endsWith("/");
      if (soPasta) l = l.replace(/\/+$/, "");
      if (!l) continue;
      l = l.includes("/") ? l.replace(/^\/+/, "") : `**/${l}`;
      // `pasta/**` é o que está dentro dela, não ela: senão um `!pasta/fica` depois não valeria
      regras.push({ casa: compilarNome(l.endsWith("/**") ? `${l}/*` : l), soPasta, volta });
    }
  } catch { /* sem .gitignore */ }
  return (rel, pasta) => {
    for (let i = regras.length - 1; i >= 0; i--) if ((pasta || !regras[i].soPasta) && regras[i].casa(rel)) return !regras[i].volta;
    return false;
  };
}

// ---------------------------------------------------------------- andar pela pasta

interface Busca { ate: number; estourou: boolean; olhados: number; segredos: number; signal?: AbortSignal }

/** Arquivos sob `base`, em ordem de nome. Quem pede uma pasta ignorada pelo nome (`node_modules/x`, `.scratch`) quer olhar dentro dela. */
async function* andar(raiz: string, base: CaminhoLiberado, b: Busca): AsyncGenerator<string> {
  const ignorado = lerGitignore(raiz);
  const partes = base.rel.split("/").filter(Boolean);
  const pedidaPeloNome = partes.some((p, i) => p === "dist" || INTERNAS.includes(p) || ignorado(partes.slice(0, i + 1).join("/"), true));
  const fora = (nome: string, rel: string, pasta: boolean) => (pasta && INTERNAS.includes(nome.toLowerCase())) || (!pedidaPeloNome && ((pasta && nome === "dist") || ignorado(rel, pasta)));
  const pilha = [{ abs: base.abs, rel: base.rel }];
  while (pilha.length) {
    const atual = pilha.pop()!;
    const itens = await readdir(atual.abs, { withFileTypes: true }).catch(() => []);
    itens.sort((x, y) => (x.name < y.name ? -1 : 1));
    const pastas: typeof pilha = [];
    for (const d of itens) {
      if (b.signal?.aborted) return;
      if (Date.now() > b.ate) { b.estourou = true; return; }
      const rel = atual.rel ? `${atual.rel}/${d.name}` : d.name;
      if (d.isDirectory()) { if (!fora(d.name, rel, true)) pastas.push({ abs: join(atual.abs, d.name), rel }); }
      else if (d.isFile() && !fora(d.name, rel, false)) {
        if (arquivoDeSegredo(rel) || protectedPath(rel, false)) { b.segredos++; continue; }
        b.olhados++;
        yield rel;
      }
    }
    pilha.push(...pastas.reverse());
  }
}

const novaBusca = (prazoMs: number, signal?: AbortSignal): Busca => ({ ate: Date.now() + prazoMs, estourou: false, olhados: 0, segredos: 0, ...(signal ? { signal } : {}) });
const onde = (rel: string) => (rel ? `${rel}/` : "todo o projeto");
const demorou = (prazoMs: number) => `tempo esgotado (${nf(prazoMs / 1000)} s): a lista está incompleta; restrinja com path`;

// ---------------------------------------------------------------- glob

async function acharPorNome(base: CaminhoLiberado, pattern: string, raiz: string, prazoMs: number, signal?: AbortSignal): Promise<string> {
  if (barras(pattern).split("/").includes("..")) return "erro: o padrão não pode ter `..`; comece de outra pasta com path";
  const casa = compilarGlob(pattern);
  const b = novaBusca(prazoMs, signal);
  const achados: { rel: string; quando: number }[] = [];
  for await (const rel of andar(raiz, base, b)) if (casa(base.rel ? rel.slice(base.rel.length + 1) : rel)) achados.push({ rel, quando: 0 });
  if (signal?.aborted) return "erro: interrompido";
  await Promise.all(achados.map(async (a) => { a.quando = (await stat(join(raiz, a.rel)).catch(() => undefined))?.mtimeMs ?? 0; }));
  achados.sort((x, y) => y.quando - x.quando || (x.rel < y.rel ? -1 : 1));
  const notas: string[] = [];
  if (achados.length > MAX_RESULTADOS) notas.push(`mostrando ${MAX_RESULTADOS} de ${nf(achados.length)}; restrinja o padrão`);
  if (b.segredos) notas.push(`${nf(b.segredos)} arquivo(s) de segredo, como .env, ficam fora desta lista`);
  if (b.estourou) notas.push(demorou(prazoMs));
  const corpo = achados.length
    ? achados.slice(0, MAX_RESULTADOS).map((a) => a.rel).join("\n")
    : `nenhum arquivo casa com \`${pattern}\` em ${onde(base.rel)}: ${nf(b.olhados)} olhado(s), sem contar ${FORA_DA_BUSCA}.`;
  return corpo + notas.map((n) => `\n[${n}]`).join("");
}

// ---------------------------------------------------------------- grep

/**
 * A expressão roda numa thread à parte porque uma regex com retrocesso catastrófico não pode ser interrompida: só encerrando
 * a thread. É texto, e não um arquivo, para funcionar igual em `src` (tsx), em `dist` e no app empacotado.
 */
const TRABALHADOR = String.raw`
const { parentPort, workerData: w } = require("node:worker_threads");
const { readFileSync, statSync } = require("node:fs");
const re = new RegExp(w.fonte, w.marcas);
const LARGURA = 300;
const corta = (l, em) => {
  if (l.length <= LARGURA) return l;
  const de = Math.max(0, em - 80);
  return (de ? "…" : "") + l.slice(de, de + LARGURA) + (de + LARGURA < l.length ? "…" : "");
};
let mostradas = 0, grandes = 0;
for (let i = 0; i < w.arquivos.length; i++) {
  Atomics.store(w.atual, 0, i);
  let buf;
  try {
    if (statSync(w.arquivos[i]).size > w.maximo) { grandes++; continue; }
    buf = readFileSync(w.arquivos[i]);
  } catch { continue; }
  if (!buf.length || buf.includes(0)) continue;
  const linhas = buf.toString("utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
  if (linhas[linhas.length - 1] === "") linhas.pop();
  const achadas = new Map();
  let n = 0;
  for (let j = 0; j < linhas.length; j++) {
    const m = re.exec(linhas[j]);
    if (!m) continue;
    n++;
    if (w.modo === "arquivos") break;
    if (w.modo === "linhas" && mostradas < w.limite) { mostradas++; achadas.set(j, m.index); }
  }
  if (!n) continue;
  const trecho = [];
  let ultima = -1;
  for (const j of achadas.keys()) {
    const ate = Math.min(linhas.length - 1, j + w.contexto);
    let k = Math.max(ultima + 1, j - w.contexto);
    if (w.contexto && ultima >= 0 && k > ultima + 1) trecho.push("--");
    for (; k <= ate; k++) trecho.push((k + 1) + (achadas.has(k) ? ":" : "-") + corta(linhas[k], achadas.get(k) || 0));
    ultima = Math.max(ultima, ate);
  }
  parentPort.postMessage({ i, n, trecho });
}
parentPort.postMessage({ fim: true, grandes });
`;

interface Achado { rel: string; n: number; trecho: string[] }
interface PedidoGrep { fonte: string; marcas: string; modo: string; contexto: number }

function procurar(raiz: string, arquivos: string[], p: PedidoGrep, b: Busca): Promise<{ achados: Achado[]; grandes: number; parouEm?: string; erro?: string }> {
  return new Promise((ok) => {
    const atual = new Int32Array(new SharedArrayBuffer(4));
    const achados: Achado[] = [];
    // sem as variáveis nem as opções de partida do app: a thread não precisa delas
    const w = new Worker(TRABALHADOR, { eval: true, env: {}, execArgv: [], workerData: { ...p, arquivos: arquivos.map((a) => join(raiz, a)), limite: MAX_RESULTADOS, maximo: MAX_BUSCA, atual } });
    const acabar = (r: { grandes?: number; parouEm?: string; erro?: string }) => {
      clearTimeout(prazo);
      b.signal?.removeEventListener("abort", parar);
      void w.terminate();
      ok({ achados, grandes: 0, ...r });
    };
    const parar = () => acabar({ erro: "interrompido" });
    const prazo = setTimeout(() => acabar({ parouEm: arquivos[Atomics.load(atual, 0)] }), Math.max(1, b.ate - Date.now()));
    b.signal?.addEventListener("abort", parar, { once: true });
    w.on("message", (m: { i: number; n: number; trecho: string[]; fim?: boolean; grandes?: number }) => (m.fim ? acabar({ grandes: m.grandes ?? 0 }) : achados.push({ rel: arquivos[m.i], n: m.n, trecho: m.trecho })));
    w.on("error", (e: Error) => acabar({ erro: `a busca falhou: ${e.message}` }));
  });
}

async function acharNoConteudo(base: CaminhoLiberado, args: Record<string, unknown>, raiz: string, prazoMs: number, signal?: AbortSignal): Promise<string> {
  const pattern = typeof args.pattern === "string" ? args.pattern : "";
  if (!pattern) return "erro: grep precisa de pattern";
  const modo = txt(args.modo) || "arquivos";
  if (!["arquivos", "linhas", "contagem"].includes(modo)) return "erro: modo é arquivos, linhas ou contagem";
  // `(?i)` no começo é o costume de outras linguagens; o JavaScript não aceita
  const semCaixa = /^\(\?i\)/.test(pattern);
  const p: PedidoGrep = { fonte: semCaixa ? pattern.slice(4) : pattern, marcas: semCaixa ? "i" : "", modo, contexto: Math.min(Math.max(0, inteiroDe(args.contexto) || 0), MAX_CONTEXTO) };
  try {
    new RegExp(p.fonte, p.marcas);
  } catch (e) {
    return `erro: expressão regular inválida (${(e as Error).message}). Para procurar o próprio sinal, ponha uma barra invertida antes de ( ) [ ] { } . * + ? | ^ $`;
  }

  const b = novaBusca(prazoMs, signal);
  const glob = txt(args.glob);
  const casa = glob ? compilarGlob(glob) : undefined;
  const arquivos: string[] = [];
  const st = await stat(base.abs);
  if (st.isFile()) {
    if (st.size > MAX_BUSCA) return `erro: ${base.rel} tem ${tamanho(st.size)}; grep lê arquivos de até 2 MB. Use bash com grep.`;
    if ((await comecoDo(base.abs)).includes(0)) return `erro: ${base.rel} é um arquivo binário (${tamanho(st.size)})`;
    arquivos.push(base.rel);
  } else for await (const rel of andar(raiz, base, b)) if (!casa || casa(rel) || (base.rel && casa(rel.slice(base.rel.length + 1)))) arquivos.push(rel);
  if (signal?.aborted) return "erro: interrompido";

  const r = await procurar(raiz, arquivos, p, b);
  if (r.erro) return `erro: ${r.erro}`;
  const notas: string[] = [];
  if (r.parouEm) notas.push(`tempo esgotado (${nf(prazoMs / 1000)} s) em ${r.parouEm}: o resultado está incompleto. Simplifique a expressão (repetição dentro de repetição, como (a+)+, não termina) ou restrinja com path e glob`);
  else if (b.estourou) notas.push(demorou(prazoMs));
  if (r.grandes) notas.push(`${nf(r.grandes)} arquivo(s) acima de 2 MB não foram lidos`);
  const lugar = (st.isFile() ? base.rel : onde(base.rel)) + (casa ? `, só ${glob}` : "");
  if (!r.achados.length) {
    if (r.parouEm) return `erro: nada achado até agora; ${notas.join("; ")}`;
    const linha = /\\n|\n/.test(pattern) ? " A busca é linha por linha: uma expressão com quebra de linha não casa." : "";
    return `nada encontrado para /${pattern}/ em ${lugar}: ${nf(arquivos.length)} arquivo(s) procurado(s), sem contar ${FORA_DA_BUSCA}, nem binário e segredo.${linha}${notas.map((n) => `\n[${n}]`).join("")}`;
  }

  const total = r.achados.reduce((s, a) => s + a.n, 0);
  let corpo: string;
  if (modo === "linhas") {
    // com contexto, 200 resultados podem passar muito de 50 mil caracteres
    const linhas = r.achados.filter((a) => a.trecho.length).flatMap((a, i) => [...(i ? [""] : []), a.rel, ...a.trecho]);
    let usados = 0;
    const cabem = linhas.findIndex((l) => (usados += l.length + 1) > MAX_CARACTERES);
    if (cabem >= 0 || total > MAX_RESULTADOS) notas.unshift(`cortado: são ${nf(total)} linhas em ${nf(r.achados.length)} arquivo(s); restrinja com path ou glob, ou veja só os caminhos com modo arquivos`);
    corpo = (cabem < 0 ? linhas : linhas.slice(0, cabem)).join("\n");
  } else {
    if (r.achados.length > MAX_RESULTADOS) notas.unshift(`mostrando ${MAX_RESULTADOS} de ${nf(r.achados.length)} arquivos; restrinja com path ou glob`);
    if (modo === "contagem") notas.unshift(`total: ${nf(total)} linhas em ${nf(r.achados.length)} arquivo(s)`);
    corpo = r.achados.slice(0, MAX_RESULTADOS).map((a) => (modo === "contagem" ? `${a.rel}: ${a.n}` : a.rel)).join("\n");
  }
  return corpo + notas.map((n) => `\n[${n}]`).join("");
}

// ---------------------------------------------------------------- as ferramentas

/** que linhas o agente viu: é contra isto que uma evidência de leitura é conferida */
export type AoLer = (x: { path: string; de: number; ate: number }) => void;

export function ferramentasDeArquivo(aoLer?: AoLer, o: { prazoMs?: number } = {}): FerramentaDaConversa[] {
  const prazoMs = o.prazoMs ?? PRAZO_MS;
  const semQueda = async (f: () => Promise<string | ToolOutput>) => {
    try {
      return await f();
    } catch (e) {
      return `erro: ${(e as Error).message}`;
    }
  };
  return [
    {
      tool: TOOL_READ_FILE,
      run: (a, ctx) =>
        semQueda(async () => {
          if (!txt(a.path)) return "erro: read_file precisa de path";
          const c = await liberar("read_file", a, txt(a.path), ctx);
          return typeof c === "string" ? c : ler(c, a, ctx, aoLer);
        }),
    },
    {
      tool: TOOL_GREP,
      run: (a, ctx) =>
        semQueda(async () => {
          const c = await liberar("grep", a, txt(a.path) || ".", ctx);
          if (typeof c === "string") return c;
          if (!existsSync(c.abs)) return `erro: não existe: ${c.rel}`;
          return acharNoConteudo(c, a, realpathSync.native(ctx.dir), prazoMs, ctx.signal);
        }),
    },
    {
      tool: TOOL_GLOB,
      run: (a, ctx) =>
        semQueda(async () => {
          if (!txt(a.pattern)) return "erro: glob precisa de pattern";
          const c = await liberar("glob", a, txt(a.path) || ".", ctx);
          if (typeof c === "string") return c;
          if (!existsSync(c.abs)) return `erro: não existe: ${c.rel}`;
          if (!statSync(c.abs).isDirectory()) return `erro: ${c.rel} é um arquivo; path é a pasta onde começar`;
          return acharPorNome(c, txt(a.pattern), realpathSync.native(ctx.dir), prazoMs, ctx.signal);
        }),
    },
  ];
}
