import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { lstatSync, statSync } from "node:fs";
import { posix, win32 } from "node:path";
import type { ImageContent } from "@earendil-works/pi-ai";
import type { ToolOutput } from "../agent/loop.js";

/**
 * Cliente MCP mínimo. O Armes fala com servidores MCP locais por stdio (JSON-RPC 2.0, uma
 * mensagem por linha): `initialize`, `notifications/initialized`, `tools/list` e `tools/call`. Fica atrás da interface
 * `McpRunner` para dar para trocar por um cliente completo (SSE/HTTP, recursos, prompts, amostragem) sem mexer no resto.
 *
 * Restrições: o processo nasce sem shell, com `cwd` = pasta do projeto, ambiente mínimo (PATH e afins + o `env` aprovado,
 * nunca segredos) e tempo limite por chamada; só as ferramentas liberadas na aprovação podem ser chamadas.
 */

export interface McpFerramenta {
  name: string;
  description?: string;
  inputSchema?: unknown;
  /** o que o servidor declara (`annotations.readOnlyHint`); ausente = ele não disse. É só a palavra dele */
  soLeitura?: boolean;
}

export interface McpRunner {
  listarFerramentas(): Promise<McpFerramenta[]>;
  chamar(nome: string, args: Record<string, unknown>): Promise<string>;
  fechar(): void;
}

export interface McpConfig {
  comando: string[];
  env?: Record<string, string>;
  /** ferramentas liberadas (as outras são recusadas antes de chegar ao servidor) */
  ferramentas: string[];
  timeoutMs?: number;
  /** prazo só para abrir: a primeira vez do `npx` baixa o pacote. Ausente = `timeoutMs` */
  timeoutAbrirMs?: number;
}

/**
 * Variáveis do sistema que o servidor recebe (o resto do ambiente do núcleo fica de fora). Sem `APPDATA` o npm cria uma
 * pasta `${APPDATA}` dentro do projeto, e sem as de programas ninguém acha o navegador instalado.
 */
const ENV_BASE = [
  "PATH", "Path", "PATHEXT", "SYSTEMROOT", "SystemRoot", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE", "LANG", "TZ", "COMSPEC",
  "APPDATA", "LOCALAPPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)",
];

/** Maior mensagem aceita do servidor (uma captura de tela em base64 passa fácil de 1 MB). */
export const MAX_MENSAGEM_MCP = 20 * 1024 * 1024;
/** Maior imagem que vai para o modelo, a mesma regra de `ver_imagem`. */
const MAX_IMAGEM = 5 * 1024 * 1024;
const TIPOS_DE_IMAGEM = ["image/png", "image/jpeg", "image/gif", "image/webp"];
/** Páginas de `tools/list`: um servidor que devolve sempre um cursor novo não prende o app. */
const MAX_PAGINAS = 50;
const PRAZO_FECHAR_MS = 10_000;

// ---------------------------------------------------------------- o que pode ser configurado

/** Saída máxima devolvida (caracteres): começo e fim, com um aviso no meio. */
const MAX_SAIDA = 16_000;

/** Corta no meio: começo e fim ficam (é onde costumam estar o comando e o erro). */
function cortarSaida(s: string, max = MAX_SAIDA): { texto: string; truncada: boolean } {
  if (s.length <= max) return { texto: s, truncada: false };
  const metade = Math.floor((max - 60) / 2);
  return { texto: `${s.slice(0, metade)}\n[… ${s.length - 2 * metade} caracteres cortados …]\n${s.slice(-metade)}`, truncada: true };
}

/** Shells e interpretadores de comando: um servidor MCP nunca passa por eles (lista de argumentos, sem shell). */
const SHELLS = /^(bash|sh|zsh|dash|ksh|fish|cmd|powershell|pwsh|wsl|bash\.exe|sh\.exe|cmd\.exe|powershell\.exe|pwsh\.exe|wsl\.exe)$/i;

