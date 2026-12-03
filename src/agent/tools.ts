import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { bashPath } from "./bash-path.js";
import { DEFAULT_POLICY, decideTool, resolveInside, type AuditLog, type Decision, type PermissionPolicy } from "./permissions.js";

export interface WorkspaceOptions {
  policy?: PermissionPolicy;
  audit?: AuditLog;
  /** Chamado quando a política pede aprovação. Sem ele, "ask" vira recusa. */
  onAsk?: (req: { tool: string; args: Record<string, unknown>; reason: string }) => boolean | Promise<boolean>;
}

/** Ferramentas reais executadas dentro de um espaço de trabalho isolado. */
export class Workspace {
  private policy: PermissionPolicy;
  constructor(public root: string, private opts: WorkspaceOptions = {}) { this.policy = opts.policy ?? DEFAULT_POLICY; }
  private p(path: string): string { return resolveInside(this.root, path); }

  private record(tool: string, args: Record<string, unknown>, d: Decision, t0: number, approved?: boolean) {
    this.opts.audit?.add({ ts: Date.now(), tool, args: JSON.stringify(args), action: d.action, reason: d.reason, approved, ms: Date.now() - t0 });
  }

  /** Versão síncrona: "ask" só passa se onAsk for síncrono e aprovar; promessa conta como recusa. */
  exec(name: string, args: Record<string, unknown>): string {
    const t0 = Date.now();
    const d = decideTool(name, args, this.root, this.policy);
    if (d.action === "deny") { this.record(name, args, d, t0); return `erro: bloqueado pela política (${d.reason})`; }
    if (d.action === "ask") {
      const r = this.opts.onAsk?.({ tool: name, args, reason: d.reason });
      const ok = r === true;
      this.record(name, args, d, t0, ok);
      if (!ok) return `erro: requer aprovação (${d.reason})`;
    } else this.record(name, args, d, t0);
    return this.run(name, args);
  }

  /** Versão assíncrona: espera a aprovação humana (o grafo fica pausado enquanto isso). */
  async execAsync(name: string, args: Record<string, unknown>): Promise<string> {
    const t0 = Date.now();
    const d = decideTool(name, args, this.root, this.policy);
    if (d.action === "deny") { this.record(name, args, d, t0); return `erro: bloqueado pela política (${d.reason})`; }
    if (d.action === "ask") {
      const ok = (await this.opts.onAsk?.({ tool: name, args, reason: d.reason })) === true;
      this.record(name, args, d, t0, ok);
      if (!ok) return `erro: requer aprovação (${d.reason})`;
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
