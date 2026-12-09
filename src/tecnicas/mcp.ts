import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cortarSaida, pastaDoComando } from "./comandos.js";

/**
 * Cliente MCP mínimo (docs/TECNICAS.md, "MCP"). O Armes fala com servidores MCP locais por stdio (JSON-RPC 2.0, uma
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
}

/** Variáveis do sistema que o servidor recebe (o resto do ambiente do núcleo fica de fora). */
const ENV_BASE = ["PATH", "Path", "PATHEXT", "SYSTEMROOT", "SystemRoot", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE", "LANG", "TZ", "COMSPEC"];

export class StdioMcpRunner implements McpRunner {
  private child?: ChildProcess;
  private buf = "";
  private next = 1;
  private waiting = new Map<number, { ok: (v: any) => void; fail: (e: Error) => void; timer: NodeJS.Timeout }>();
  private ready?: Promise<void>;
  private stderr = "";

  constructor(
    private cfg: McpConfig,
    private projeto: string,
  ) {}

  private start(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const argv = [...this.cfg.comando];
      if (argv[0] === "node" && !process.versions.electron) argv[0] = process.execPath;
      const env: Record<string, string> = {};
      for (const k of ENV_BASE) if (process.env[k]) env[k] = process.env[k]!;
      Object.assign(env, this.cfg.env ?? {});
      const cwd = pastaDoComando(this.projeto, ".");
      this.child = spawn(argv[0], argv.slice(1), { cwd, env, shell: false, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
      this.child.stdout!.on("data", (c: Buffer) => this.onData(c.toString("utf8")));
      this.child.stderr!.on("data", (c: Buffer) => {
        this.stderr = (this.stderr + c.toString("utf8")).slice(-4000);
      });
      const fail = (why: string) => {
        for (const [, w] of this.waiting) {
          clearTimeout(w.timer);
          w.fail(new Error(why));
        }
        this.waiting.clear();
      };
      this.child.on("error", (e) => fail(`o servidor MCP não abriu: ${e.message}`));
      this.child.on("exit", (code) => fail(`o servidor MCP saiu (código ${code})${this.stderr ? `: ${this.stderr.trim().slice(-300)}` : ""}`));
      await this.rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "armes", version: "1" } });
      this.send({ jsonrpc: "2.0", method: "notifications/initialized" });
    })();
    return this.ready;
  }

  private onData(s: string) {
    this.buf += s;
    let i: number;
    while ((i = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, i).trim();
      this.buf = this.buf.slice(i + 1);
      if (!line) continue;
      let m: any;
      try {
        m = JSON.parse(line);
      } catch {
        continue; // linha que não é JSON-RPC (log do servidor): ignora
      }
      const w = typeof m?.id === "number" ? this.waiting.get(m.id) : undefined;
      if (!w) continue;
      this.waiting.delete(m.id);
      clearTimeout(w.timer);
      if (m.error) w.fail(new Error(`MCP: ${String(m.error.message ?? "erro")}`));
      else w.ok(m.result);
    }
    if (this.buf.length > 1_000_000) this.buf = "";
  }

  private send(m: unknown) {
    this.child?.stdin?.write(`${JSON.stringify(m)}\n`);
  }

  private rpc(method: string, params: unknown): Promise<any> {
    const id = this.next++;
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        fail(new Error(`MCP: sem resposta em ${Math.round((this.cfg.timeoutMs ?? 30_000) / 1000)} s (${method})`));
      }, this.cfg.timeoutMs ?? 30_000);
      this.waiting.set(id, { ok, fail, timer });
      this.send({ jsonrpc: "2.0", id, method, params });
    });
  }

  async listarFerramentas(): Promise<McpFerramenta[]> {
    await this.start();
    const r = await this.rpc("tools/list", {});
    const all: McpFerramenta[] = Array.isArray(r?.tools) ? r.tools : [];
    return all.filter((t) => this.cfg.ferramentas.includes(t.name));
  }

  async chamar(nome: string, args: Record<string, unknown>): Promise<string> {
    if (!this.cfg.ferramentas.includes(nome)) throw new Error(`ferramenta ${nome} não foi liberada para este MCP (liberadas: ${this.cfg.ferramentas.join(", ")})`);
    await this.start();
    const r = await this.rpc("tools/call", { name: nome, arguments: args ?? {} });
    const parts = Array.isArray(r?.content) ? r.content : [];
    const text = parts.map((c: any) => (c?.type === "text" ? String(c.text ?? "") : `[${String(c?.type ?? "conteúdo")}]`)).join("\n");
    return `${r?.isError ? "erro: " : ""}${cortarSaida(text).texto}`;
  }

  fechar() {
    const c = this.child;
    this.child = undefined;
    this.ready = undefined;
    if (!c || c.exitCode !== null) return;
    try {
      c.stdin?.end();
      if (process.platform === "win32" && c.pid) spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"], { windowsHide: true });
      else c.kill("SIGKILL");
    } catch {
      /* já saiu */
    }
  }
}
