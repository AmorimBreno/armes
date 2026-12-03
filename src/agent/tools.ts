import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { bashPath } from "./bash-path.js";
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
}

const isAllow = (r: unknown) => r === "allow" || r === true;

/** Ferramentas reais executadas dentro de um espaço de trabalho isolado. */
export class Workspace {
  private policy: PermissionPolicy;
  constructor(public root: string, private opts: WorkspaceOptions = {}) { this.policy = opts.policy ?? DEFAULT_POLICY; }
  private p(path: string): string { return resolveInside(this.root, path); }

  private record(tool: string, args: Record<string, unknown>, d: Decision, t0: number, extra: { approved?: boolean; decidedBy?: DecidedBy; askId?: string; waitMs?: number } = {}) {
    this.opts.audit?.add({ ts: Date.now(), tool, args: JSON.stringify(args), action: d.action, reason: d.reason, ms: Date.now() - t0, decidedBy: extra.decidedBy ?? "policy", ...extra });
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
  async execAsync(name: string, args: Record<string, unknown>): Promise<string> {
    const t0 = Date.now();
    const d = decideTool(name, args, this.root, this.policy);
    if (d.action === "deny") { this.record(name, args, d, t0); return `erro: bloqueado pela política (${d.reason})`; }
    if (d.action === "ask") {
      const req = this.request(name, args, d.reason);
      let by: DecidedBy = "human";
      let ok = false;
      const handler = this.opts.onAsk;
      if (!handler) by = "no_handler";
      else {
        const ac = new AbortController();
        let timer: NodeJS.Timeout | undefined;
        const expired = new Promise<"__timeout__">((r) => { timer = setTimeout(() => r("__timeout__"), req.timeoutMs); });
        try {
          const answer = Promise.resolve().then(() => handler(req, ac.signal));
          answer.catch(() => {});
          const r = await Promise.race([answer, expired]);
          if (r === "__timeout__") { by = "timeout"; ac.abort(); }
          else ok = isAllow(r);
        } catch { by = "error"; ac.abort(); }
        finally { clearTimeout(timer); }
      }
      this.record(name, args, d, t0, { approved: ok, decidedBy: by, askId: req.id, waitMs: Date.now() - req.createdAt });
      if (!ok) return Workspace.refusal(d.reason, by, req.timeoutMs);
    } else this.record(name, args, d, t0);
    return this.run(name, args);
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
          writeFileSync(f, cur.replace(old, String(args.new)));
          return `ok: edição aplicada em ${args.path}`;
        }
        case "list_dir": return this.list(this.p(String(args.path ?? ".")));
        case "bash": {
          const b = this.policy.bash;
          const env: Record<string, string | undefined> = { ...process.env };
          for (const k of b.scrubEnv) delete env[k];
          const r = spawnSync(bashPath(), ["-c", String(args.command)], { cwd: this.root, encoding: "utf8", timeout: b.timeoutMs, killSignal: "SIGKILL", env, maxBuffer: b.maxOutputBytes });
          const timedOut = r.error && (r.error as NodeJS.ErrnoException).code === "ETIMEDOUT";
          let out = (r.stdout ?? "") + (r.stderr ? `\n[stderr]\n${r.stderr}` : "");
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
