import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve, relative, sep } from "node:path";

/** Ferramentas reais executadas dentro de um espaço de trabalho isolado. */
export class Workspace {
  constructor(public root: string) {}
  private p(path: string): string {
    const full = resolve(this.root, path);
    const rel = relative(this.root, full);
    // `isAbsolute(rel)`: no Windows, outro drive devolve caminho absoluto; `..nome` é arquivo legítimo
    if (rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) throw new Error("caminho fora do espaço de trabalho");
    return full;
  }
  exec(name: string, args: Record<string, unknown>): string {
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
          const r = spawnSync("bash", ["-c", String(args.command)], { cwd: this.root, encoding: "utf8", timeout: 25_000, killSignal: "SIGKILL", env: { ...process.env, NODE_TEST_CONTEXT: undefined }, maxBuffer: 16e6 });
          return (r.stdout ?? "") + (r.stderr ? `\n[stderr]\n${r.stderr}` : "") + `\n[exit ${r.status}]`;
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
