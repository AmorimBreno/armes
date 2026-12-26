import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { comAviso, encerrarComandos, ouvirGrupo, semAviso, soltar, vigiar, WIN, type Comando } from "./arvore-processos.js";
import { bashPath } from "./bash-path.js";
import { ambienteDosFilhos, esconderSegredos, OCULTO } from "./segredos.js";
import { DEFAULT_ASK_TIMEOUT_MS, DEFAULT_POLICY, decideTool, resolveInside, type AskDecision, type AskHandler, type AskRequest, type AuditLog, type DecidedBy, type Decision, type PermissionPolicy } from "./permissions.js";

export type { AskDecision, AskHandler, AskRequest, DecidedBy } from "./permissions.js";

export interface WorkspaceOptions {
  policy?: PermissionPolicy;
  audit?: AuditLog;
  /**
   * Chamado quando a política pede aprovação (ver AskRequest em permissions.ts). Deve devolver "allow" ou "deny"
   * (ou uma promessa disso). Sem ele, "ask" vira recusa. `true` ainda vale como "allow" por compatibilidade.
   */
  onAsk?: AskHandler;
  /** Quanto esperar pela resposta em execAsync antes de negar sozinho. Padrão: DEFAULT_ASK_TIMEOUT_MS (5 min). */
  askTimeoutMs?: number;
  /** Chamado com o comando do bash já liberado, antes de ele rodar (execAsync e autorizar). Uma falha aqui não impede o comando. */
  antesDoComando?: (comando: string) => void;
  /** só para reproduzir variantes antigas do bench: edit_file com String.replace (corrompe `$&`, `$$`) e sem checar unicidade */
  legacyEdit?: boolean;
}

/** Teto do parâmetro `timeout_ms` do bash. */
export const MAX_BASH_TIMEOUT_MS = 600_000;
const bashTimeout = (asked: unknown, dflt: number) => (typeof asked === "number" && asked > 0 ? Math.min(asked, MAX_BASH_TIMEOUT_MS) : dflt);

const isAllow = (r: unknown) => r === "allow" || r === true;

/**
 * Argumento que falta ou vem no tipo errado. Sem esta recusa, `String(undefined)` vira um arquivo chamado
 * "undefined", e um `new` ausente escreve "undefined" no meio do código.
 */
export function argumentosInvalidos(name: string, args: Record<string, unknown>): string | undefined {
  const texto = (k: string) => typeof args[k] === "string";
  const cheio = (k: string) => texto(k) && (args[k] as string).trim() !== "";
  if ((name === "read_file" || name === "write_file" || name === "edit_file") && !cheio("path")) return `erro: ${name} precisa de path`;
  if (name === "write_file" && !texto("content")) return "erro: write_file precisa de content (texto)";
  if (name === "edit_file" && !(texto("old") && texto("new"))) return "erro: edit_file precisa de old e new (texto)";
  if (name === "bash" && !cheio("command")) return "erro: bash precisa de command";
  const vai = args[name === "bash" ? "command" : name === "write_file" ? "content" : "new"];
  if (typeof vai === "string" && vai.includes(OCULTO)) return `erro: "${OCULTO}" é um aviso, e não o valor. Leia o valor da variável de ambiente e não copie esse texto`;
  return undefined;
}

/** Ferramentas reais executadas dentro de um espaço de trabalho isolado. */
export class Workspace {
  private policy: PermissionPolicy;
  constructor(public root: string, private opts: WorkspaceOptions = {}) { this.policy = opts.policy ?? DEFAULT_POLICY; }
  /** Troca a política (modo de permissão mudado no meio da execução); vale a partir da próxima chamada. */
  setPolicy(p: PermissionPolicy) { this.policy = p; }
  private p(path: string): string { return resolveInside(this.root, path); }

  private record(tool: string, args: Record<string, unknown>, d: Decision, t0: number, extra: { approved?: boolean; decidedBy?: DecidedBy; askId?: string; waitMs?: number } = {}) {
    this.opts.audit?.add({ ts: Date.now(), tool, args: JSON.stringify(args), action: d.action, reason: d.reason, ms: Date.now() - t0, decidedBy: extra.decidedBy ?? "policy", ...extra });
  }

