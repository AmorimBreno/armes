import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";

/**
 * Permissões das ferramentas do agente (T5). IMPORTANTE: isto NÃO é um sandbox de sistema operacional.
 * É uma política estática (caminhos resolvidos com realpath, análise do comando bash, variáveis de ambiente
 * limpas, tempo e saída limitados) que barra o óbvio e o acidental. Quem precisa de isolamento forte deve
 * rodar o agente em contêiner/VM. Ver docs/PERMISSOES.md.
 */
export type Action = "allow" | "ask" | "deny";
export interface Decision { action: Action; reason: string }

export interface PermissionPolicy {
  tools: { read_file: Action; list_dir: Action; write_file: Action; edit_file: Action; bash: Action };
  bash: {
    /** primeiras palavras que exigem aprovação humana (ex.: rm, git push) */
    ask: string[];
    /** comandos sempre proibidos (rede, privilégio, destrutivos, leitura de segredos) */
    deny: string[];
    /** rede desligada por padrão: bloqueia os comandos de rede acima e /dev/tcp */
    network: boolean;
    timeoutMs: number;
    maxOutputBytes: number;
    /** variáveis de ambiente removidas do processo */
    scrubEnv: string[];
  };
}

const NETWORK = ["curl", "wget", "nc", "ncat", "netcat", "ssh", "scp", "sftp", "ftp", "telnet", "rsync", "socat", "nslookup", "dig", "ping", "invoke-webrequest", "iwr", "irm", "invoke-restmethod"];
const PRIVILEGE = ["sudo", "su", "doas", "runas", "chown", "chmod", "chgrp", "mount", "umount", "setx", "reg", "schtasks", "crontab", "systemctl", "service"];
const DESTRUCTIVE = ["mkfs", "dd", "shutdown", "reboot", "halt", "poweroff", "format", "diskpart", "del", "rd", "rmdir", "killall", "pkill", "kill", "taskkill"];
const SECRETS = ["printenv", "env", "set", "export", "declare", "gh", "aws", "gcloud", "az", "docker", "kubectl"];
const SHELLS = ["bash", "sh", "zsh", "dash", "ksh", "fish", "pwsh", "powershell", "cmd", "eval", "source", "exec", "xargs", "nohup", "setsid", "script", "busybox", "wsl"];

export const DEFAULT_POLICY: PermissionPolicy = {
  tools: { read_file: "allow", list_dir: "allow", write_file: "allow", edit_file: "allow", bash: "allow" },
  bash: {
    ask: ["rm", "mv", "cp", "git", "npm", "npx", "pnpm", "yarn", "pip", "pip3"],
    deny: [...PRIVILEGE, ...DESTRUCTIVE, ...SECRETS, ...SHELLS],
    network: false,
    timeoutMs: 25_000,
    maxOutputBytes: 1_000_000,
    scrubEnv: ["OPENROUTER_API_KEY", "TAVILY_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GITHUB_TOKEN", "GH_TOKEN", "AWS_SECRET_ACCESS_KEY", "AWS_ACCESS_KEY_ID", "NODE_TEST_CONTEXT"],
  },
};

// ---------- caminhos ----------

/** Resolve `p` dentro de `root`. Segue links simbólicos (realpath do ancestral existente mais próximo). Lança se escapar. */
export function resolveInside(root: string, p: string): string {
  if (p.includes("\0")) throw new Error("caminho inválido (byte nulo)");
  const rootReal = realpathSync(root);
  const full = resolve(rootReal, p);
  // realpath do trecho que já existe; o resto (arquivo novo) é anexado depois
  let probe = full;
  const tail: string[] = [];
  while (!existsSync(probe)) {
    const up = dirname(probe);
    if (up === probe) break;
    tail.unshift(basename(probe));
    probe = up;
  }
  const real = resolve(realpathSync(probe), ...tail);
  if (!isInside(rootReal, real)) throw new Error("caminho fora do espaço de trabalho");
  return real;
}

/** `child` está em `root` (ou é ele)? Em outra unidade do Windows `relative` devolve um caminho absoluto. */
export function isInside(root: string, child: string): boolean {
  const rel = relative(root, child);
  if (rel === "") return true;
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep) && !rel.startsWith("../");
}

// ---------- comandos bash ----------