/** Padrões de VALOR de segredo (em qualquer posição do texto). */
const PADROES_SEGREDO: [RegExp, string][] = [
  [/[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i, "usuário e senha na URL"],
  [/\bBearer\s+\S{6,}/i, "cabeçalho Bearer"],
  [/(^|[^A-Za-z0-9])(ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{10,}/, "token do GitHub"],
  [/(^|[^A-Za-z0-9])sk-[A-Za-z0-9_-]{10,}/, "chave sk-"],
  [/(^|[^A-Za-z0-9])xox[abpr]-[A-Za-z0-9-]{10,}/, "token do Slack"],
  [/(^|[^A-Za-z0-9])AKIA[0-9A-Z]{16}/, "chave da AWS"],
  [/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/, "JWT"],
];
/** Opção que carrega segredo (`--token=x`, `--api-key x`, `--password=x`). */
const OPCAO_SEGREDO = /^--?(api[-_]?key|access[-_]?token|auth[-_]?token|token|password|passwd|secret|client[-_]?secret)(=(.+))?$/i;

/** Motivo se o texto (argumento ou valor de env) parece um segredo; `antes` é o argumento anterior. */
function pareceSegredo(s: string, antes?: string): string | undefined {
  for (const [re, nome] of PADROES_SEGREDO) if (re.test(s)) return nome;
  const o = OPCAO_SEGREDO.exec(s);
  if (o?.[3]) return `opção ${o[1]}`;
  if (antes && OPCAO_SEGREDO.exec(antes) && !OPCAO_SEGREDO.exec(antes)?.[3] && s && !s.startsWith("-")) return `valor de ${antes}`;
  return undefined;
}

/** `[executável, ...argumentos]` sem shell: executável por nome (PATH) ou caminho relativo ao projeto. */
function validarArgv(v: unknown, campo: string, bad: (m: string) => void): string[] | undefined {
  if (!Array.isArray(v) || !v.length || v.length > 40 || !v.every((x) => typeof x === "string" && x.length <= 300 && !x.includes("\0") && !/[\r\n]/.test(x))) {
    bad(`${campo} precisa ser uma lista [executável, ...argumentos] (até 40 itens de até 300 caracteres, sem quebra de linha)`);
    return undefined;
  }
  // segredo em argumento (`--token=ghp_...`, `https://user:senha@host`, `Bearer ...`): vai para o registro e o prompt
  for (let i = 0; i < v.length; i++) {
    const s = pareceSegredo(v[i] as string, i > 0 ? (v[i - 1] as string) : undefined);
    if (s) bad(`${campo}[${i}] parece conter um segredo (${s}): segredos não vão para comandos nem MCP (o cofre do app ainda não guarda essas chaves); tire o valor e use uma variável de ambiente fora do Armes`);
  }
  const exe = (v[0] as string).trim();
  const base = exe.split(/[\\/]/).pop() ?? "";
  if (!exe) bad(`${campo}: o executável está vazio`);
  else if (SHELLS.test(base)) bad(`${campo}: shell não é aceito (${base}); informe o programa e os argumentos direto, em lista`);
  else if (/^([a-zA-Z]:|[\\/~])/.test(exe) || exe.includes("..")) bad(`${campo}: use o nome do programa (procurado no PATH) ou um caminho relativo ao projeto, sem ..`);
  return v as string[];
}

/** Nome de variável que parece segredo: não vai para o registro (nem para o prompt). */
const ENV_SEGREDO = /(KEY|TOKEN|SECRET|SENHA|PASS|AUTH|CRED|COOKIE|SESSION|PRIVATE)/i;
const VALOR_SEGREDO = /^(sk-|ghp_|gho_|xox[abp]-|AKIA|eyJ)|^[A-Za-z0-9_\-+/=]{32,}$/;

/** Confere comando, ambiente e lista de ferramentas de um servidor: sem shell e sem segredo escrito. Devolve os problemas. */
export function validarMcp(raw: { comando?: unknown; env?: unknown; ferramentas?: unknown; timeoutMs?: unknown }): { dados: Required<Pick<McpConfig, "comando" | "env" | "ferramentas" | "timeoutMs">>; problemas: string[] } {
  const problemas: string[] = [];
  const bad = (m: string) => void problemas.push(m);
  const comando = validarArgv(raw.comando, "comando", bad);
  const env: Record<string, string> = {};
  if (raw.env !== undefined && raw.env !== null) {
    if (!raw.env || typeof raw.env !== "object" || Array.isArray(raw.env)) bad("env precisa ser um mapa NOME → valor");
    else
      for (const [k, v] of Object.entries(raw.env as Record<string, unknown>)) {
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k)) bad(`env: nome inválido: ${k}`);
        else if (typeof v !== "string" || v.length > 500) bad(`env.${k} precisa ser texto de até 500 caracteres`);
        else if (ENV_SEGREDO.test(k) || VALOR_SEGREDO.test(v) || pareceSegredo(v)) bad(`env.${k} parece um segredo: chaves de MCP não vão para o registro nem para o prompt (o cofre do app ainda não guarda segredos de MCP)`);
        else env[k] = v;
      }
  }
  const ferramentas = raw.ferramentas;
  if (!Array.isArray(ferramentas) || !ferramentas.length || ferramentas.length > 50 || !ferramentas.every((x) => typeof x === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(x)))
    bad("ferramentas precisa ser a lista das ferramentas do servidor liberadas para o agente (nomes de até 64 caracteres)");
  let timeoutMs = 30_000;
  if (raw.timeoutMs !== undefined) {
    if (!Number.isInteger(raw.timeoutMs) || (raw.timeoutMs as number) < 100 || (raw.timeoutMs as number) > 300_000) bad("timeoutMs precisa ser um inteiro de 100 a 300000");
    else timeoutMs = raw.timeoutMs as number;
  }
  return { dados: { comando: comando ?? [], env, ferramentas: ferramentas as string[], timeoutMs }, problemas };
}