  private avisarComando(name: string, args: Record<string, unknown>) {
    if (name !== "bash") return;
    try { this.opts.antesDoComando?.(String(args.command ?? "")); } catch { /* o comando roda do mesmo jeito */ }
  }

  private request(tool: string, args: Record<string, unknown>, reason: string): AskRequest {
    return { id: randomUUID(), tool, args, reason, createdAt: Date.now(), timeoutMs: this.opts.askTimeoutMs ?? DEFAULT_ASK_TIMEOUT_MS };
  }

  private static refusal(reason: string, by: DecidedBy, timeoutMs: number): string {
    const why = by === "timeout" ? `; sem resposta em ${Math.round(timeoutMs / 1000)} s` : by === "no_handler" ? "; ninguém para aprovar" : by === "error" ? "; falha no pedido de aprovação" : by === "sync_pending" ? "; aprovação assíncrona exige execAsync" : "; negado";
    return `erro: requer aprovação (${reason}${why})`;
  }

  /** Versão síncrona: "ask" só passa se onAsk responder "allow" na hora; promessa conta como recusa. */
  exec(name: string, args: Record<string, unknown>): string {
    const t0 = Date.now();
    const d = decideTool(name, args, this.root, this.policy);
    if (d.action === "deny") { this.record(name, args, d, t0); return `erro: bloqueado pela política (${d.reason})`; }
    const ruim = argumentosInvalidos(name, args);
    if (ruim) return ruim;
    if (d.action === "ask") {
      const req = this.request(name, args, d.reason);
      let by: DecidedBy = "human";
      let ok = false;
      if (!this.opts.onAsk) by = "no_handler";
      else {
        const ac = new AbortController();
        try {
          const r = this.opts.onAsk(req, ac.signal);
          if (r && typeof (r as Promise<unknown>).then === "function") { by = "sync_pending"; (r as Promise<unknown>).catch(() => {}); ac.abort(); }
          else ok = isAllow(r);
        } catch { by = "error"; }
      }
      this.record(name, args, d, t0, { approved: ok, decidedBy: by, askId: req.id, waitMs: Date.now() - req.createdAt });
      if (!ok) return Workspace.refusal(d.reason, by, req.timeoutMs);
    } else this.record(name, args, d, t0);
    return this.run(name, args);
  }

  /**
   * Versão assíncrona: espera a aprovação humana (o grafo fica pausado enquanto isso). Se o humano não responder
   * em `askTimeoutMs`, nega, aborta o `signal` entregue ao onAsk e registra `decidedBy: "timeout"`.
   */
  async execAsync(name: string, args: Record<string, unknown>, opts: { signal?: AbortSignal } = {}): Promise<string> {
    const t0 = Date.now();
    const stop = opts.signal;
    if (stop?.aborted) return "erro: interrompido";
    const d = decideTool(name, args, this.root, this.policy);
    // o que a política recusa continua recusado por ela; o resto não pede aprovação para uma chamada incompleta
    const ruim = d.action === "deny" ? undefined : argumentosInvalidos(name, args);
    if (ruim) return ruim;
    const a = await this.autorizar(name, args, d, stop);
    if (!a.ok) return a.erro!;
    return name === "bash" ? this.bashAsync(String(args.command), stop, bashTimeout(args.timeout_ms, this.policy.bash.timeoutMs)) : this.run(name, args);
  }