/** Divide em comandos simples por ; & | quebra de linha e substituições `$(`/crase. Aspas simples e duplas são respeitadas só para tokens. */
function simpleCommands(cmd: string): string[][] {
  const out: string[][] = [];
  let cur: string[] = [];
  let tok = "";
  let q: string | null = null;
  const pushTok = () => { if (tok !== "") cur.push(tok); tok = ""; };
  const pushCmd = () => { pushTok(); if (cur.length) out.push(cur); cur = []; };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) {
      if (c === q) { q = null; continue; }
      if (q === '"' && (c === "`" || (c === "$" && cmd[i + 1] === "("))) { pushCmd(); if (c === "$") i++; continue; }
      if (c === "\\" && q === '"' && i + 1 < cmd.length) { tok += cmd[++i]; continue; }
      tok += c; continue;
    }
    if (c === "'" || c === '"') { q = c; if (tok === "") tok = ""; continue; }
    if (c === "\\" && i + 1 < cmd.length) { tok += cmd[++i]; continue; }
    if (c === "`" || (c === "$" && cmd[i + 1] === "(")) { pushCmd(); if (c === "$") i++; continue; }
    if (c === ";" || c === "&" || c === "|" || c === "\n" || c === "(" || c === ")" || c === "{" || c === "}") { pushCmd(); continue; }
    if (c === ">" || c === "<") { pushTok(); cur.push(c); continue; } // redirecionamento vira token próprio; o alvo é o próximo token
    if (c === " " || c === "\t") { pushTok(); continue; }
    tok += c;
  }
  pushCmd();
  return out;
}

const ENV_ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/;
const WRAPPERS = new Set(["command", "builtin", "time", "nice", "timeout", "stdbuf", "!", "then", "do", "else", "if", "while", "until"]);

function headOf(words: string[]): { head: string; rest: string[] } {
  let i = 0;
  while (i < words.length && (ENV_ASSIGN.test(words[i]) || words[i] === "\\")) i++;
  while (i < words.length && WRAPPERS.has(words[i].toLowerCase())) { i++; if (words[i - 1] === "timeout" && /^\d/.test(words[i] ?? "")) i++; while (i < words.length && ENV_ASSIGN.test(words[i])) i++; }
  const raw = words[i] ?? "";
  const head = basename(raw.replace(/\\/g, "/")).replace(/\.(exe|cmd|bat|ps1)$/i, "").toLowerCase();
  return { head, rest: words.slice(i + 1) };
}