// ---------------------------------------------------------------- programa

/** O computador não tem Node (ou `npx`) instalado: a tela explica como instalar em vez de mostrar um erro de processo. */
export class ErroFaltaNode extends Error {
  readonly codigo = "falta-node";
}

export interface AmbientePrograma {
  /** PATH onde procurar; ausente = o do Armes */
  path?: string;
  windows?: boolean;
  /** o Node que roda o Armes; `null` = não serve (dentro do Electron) */
  nodeDoArmes?: string | null;
  existe?(arquivo: string): boolean;
}

// `lstat` e não `exists`: os atalhos de programa da Microsoft Store existem, mas não se deixam abrir como arquivo
const existeArquivo = (arquivo: string) => {
  try {
    return !lstatSync(arquivo).isDirectory();
  } catch {
    return false;
  }
};

/**
 * Troca o programa pelo que o sistema abre sem shell, com caminho completo.
 *
 * - No Windows o Node recusa `.cmd`, então `npx` vira `node <pasta do npx.cmd>/node_modules/npm/bin/npx-cli.js`.
 * - `npx` ganha `--prefix`: sem isso ele obedece ao `.npmrc` e ao `node_modules` da pasta do projeto, e um repositório
 *   baixado poderia trocar o pacote que o usuário aprovou.
 * - Caminho completo porque, sem ele, o Windows procura o programa primeiro na pasta do projeto.
 */