  /**
   * Aplica uma decisão da política (de `decideTool` ou de outra regra, como a dos comandos do chat): `deny` recusa,
   * `ask` espera o humano (mesmo caminho, tempo limite e Parar de execAsync), `allow` passa. Sempre registra na auditoria.
   */
  async autorizar(name: string, args: Record<string, unknown>, d: Decision, stop?: AbortSignal): Promise<{ ok: boolean; by: DecidedBy; erro?: string }> {
    const t0 = Date.now();
    if (d.action === "deny") { this.record(name, args, d, t0); return { ok: false, by: "policy", erro: `erro: bloqueado pela política (${d.reason})` }; }
    if (d.action === "ask") {
      const req = this.request(name, args, d.reason);
      let by: DecidedBy = "human";
      let ok = false;
      const handler = this.opts.onAsk;
      if (!handler) by = "no_handler";
      else {
        const ac = new AbortController();
        let timer: NodeJS.Timeout | undefined;
        let onStop: (() => void) | undefined;
        // `unref`: com o app já fechado, ninguém responde, e a espera não pode segurar o processo aberto
        const expired = new Promise<"__timeout__">((r) => { timer = setTimeout(() => r("__timeout__"), req.timeoutMs).unref(); });
        // botão Parar enquanto o humano decide: nega na hora e fecha o diálogo
        const stopped = new Promise<"__stop__">((r) => { onStop = () => r("__stop__"); stop?.addEventListener("abort", onStop, { once: true }); });
        try {
          const answer = Promise.resolve().then(() => handler(req, ac.signal));
          answer.catch(() => {});
          const r = await Promise.race([answer, expired, stopped]);
          if (r === "__timeout__") { by = "timeout"; ac.abort(); }
          else if (r === "__stop__") { by = "aborted"; ac.abort(); }
          else ok = isAllow(r);
        } catch { by = "error"; ac.abort(); }
        finally { clearTimeout(timer); if (onStop) stop?.removeEventListener("abort", onStop); }
      }
      this.record(name, args, d, t0, { approved: ok, decidedBy: by, askId: req.id, waitMs: Date.now() - req.createdAt });
      if (!ok) return { ok, by, erro: by === "aborted" ? "erro: interrompido" : Workspace.refusal(d.reason, by, req.timeoutMs) };
      this.avisarComando(name, args);
      return { ok, by };
    }
    this.record(name, args, d, t0);
    this.avisarComando(name, args);
    return { ok: true, by: "policy" };
  }