/** Token que se parece com caminho: absoluto, ~, unidade do Windows, $HOME, ou com segmento `..`. */
function looksLikePath(t: string): boolean {
  return t.startsWith("/") || t.startsWith("~") || /^[A-Za-z]:[\\/]/.test(t) || /^\\\\/.test(t) || /(^|[\\/])\.\.([\\/]|$)/.test(t) || /\$\{?(HOME|USERPROFILE|APPDATA|TMP|TEMP|PWD|OLDPWD)\b/.test(t) || /%[A-Za-z_]+%/.test(t);
}

const SAFE_ABSOLUTE = new Set(["/dev/null", "/dev/stdin", "/dev/stdout", "/dev/stderr"]);

export function decideBash(command: string, root: string, pol: PermissionPolicy = DEFAULT_POLICY): Decision {
  const b = pol.bash;
  if (pol.tools.bash === "deny") return { action: "deny", reason: "bash desativado pela política" };
  if (command.includes("\0")) return { action: "deny", reason: "byte nulo no comando" };
  if (/\/dev\/(tcp|udp)\//.test(command) && !b.network) return { action: "deny", reason: "acesso de rede via /dev/tcp" };
  // execução indireta que escapa da análise estática: base64/hex para shell, here-strings com código
  if (/\b(base64|xxd|openssl)\b[^|;&]*\|\s*(ba|z|da)?sh\b/i.test(command)) return { action: "deny", reason: "decodificação encadeada em shell" };
  let ask: string | null = null;
  const rootReal = realpathSync(root);
  for (const words of simpleCommands(command)) {
    const { head, rest } = headOf(words);
    const all = [head, ...rest.filter((w) => !w.startsWith("-"))];
    if (head && b.deny.includes(head)) return { action: "deny", reason: `comando proibido: ${head}` };
    if (!b.network && NETWORK.includes(head)) return { action: "deny", reason: `rede desligada: ${head}` };
    // subcomandos de rede/instalação
    if (head === "git" && rest.some((r) => ["clone", "push", "pull", "fetch", "remote"].includes(r)) && !b.network) return { action: "deny", reason: "git com rede desligada" };
    if (["npm", "npx", "pnpm", "yarn", "pip", "pip3"].includes(head) && !b.network && rest.some((r) => ["install", "i", "add", "ci", "update", "publish", "exec", "dlx", "create", "init"].includes(r))) return { action: "deny", reason: `${head} instala/baixa pacotes (rede desligada)` };
    if (head === "node" || head === "python" || head === "python3") {
      const inline = rest.findIndex((r) => r === "-e" || r === "-p" || r === "-c" || r === "--eval");
      if (inline >= 0) {
        const code = rest.slice(inline + 1).join(" ");
        if (/(child_process|require\(\s*['"]net|node:net|node:http|node:https|fetch\(|socket|urllib|subprocess|os\.system|process\.env|os\.environ|\.\.\/|readFile\w*\(\s*['"]\/|\/etc\/|[A-Za-z]:\\\\)/.test(code)) return { action: "deny", reason: "código inline com rede, ambiente ou caminho externo" };
      }
    }
    // caminhos: cada token que parece caminho precisa cair dentro do espaço de trabalho
    for (const [i, t] of words.entries()) {
      if (i === 0 && !looksLikePath(t)) continue;
      const tok = t.replace(/^[A-Za-z_]+=/, "");
      if (!looksLikePath(tok) || SAFE_ABSOLUTE.has(tok)) continue;
      if (/\$\{?(HOME|USERPROFILE|APPDATA|TMP|TEMP|OLDPWD)\b|%[A-Za-z_]+%|^~/.test(tok)) return { action: "deny", reason: `caminho fora do espaço de trabalho: ${tok}` };
      try { resolveInside(rootReal, tok); } catch { return { action: "deny", reason: `caminho fora do espaço de trabalho: ${tok}` }; }
    }
    // arquivos de segredo
    if (all.some((w) => /(^|[\\/])\.env(\.|$)|id_rsa|id_ed25519|\.npmrc$|\.netrc$|credentials(\.json)?$|\.aws[\\/]|\.ssh[\\/]/.test(w))) return { action: "deny", reason: "acesso a arquivo de segredo" };
    if (/\$\{?[A-Z_]*(KEY|TOKEN|SECRET|PASSWORD)[A-Z_]*\}?/.test(words.join(" "))) return { action: "deny", reason: "leitura de variável com segredo" };
    // remoção recursiva fora do padrão seguro
    if (head === "rm" && rest.some((r) => /^-[a-zA-Z]*[rRf]/.test(r)) && rest.some((r) => r === "*" || r === "." || r === "./" || r === "/")) return { action: "deny", reason: "remoção recursiva ampla" };
    if (b.ask.includes(head) && !ask) ask = `comando exige aprovação: ${head}`;
  }
  if (ask || pol.tools.bash === "ask") return { action: "ask", reason: ask ?? "bash exige aprovação" };
  return { action: "allow", reason: "ok" };
}

export function decideTool(name: string, args: Record<string, unknown>, root: string, pol: PermissionPolicy = DEFAULT_POLICY): Decision {
  if (!(name in pol.tools)) return { action: "deny", reason: `ferramenta desconhecida: ${name}` };
  const base = pol.tools[name as keyof PermissionPolicy["tools"]];
  if (base === "deny") return { action: "deny", reason: `${name} desativada pela política` };
  if (name === "bash") return decideBash(String(args.command ?? ""), root, pol);
  try { resolveInside(root, String(args.path ?? ".")); } catch (e) { return { action: "deny", reason: (e as Error).message }; }
  if (name === "write_file" || name === "edit_file") {
    // não deixa o agente adulterar o próprio log de auditoria ou o git
    const rel = relative(realpathSync(root), resolveInside(root, String(args.path))).replace(/\\/g, "/");
    if (/^\.git(\/|$)/.test(rel)) return { action: "deny", reason: "escrita em .git" };
  }
  return { action: base, reason: base === "ask" ? `${name} exige aprovação` : "ok" };
}

// ---------- auditoria em SQLite ----------

export interface AuditEntry { ts: number; tool: string; args: string; action: Action; reason: string; approved?: boolean; ms?: number }

export class AuditLog {
  private db: DatabaseSync;
  constructor(path = ":memory:") {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("CREATE TABLE IF NOT EXISTS tool_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, tool TEXT, args TEXT, action TEXT, reason TEXT, approved INTEGER, ms REAL)");
  }
  add(e: AuditEntry) {
    this.db.prepare("INSERT INTO tool_calls (ts, tool, args, action, reason, approved, ms) VALUES (?,?,?,?,?,?,?)").run(e.ts, e.tool, e.args.slice(0, 2000), e.action, e.reason, e.approved === undefined ? null : e.approved ? 1 : 0, e.ms ?? null);
  }
  all(): AuditEntry[] {
    return (this.db.prepare("SELECT * FROM tool_calls ORDER BY id").all() as any[]).map((r) => ({ ts: r.ts, tool: r.tool, args: r.args, action: r.action, reason: r.reason, approved: r.approved === null ? undefined : !!r.approved, ms: r.ms ?? undefined }));
  }
}

/** Para execuções sem humano (benchmarks): nada pede aprovação, mas as proibições continuam valendo. */
export const AUTONOMOUS_POLICY: PermissionPolicy = { ...DEFAULT_POLICY, bash: { ...DEFAULT_POLICY.bash, ask: [] } };