export function resolverPrograma(comando: string[], o: AmbientePrograma = {}): string[] {
  const windows = o.windows ?? process.platform === "win32";
  const existe = o.existe ?? existeArquivo;
  const nodeDoArmes = o.nodeDoArmes === undefined ? (process.versions.electron ? null : process.execPath) : o.nodeDoArmes;
  const p = windows ? win32 : posix;
  const [programa, ...args] = comando;
  if (!programa) throw new Error("o comando do servidor MCP está vazio");
  const atalho = (nome: string) => new Error(`"${nome}" é um atalho .cmd ou .bat, que o Windows não abre sem shell: use o programa que ele chama`);
  if (/[\\/]/.test(programa)) {
    if (windows && /\.(cmd|bat)$/i.test(programa)) throw atalho(programa);
    return [programa, ...args];
  }
  const pastas = (o.path ?? process.env.PATH ?? "").split(windows ? ";" : ":").filter((d) => p.isAbsolute(d));
  const achar = (nome: string) => pastas.map((d) => p.join(d, nome)).find((a) => existe(a));
  const nome = windows ? programa.replace(/\.(exe|cmd)$/i, "").toLowerCase() : programa;

  if (nome === "node") {
    const node = nodeDoArmes ?? achar(windows ? "node.exe" : "node");
    if (!node) throw new ErroFaltaNode("o Node.js não está instalado neste computador (nodejs.org)");
    return [node, ...args];
  }
  if (nome === "npx") {
    if (!windows) {
      const npx = achar("npx");
      if (!npx) throw new ErroFaltaNode("o npx não foi encontrado: instale o Node.js (nodejs.org)");
      return [npx, "--prefix", p.dirname(npx), ...args];
    }
    // o primeiro `npx.cmd` pode ser atalho de um gerenciador de versões, sem o npm ao lado: segue procurando
    for (const d of pastas) {
      const cli = p.join(d, "node_modules", "npm", "bin", "npx-cli.js");
      if (!existe(p.join(d, "npx.cmd")) || !existe(cli)) continue;
      const aoLado = p.join(d, "node.exe");
      const node = existe(aoLado) ? aoLado : achar("node.exe") ?? nodeDoArmes;
      if (node) return [node, cli, "--prefix", d, ...args];
    }
    throw new ErroFaltaNode("o npx não foi encontrado: instale o Node.js (nodejs.org)");
  }
  if (!windows) return [programa, ...args];
  const achado = p.extname(programa) ? achar(programa) : achar(`${programa}.exe`) ?? achar(`${programa}.com`);
  if (achado && !/\.(cmd|bat)$/i.test(achado)) return [achado, ...args];
  if (achado || achar(`${programa}.cmd`) || achar(`${programa}.bat`)) throw atalho(programa);
  throw new Error(`o programa "${programa}" não foi encontrado neste computador`);
}

// ---------------------------------------------------------------- cliente

interface ConteudoMcp {
  type?: unknown;
  text?: unknown;
  data?: unknown;
  mimeType?: unknown;
  name?: unknown;
  uri?: unknown;
  resource?: { text?: unknown };
}

/** O que interessa das respostas; veio de fora, então cada campo é conferido antes de usar. */
interface RespostaMcp {
  tools?: { name?: unknown; description?: unknown; inputSchema?: unknown; annotations?: { readOnlyHint?: unknown } }[];
  nextCursor?: unknown;
  content?: (ConteudoMcp | null)[];
  structuredContent?: unknown;
  isError?: unknown;
}

interface MensagemMcp {
  id?: unknown;
  method?: unknown;
  result?: RespostaMcp | null;
  error?: { message?: unknown };
}

interface Espera {
  ok: (r: RespostaMcp) => void;
  fail: (e: Error) => void;
}

export class StdioMcpRunner implements McpRunner {
  private child?: ChildProcess;
  /** pedaços da linha que ainda não terminou */
  private partes: Buffer[] = [];
  private tamanho = 0;
  private descartando = false;
  private next = 1;
  private waiting = new Map<number, Espera>();
  private ready?: Promise<void>;
  private stderr = "";
  private morto?: string;

  constructor(
    private cfg: McpConfig,
    private projeto: string,
  ) {}

  /** O processo está aberto? Depois de cair, quem usa cria outro cliente. */
  get vivo(): boolean {
    return !!this.child && !this.morto;
  }