  /**
   * bash assíncrono (execAsync): mesmo formato de saída do síncrono, mas não trava o processo do Armes e
   * pode ser interrompido. No Parar (signal) ou no tempo esgotado, mata o grupo de processos inteiro
   * (bash e filhos, ex.: `sleep` ou um servidor iniciado pelo comando). No Windows, `taskkill /T /F` no shell e, sem fazer a
   * chamada esperar, no resto do grupo do Git Bash (ver arvore-processos.ts).
   */
  private bashAsync(command: string, signal: AbortSignal | undefined, timeoutMs: number): Promise<string> {
    const b = this.policy.bash;
    const env = ambienteDosFilhos(b.scrubEnv);
    const esconder = esconderSegredos(this.root);
    return new Promise((done) => {
      let stdout = "";
      let stderr = "";
      let cut = false;
      let timedOut = false;
      let interrupted = false;
      let finished = false;
      let child: ReturnType<typeof spawn>;
      try {
        child = spawn(bashPath(), ["-c", comAviso(command)], { cwd: this.root, env, detached: !WIN, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      } catch (e) {
        return done(`erro: ${(e as Error).message}`);
      }
      const comando: Comando = { filho: child, ...(!WIN && child.pid !== undefined ? { grupo: child.pid } : {}) };
      vigiar(comando);
      let sweeping = false;
      const kill = () => {
        if (finished || child.pid === undefined) return;
        try {
          if (WIN) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
          else process.kill(-child.pid, "SIGKILL");
        } catch { try { child.kill("SIGKILL"); } catch { /* já saiu */ } }
        // no Windows um neto do bash do Git sobrevive ao taskkill e segura os pipes: a varredura o encerra, e a chamada não espera
        if (WIN && !sweeping) {
          sweeping = true;
          void encerrarComandos([comando]).finally(() => soltar(comando));
        }
        setTimeout(() => { child.stdout?.destroy(); child.stderr?.destroy(); finish(null); }, 500).unref();
      };
      const take = (which: "out" | "err") => (chunk: string) => {
        if (cut) return;
        if (which === "out") stdout += chunk; else stderr += chunk;
        if (stdout.length + stderr.length > b.maxOutputBytes) { cut = true; kill(); }
      };
      const takeOut = ouvirGrupo((grupo) => { comando.grupo = grupo; }, take("out"));
      const takeErr = take("err");
      child.stdout?.on("data", (c: Buffer) => takeOut(c.toString("utf8")));
      child.stderr?.on("data", (c: Buffer) => takeErr(c.toString("utf8")));
      const timer = setTimeout(() => { timedOut = true; kill(); }, timeoutMs);
      const onAbort = () => { interrupted = true; kill(); };
      if (signal?.aborted) onAbort(); else signal?.addEventListener("abort", onAbort, { once: true });
      const finish = (code: number | null, err?: Error) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        if (!sweeping) soltar(comando);
        stderr = semAviso(stderr);
        if (err && !stdout && !stderr) return done(`erro: ${err.message}`);
        let out = esconder(stdout + (stderr ? `\n[stderr]\n${stderr}` : ""));
        if (cut || out.length > b.maxOutputBytes) out = out.slice(0, b.maxOutputBytes) + "\n[saída cortada]";
        done(out + (timedOut ? "\n[tempo esgotado]" : "") + (interrupted ? "\n[interrompido]" : "") + `\n[exit ${timedOut || interrupted || cut ? null : code}]`);
      };
      child.on("error", (e) => finish(null, e));
      child.on("close", (code) => finish(code));
    });
  }

  private run(name: string, args: Record<string, unknown>): string {
    try {
      switch (name) {
        case "read_file": return readFileSync(this.p(String(args.path)), "utf8");
        case "write_file": {
          const f = this.p(String(args.path));
          mkdirSync(dirname(f), { recursive: true });
          writeFileSync(f, String(args.content));
          return `ok: ${String(args.content).length} bytes gravados em ${args.path}`;
        }
        case "edit_file": {
          const f = this.p(String(args.path));
          const cur = readFileSync(f, "utf8");
          const old = String(args.old);
          if (!cur.includes(old)) return `erro: trecho não encontrado em ${args.path}`;
          if (this.opts.legacyEdit) writeFileSync(f, cur.replace(old, String(args.new)));
          else {
            const parts = cur.split(old);
            if (!old || (parts.length > 2 && args.replace_all !== true)) return `erro: trecho aparece ${parts.length - 1} vezes em ${args.path}; inclua mais contexto ou use replace_all`;
            writeFileSync(f, parts.join(String(args.new)));
          }
          return `ok: edição aplicada em ${args.path}`;
        }
        case "list_dir": return this.list(this.p(String(args.path ?? ".")));
        case "bash": {
          const b = this.policy.bash;
          const env = ambienteDosFilhos(b.scrubEnv);
          const esconder = esconderSegredos(this.root);
          const r = spawnSync(bashPath(), ["-c", String(args.command)], { cwd: this.root, encoding: "utf8", timeout: bashTimeout(args.timeout_ms, b.timeoutMs), killSignal: "SIGKILL", env, maxBuffer: b.maxOutputBytes });
          const timedOut = r.error && (r.error as NodeJS.ErrnoException).code === "ETIMEDOUT";
          let out = esconder((r.stdout ?? "") + (r.stderr ? `\n[stderr]\n${r.stderr}` : ""));
          if (out.length > b.maxOutputBytes) out = out.slice(0, b.maxOutputBytes) + "\n[saída cortada]";
          return out + (timedOut ? "\n[tempo esgotado]" : "") + `\n[exit ${r.status}]`;
        }
        default: return `erro: ferramenta desconhecida ${name}`;
      }
    } catch (e) {
      return `erro: ${(e as Error).message}`;
    }
  }
  private list(dir: string, depth = 0): string {
    const out: string[] = [];
    for (const n of readdirSync(dir).sort()) {
      if (n === "node_modules" || n.startsWith(".")) continue;
      const f = join(dir, n);
      const s = statSync(f);
      out.push(`${"  ".repeat(depth)}${n}${s.isDirectory() ? "/" : ` (${s.size}b)`}`);
      if (s.isDirectory() && depth < 2) out.push(this.list(f, depth + 1));
    }
    return out.filter(Boolean).join("\n");
  }
}