  /** Abre o servidor, se ainda não abriu, e se apresenta. */
  private start(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const cwd = this.projeto;
      if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) throw new Error("a pasta do projeto não existe");
      const [programa, ...args] = resolverPrograma(this.cfg.comando);
      const env: Record<string, string> = {};
      for (const k of ENV_BASE) if (process.env[k]) env[k] = process.env[k]!;
      Object.assign(env, this.cfg.env ?? {});
      const child = spawn(programa, args, { cwd, env, shell: false, detached: process.platform !== "win32", stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
      this.child = child;
      this.morto = undefined;
      this.partes = [];
      this.tamanho = 0;
      this.descartando = false;
      this.stderr = "";
      const morreu = (porque: string) => {
        // processo de antes de um `fechar()`: não pode derrubar o que já é do novo
        if (this.child !== child || this.morto) return;
        this.morto = porque;
        this.falharTodas(porque);
      };
      child.stdout!.on("data", (c: Buffer) => this.child === child && this.onData(c));
      child.stderr!.setEncoding("utf8").on("data", (s: string) => {
        if (this.child === child) this.stderr = (this.stderr + s).slice(-4000);
      });
      // escrever num servidor que acabou de sair dá EPIPE; o `exit` abaixo é quem conta o motivo
      child.stdin!.on("error", () => {});
      child.on("error", (e) => morreu(`o servidor MCP não abriu: ${e.message}`));
      child.on("exit", (code, sinal) => {
        const conta = () => {
          clearTimeout(prazo);
          morreu(`o servidor MCP saiu (${code === null ? `sinal ${sinal}` : `código ${code}`})${this.stderr.trim() ? `: ${this.stderr.trim().slice(-300)}` : ""}`);
        };
        // a última resposta pode ainda estar no cano: espera ele fechar, mas não por um neto que o segurou aberto
        const prazo = setTimeout(conta, 300);
        child.once("close", conta);
      });
      const abrir = this.cfg.timeoutAbrirMs ?? this.cfg.timeoutMs;
      await this.rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "armes", version: "1" } }, { prazoMs: abrir });
      this.send({ jsonrpc: "2.0", method: "notifications/initialized" });
    })();
    return this.ready;
  }

  private falharTodas(porque: string) {
    const abertas = [...this.waiting.values()];
    this.waiting.clear();
    for (const w of abertas) w.fail(new Error(porque));
  }

  /** Junta bytes até o fim da linha e só então lê o texto: acento partido entre dois blocos não estraga. */
  private onData(c: Buffer) {
    let i: number;
    while ((i = c.indexOf(10)) >= 0) {
      this.guardar(c.subarray(0, i));
      const linha = this.descartando ? "" : Buffer.concat(this.partes).toString("utf8").trim();
      this.partes = [];
      this.tamanho = 0;
      this.descartando = false;
      if (linha) this.receber(linha);
      c = c.subarray(i + 1);
    }
    this.guardar(c);
  }

  private guardar(c: Buffer) {
    if (!c.length || this.descartando) return;
    this.tamanho += c.length;
    if (this.tamanho <= MAX_MENSAGEM_MCP) {
      this.partes.push(c);
      return;
    }
    // não dá para saber de qual chamada é uma mensagem pela metade: as que esperam recebem o motivo na hora
    this.descartando = true;
    this.partes = [];
    this.falharTodas(`MCP: a resposta do servidor passou de ${MAX_MENSAGEM_MCP / 1024 / 1024} MB e foi descartada; peça menos de uma vez`);
  }

  private receber(linha: string) {
    let m: MensagemMcp | null;
    try {
      m = JSON.parse(linha) as MensagemMcp | null;
    } catch {
      return; // linha que não é JSON-RPC (log do servidor): ignora
    }
    // pedido do servidor ao Armes: os números dele não têm nada com os nossos
    if (!m || typeof m !== "object") return;
    if (typeof m.method === "string") {
      if (m.id === undefined || m.id === null) return;
      this.send(m.method === "ping" ? { jsonrpc: "2.0", id: m.id, result: {} } : { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "o Armes não atende este pedido" } });
      return;
    }
    if (typeof m.id !== "number") return;
    const w = this.waiting.get(m.id);
    if (!w) return;
    this.waiting.delete(m.id);
    if (m.error) w.fail(new Error(`MCP: ${String(m.error.message ?? "erro")}`));
    else w.ok(m.result ?? {});
  }

  private send(m: unknown) {
    if (this.child?.stdin?.writable) this.child.stdin.write(`${JSON.stringify(m)}\n`);
  }

  private rpc(method: string, params: unknown, o: { prazoMs?: number; signal?: AbortSignal } = {}): Promise<RespostaMcp> {
    if (this.morto) return Promise.reject(new Error(this.morto));
    // fechado entre abrir e chamar: sem isto a chamada esperaria o prazo inteiro
    if (!this.child) return Promise.reject(new Error("o servidor MCP foi fechado"));
    if (o.signal?.aborted) return Promise.reject(new Error("interrompido"));
    const id = this.next++;
    const prazo = o.prazoMs ?? this.cfg.timeoutMs ?? 30_000;
    return new Promise((ok, fail) => {
      const fim = () => {
        clearTimeout(timer);
        o.signal?.removeEventListener("abort", parar);
      };
      const desistir = (porque: string, motivo: string) => {
        if (!this.waiting.delete(id)) return;
        fim();
        // `initialize` não se cancela (regra do protocolo)
        if (method !== "initialize") this.send({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: id, reason: motivo } });
        fail(new Error(porque));
      };
      const parar = () => desistir("interrompido", "parado pelo usuário");
      const timer = setTimeout(() => desistir(`MCP: sem resposta em ${Math.round(prazo / 1000)} s (${method})`, "tempo esgotado"), prazo);
      o.signal?.addEventListener("abort", parar, { once: true });
      this.waiting.set(id, {
        ok: (v) => (fim(), ok(v)),
        fail: (e) => (fim(), fail(e)),
      });
      this.send({ jsonrpc: "2.0", id, method, params });
    });
  }

  /** Tudo o que o servidor anuncia, liberado ou não, em todas as páginas. É o que a aprovação confere. */
  async listarTodas(): Promise<McpFerramenta[]> {
    await this.start();
    const todas: McpFerramenta[] = [];
    const vistos = new Set<string>();
    let cursor: string | undefined;
    do {
      const r = await this.rpc("tools/list", cursor === undefined ? {} : { cursor });
      for (const t of Array.isArray(r.tools) ? r.tools : []) {
        if (typeof t?.name !== "string" || !t.name) continue;
        todas.push({
          name: t.name,
          ...(typeof t.description === "string" ? { description: t.description } : {}),
          ...(t.inputSchema !== undefined ? { inputSchema: t.inputSchema } : {}),
          ...(typeof t.annotations?.readOnlyHint === "boolean" ? { soLeitura: t.annotations.readOnlyHint } : {}),
        });
      }
      cursor = typeof r.nextCursor === "string" && r.nextCursor ? r.nextCursor : undefined;
      if (cursor !== undefined && (vistos.has(cursor) || vistos.size >= MAX_PAGINAS)) throw new Error("MCP: a lista de ferramentas do servidor não termina");
      if (cursor !== undefined) vistos.add(cursor);
    } while (cursor !== undefined);
    return todas;
  }

  async listarFerramentas(): Promise<McpFerramenta[]> {
    return (await this.listarTodas()).filter((t) => this.cfg.ferramentas.includes(t.name));
  }

  private async chamarCru(nome: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<{ partes: (ConteudoMcp | null)[]; r: RespostaMcp }> {
    if (!this.cfg.ferramentas.includes(nome)) throw new Error(`ferramenta ${nome} não foi liberada para este MCP (liberadas: ${this.cfg.ferramentas.join(", ")})`);
    await this.start();
    const r = await this.rpc("tools/call", { name: nome, arguments: args ?? {} }, signal ? { signal } : {});
    return { partes: Array.isArray(r.content) ? r.content : [], r };
  }

  async chamar(nome: string, args: Record<string, unknown>): Promise<string> {
    const { partes, r } = await this.chamarCru(nome, args);
    const text = partes.map((c) => (c?.type === "text" ? String(c.text ?? "") : `[${String(c?.type ?? "conteúdo")}]`)).join("\n");
    return `${r.isError ? "erro: " : ""}${cortarSaida(text).texto}`;
  }

  /** Como `chamar`, mas as imagens vão para o modelo junto do texto. */
  async chamarRico(nome: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<ToolOutput> {
    const { partes, r } = await this.chamarCru(nome, args, signal);
    const images: ImageContent[] = [];
    const textos = partes.map((c) => {
      if (c?.type === "text") return String(c.text ?? "");
      if (c?.type === "image" && typeof c.data === "string") {
        const mime = String(c.mimeType ?? "");
        const mb = (c.data.length * 0.75) / 1024 / 1024;
        // imagem que o modelo não aceita derrubaria o pedido inteiro: diz que ela não foi
        if (!TIPOS_DE_IMAGEM.includes(mime)) return `[imagem ${mime || "sem tipo"}: formato que o modelo não lê]`;
        if (mb * 1024 * 1024 > MAX_IMAGEM) return `[imagem de ${mb.toFixed(1)} MB: acima do limite de 5 MB]`;
        images.push({ type: "image", data: c.data, mimeType: mime });
        return `[imagem ${images.length}]`;
      }
      if (c?.type === "resource" && typeof c.resource?.text === "string") return String(c.resource.text);
      if (c?.type === "resource_link") return `[${String(c.name ?? "recurso")}: ${String(c.uri ?? "")}]`;
      return `[${String(c?.type ?? "conteúdo")}]`;
    });
    if (!textos.length && r.structuredContent !== undefined) textos.push(JSON.stringify(r.structuredContent));
    return { text: `${r.isError ? "erro: " : ""}${cortarSaida(textos.join("\n")).texto || "(sem conteúdo)"}`, ...(images.length ? { images } : {}) };
  }

  /** Solta o processo: o que ainda esperava falha agora, e o que ele disser depois é ignorado. */
  private soltar(): ChildProcess | undefined {
    const c = this.child;
    this.child = undefined;
    this.ready = undefined;
    this.morto = undefined;
    this.partes = [];
    this.tamanho = 0;
    this.falharTodas("o servidor MCP foi fechado");
    return c;
  }

  fechar() {
    const c = this.soltar();
    if (!c || c.exitCode !== null) return;
    try {
      c.stdin?.end();
      if (process.platform === "win32" && c.pid) spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"], { windowsHide: true });
      else matarGrupo(c);
    } catch {
      /* já saiu */
    }
  }

  /** Como `fechar`, sem travar o app, e só resolve quando o servidor e os processos que ele abriu saíram (ou em 10 s). */
  async fecharEEsperar(): Promise<void> {
    const c = this.soltar();
    if (!c?.pid) return;
    const pid = c.pid;
    const fim = Date.now() + PRAZO_FECHAR_MS;
    c.stdin?.end();
    let restam: number[];
    if (process.platform === "win32") {
      // o taskkill diz quem ele encerrou (a árvore inteira); o texto muda com o idioma, os números não
      restam = [...new Set([pid, ...(c.exitCode === null ? await taskkill(pid) : [])])];
    } else {
      matarGrupo(c);
      restam = [-pid];
    }
    while ((restam = restam.filter(existeProcesso)).length && Date.now() < fim) await new Promise((r) => setTimeout(r, 25));
  }
}

function matarGrupo(c: ChildProcess) {
  try {
    if (c.pid) process.kill(-c.pid, "SIGKILL");
  } catch {
    c.kill("SIGKILL");
  }
}

function existeProcesso(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

function taskkill(pid: number): Promise<number[]> {
  return new Promise((ok) => {
    let saida = "";
    const t = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], timeout: PRAZO_FECHAR_MS });
    t.stdout.on("data", (c: Buffer) => (saida += c.toString("latin1")));
    t.stderr.on("data", (c: Buffer) => (saida += c.toString("latin1")));
    t.on("error", () => ok([]));
    // cada linha cita quem saiu e o pai dele, e o pai do primeiro é o próprio Armes
    t.on("close", () => ok([...saida.matchAll(/\d+/g)].map((m) => Number(m[0])).filter((n) => n !== process.pid)));
  });
}
